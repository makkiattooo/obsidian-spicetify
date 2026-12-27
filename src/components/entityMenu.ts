/** Context menu for a track, album, artist, playlist or show, wherever Obsidian lists one (Home, palette, queue, history). */
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { Track } from "../platform/track.ts";
import type { Pin } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import { t } from "../i18n/index.ts";
import type { ClientServices } from "../platform/client.ts";
import { confirmDialog, openContextMenu, type MenuItem } from "./ui.ts";
import { artistItem, creditsItem, playlistItem, tasteItem } from "./trackExtras.ts";
import { membership } from "../playlists/membership.ts";
import { pickPlaylist } from "../pages/actions.ts";

export interface EntityMenuDeps { platform: SpotifyPlatform; store: ConfigStore; client?: ClientServices }

const MAX_PINS = 48;
const kindOf = (uri: string): string => uri.split(":")[1] ?? "";
export const canPin = (uri: string): boolean => /^spotify:(track|album|artist|playlist|show|episode):[A-Za-z0-9]+$/.test(uri);
export const isPinned = (store: ConfigStore, uri: string): boolean => store.get().pins.some((p) => p.uri === uri);

/** Adds or removes a local pin. Pins live in Obsidian's own settings; the Spotify library is not changed. */
export async function togglePin(deps: EntityMenuDeps, uri: string, known?: Partial<Pin>): Promise<void> {
  const { store, platform } = deps;
  if (isPinned(store, uri)) {
    store.update({ pins: store.get().pins.filter((p) => p.uri !== uri) });
    platform.notify(t("menu.unpinned"));
    return;
  }
  const info = known?.name ? known : await platform.describe(uri);
  if (isPinned(store, uri)) return;
  if (!info?.name) { platform.notify(t("menu.pinFailed"), true); return; }
  const pin: Pin = { uri, name: info.name, subtitle: info.subtitle ?? "", image: info.image ?? "" };
  store.update({ pins: [pin, ...store.get().pins].slice(0, MAX_PINS) });
  platform.notify(t("menu.pinned"));
}

export async function queueUri(platform: SpotifyPlatform, uri: string): Promise<void> {
  const kind = kindOf(uri);
  const uris = kind === "track" || kind === "episode" ? [uri] : ((await platform.contextTracks(uri)) ?? []).map((x) => x.uri).slice(0, 100);
  if (!uris.length) { platform.notify(t("center_drop_none"), true); return; }
  const ok = await platform.addToQueue(uris);
  platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok);
}

const OFFLINE_KEY = "obsidian:offline-playlist";
/** Spotify has no download for one track, so it goes into a private playlist that is kept offline. Nothing is created before the user agrees. */
export async function downloadTrack(d: EntityMenuDeps, uri: string): Promise<void> {
  const P = (globalThis as any).Spicetify?.Platform;
  try {
    let list = localStorage.getItem(OFFLINE_KEY) ?? "";
    if (list && !(await d.platform.libraryRaw()).some((x: any) => x?.uri === list)) list = "";
    if (!list) {
      const name = t("dl.trackName");
      if (!(await confirmDialog(t("dl.trackTitle"), t("dl.trackBody", { name })))) return;
      list = await P.RootlistAPI.createPlaylist(name, { before: "start" });
      if (!list) throw new Error("not created");
      localStorage.setItem(OFFLINE_KEY, list);
    }
    const has = await P.PlaylistAPI.getContents(list, { limit: 5000 });
    if (!has?.items?.some((x: any) => x?.uri === uri)) await P.PlaylistAPI.add(list, [uri], { after: "end" });
    if (d.client!.offline(list) === "no") await d.client!.download(list);
    d.platform.notify(t("dl.trackAdded"));
  } catch (e) { console.warn("[Obsidian] offline playlist failed", e); d.platform.notify(t("dl.failedOne"), true); }
}

export function entityMenuItems(deps: EntityMenuDeps, uri: string, track?: Pick<Track, "title" | "artists" | "albumUri" | "image">, known?: Partial<Pin>): MenuItem[] {
  const { platform, store } = deps;
  const kind = kindOf(uri);
  const playable = kind === "track" || kind === "episode";
  const go = (u: string) => { const p = platform.uriToPath(u); if (p) platform.navigate(p); };
  const info = known ?? (track ? { name: track.title, subtitle: track.artists.map((a) => a.name).join(", "), image: track.image } : undefined);
  const items: MenuItem[] = [{ label: t("home.action.play"), iconName: "play", onSelect: () => platform.play(uri) }];
  if ((playable || kind === "album" || kind === "playlist") && platform.capabilities().queueAdd) items.push({ label: t("menu.queue"), iconName: "queue", action: "track.queue", onSelect: () => void queueUri(platform, uri) });
  if (playable) {
    items.push({ label: t("page.addToPlaylist"), iconName: "add", action: "track.playlists", onSelect: () => pickPlaylist(document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : document.body, deps, [uri]) });
    if (kind === "track") {
      const m = membership(platform), on = m.liked(uri);
      m.want(uri);
      if (on !== null) items.push({ label: t(on ? "dock_favorite_remove" : "dock_favorite_add"), iconName: "favorite", action: "track.like", onSelect: () => void (globalThis as any).Spicetify.Platform.LibraryAPI[on ? "remove" : "add"]({ uris: [uri] }).then(() => { m.setLiked([uri], !on); platform.notify(t(on ? "page.unsaved" : "page.saved")); }, () => platform.notify(t("page.changeFailed"), true)) });
      items.push({ label: t("page.radio"), iconName: "queueAuto", action: "track.radio", onSelect: () => platform.play(`spotify:station:track:${uri.split(":")[2]}`) });
    }
  }
  if (!playable) items.push({ label: t("menu.open"), iconName: "openNew", onSelect: () => go(uri) });
  if (track?.albumUri) items.push({ label: t("menu.album"), iconName: "album", action: "track.album", onSelect: () => go(track.albumUri) });
  const artists = track && artistItem(platform, track.artists);
  if (artists) items.push(artists);
  for (const extra of [creditsItem(platform, uri), tasteItem(platform, uri), playlistItem(deps, uri)]) if (extra) items.push(extra);
  const c = deps.client;
  if (c?.canDownload(uri)) {
    const on = c.offline(uri) !== "no";
    items.push({ label: t(on ? "dl.remove" : "dl.add"), iconName: on ? "remove" : "download", onSelect: () => void (on ? c.undownload(uri) : c.download(uri)).then(() => platform.notify(t(on ? "dl.removed" : "dl.started")), () => platform.notify(t("dl.failedOne"), true)) });
  } else if (kind === "track" && c?.canDownload()) items.push({ label: t("dl.track"), iconName: "download", onSelect: () => void downloadTrack(deps, uri) });
  if (canPin(uri)) {
    const pinned = isPinned(store, uri);
    items.push({ label: t(pinned ? "menu.unpin" : "menu.pin"), iconName: "pin", onSelect: () => void togglePin(deps, uri, info) });
    items.push({ label: t("menu.copy"), iconName: "copy", action: "track.share", onSelect: () => {
      const [, type, id] = uri.split(":");
      navigator.clipboard.writeText(`https://open.spotify.com/${type}/${id}`).then(() => platform.notify(t("menu.copied")), () => platform.notify(t("menu.copyFailed"), true));
    } });
  }
  return items;
}

export function openEntityMenu(deps: EntityMenuDeps, uri: string, ev: MouseEvent, track?: Parameters<typeof entityMenuItems>[2], known?: Partial<Pin>): void {
  openContextMenu(ev, entityMenuItems(deps, uri, track, known));
}
