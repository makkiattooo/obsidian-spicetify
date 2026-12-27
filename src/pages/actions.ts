/** What can be done with tracks from any Obsidian page. Every change goes through the client's own API and is reported only after it answered. */
import { openPlaylistEditor } from "../playlists/editor.ts";
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t, tp } from "../i18n/index.ts";
import { Button, confirmDialog, menuLine, openContextMenu, openModal, openPanel, type MenuItem } from "../components/ui.ts";
import { canPin, downloadTrack, isPinned, togglePin } from "../components/entityMenu.ts";
import { artistItem, creditsItem, tasteItem } from "../components/trackExtras.ts";
import { membership, type Presence, type Target } from "../playlists/membership.ts";
import type { ClientServices } from "../platform/client.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import type { Row } from "./model.ts";
import { fold } from "./model.ts";

export interface ActionDeps { platform: SpotifyPlatform; store: ConfigStore; client?: ClientServices }
const P = (): any => (globalThis as any).Spicetify?.Platform;

/** Runs a change and says honestly whether it worked. */
export async function change(d: ActionDeps, run: () => Promise<unknown>, done: string): Promise<boolean> {
  try { await run(); if (done) d.platform.notify(done); return true; } catch (e) {
    console.warn("[Obsidian] change refused", e);
    d.platform.notify(t("page.changeFailed"), true);
    return false;
  }
}

export const setSaved = (d: ActionDeps, uris: string[], on: boolean): Promise<boolean> =>
  change(d, () => P().LibraryAPI[on ? "add" : "remove"]({ uris }), t(on ? "page.saved" : "page.unsaved"));

/** Own playlists that contain the track, asked from Spotify; null when this version cannot tell. */
export async function playlistsWith(uri: string): Promise<{ uri: string; name: string }[] | null> {
  const api = P()?.CurationAPI;
  if (typeof api?.getCurationContexts !== "function") return null;
  try {
    const r = await api.getCurationContexts({ curatedItemUri: uri, limit: 500, offset: 0, flatten: true });
    // every own playlist is listed; only this field says whether the track is in it
    if ((r?.items ?? []).some((x: any) => typeof x?.hasCuratedItems !== "boolean")) return null;
    return (r?.items ?? []).filter((x: any) => x.hasCuratedItems && /^spotify:playlist:/.test(String(x?.uri ?? ""))).map((x: any) => ({ uri: String(x.uri), name: sanitizeText(x.name, 200) }));
  } catch { return null; }
}
const RECENT = "obsidian:recent-playlists";
const LIKED_KEY = "spotify:collection:tracks";
const recentTargets = (): string[] => { try { const l = JSON.parse(localStorage.getItem(RECENT) ?? "[]"); return Array.isArray(l) ? l.filter((x) => typeof x === "string").slice(0, 6) : []; } catch { return []; } };

/**
 * Where the tracks are saved, and where they should be: Liked Songs and any number of playlists, added and removed in one go.
 * Nothing changes until "Apply". Tracks that are already in a playlist are not added again, and removing several copies is asked first.
 */
export function pickPlaylist(anchor: HTMLElement, d: ActionDeps, uris: string[]): void {
  const m = membership(d.platform);
  const box = h("div", { class: "ob-pick-list" }, h("p", { class: "ob-muted" }, t("loading")));
  const input = h("input", { type: "search", class: "ob-input", placeholder: t("page.findPlaylist"), "aria-label": t("page.findPlaylist") });
  const foot = h("footer", { class: "ob-pick-foot" });
  const want = new Map<string, boolean>();
  const api = () => P().PlaylistAPI;
  const likeable = uris.filter((u) => /^spotify:track:/.test(u));
  const likedNow = (): Presence => {
    const got = likeable.map((u) => m.liked(u));
    if (!likeable.length || got.some((x) => x === null)) return "unknown";
    const n = got.filter(Boolean).length;
    return n === 0 ? "no" : n === got.length ? "yes" : "part";
  };
  const now = (key: string): Presence => (key === LIKED_KEY ? likedNow() : m.in(key, uris));
  const add = async (target: Target): Promise<number> => {
    if (!(await m.read(target.uri, true))) throw new Error("playlist could not be read");
    const fresh = uris.filter((u) => !m.copies(target.uri, u));
    if (fresh.length) await api().add(target.uri, fresh, { after: "end" });
    return fresh.length;
  };
  const drop = async (target: Target): Promise<void> => {
    const rows = ((await api().getContents(target.uri, { limit: 1e6 }))?.items ?? []).filter((x: any) => uris.includes(String(x.uri)) && x.uid).map((x: any) => ({ uri: String(x.uri), uid: String(x.uid) }));
    if (rows.length) await api().remove(target.uri, rows);
  };
  const apply = async () => {
    const jobs = [...want];
    await Promise.all(jobs.filter(([k, on]) => !on && k !== LIKED_KEY).map(([k]) => m.read(k, true)));
    const copies = jobs.filter(([k, on]) => !on && k !== LIKED_KEY).reduce((n, [k]) => n + uris.reduce((x, u) => x + Math.max(0, m.copies(k, u) - 1), 0), 0);
    close();
    if (copies && !(await confirmDialog(t("page.remove"), t("member.copiesAsk", { n: copies }), true))) return;
    let added = 0, bad = 0;
    for (const [key, on] of jobs) {
      try {
        if (key === LIKED_KEY) { await P().LibraryAPI[on ? "add" : "remove"]({ uris: likeable }); m.setLiked(likeable, on); continue; }
        const target = m.targets.find((x) => x.uri === key);
        if (!target) continue;
        if (on) added += await add(target); else await drop(target);
      } catch (e) { bad++; console.warn("[Obsidian] change refused", e); }
    }
    m.changedBy(uris, jobs.map(([k]) => k).filter((k) => k !== LIKED_KEY));
    try { localStorage.setItem(RECENT, JSON.stringify([...new Set([...jobs.filter(([k, on]) => on && k !== LIKED_KEY).map(([k]) => k), ...recentTargets()])].slice(0, 6))); } catch { /* full */ }
    if (bad) { d.platform.notify(t("page.changeFailed"), true); return; }
    const [key, on] = jobs[0], name = key === LIKED_KEY ? t("page.liked") : m.targets.find((x) => x.uri === key)?.name ?? "";
    d.platform.notify(jobs.length > 1 ? t("pick.changed", { n: jobs.length }) : on ? t("page.addedTo", { n: key === LIKED_KEY ? likeable.length : added, name }) : t("pick.removedFrom", { name }));
  };
  const create = async () => {
    const name = input.value.trim() || t("page.newPlaylist");
    close();
    await change(d, async () => {
      const uri = await P().RootlistAPI.createPlaylist(name, { before: "start" });
      if (!uri) throw new Error("no uri");
      await api().add(uri, uris, { after: "end" });
      m.changedBy(uris, [uri]);
    }, t("page.addedTo", { n: uris.length, name }));
  };
  const toggle = (key: string) => {
    const was = now(key), cur = want.get(key);
    // a partial choice goes: partial → all in → all out → partial
    if (was === "part") { if (cur === undefined) want.set(key, true); else if (cur) want.set(key, false); else want.delete(key); }
    else if (cur !== undefined) want.delete(key);
    else want.set(key, was !== "yes");
    paint();
  };
  const paintFoot = () => replace(foot, h("span", { class: "ob-muted", role: "status" }, want.size ? t("pick.pending", { n: want.size }) : ""), Button(t("cancel"), () => close()), Button(t("member.apply"), () => void apply(), { variant: "primary", disabled: !want.size }));
  const entry = (key: string, name: string, sub: string, art: Node, editable: boolean): HTMLElement => {
    const was = now(key), next = want.get(key), state = next === undefined ? was : next ? "yes" : "no";
    const note = [sub, was === "yes" ? t("pick.g.inside") : was === "part" ? t("member.partial") : "", editable ? "" : t("member.readOnly")].filter(Boolean).join(" · ");
    return h("button", { type: "button", class: `ob-pick${state === "yes" ? " is-on" : ""}${next !== undefined ? " is-pending" : ""}`, "data-nav": true, "data-uri": key, role: "checkbox", "aria-checked": state === "part" ? "mixed" : String(state === "yes"), disabled: !editable || was === "unknown", onClick: () => toggle(key) },
      h("span", { class: "ob-pick-art" }, art), h("span", null, name, note ? h("small", null, note) : null),
      h("i", { class: "ob-pick-mark" }, !editable ? icon("privacy", { size: 16 }) : state === "yes" ? icon("check", { size: 16 }) : state === "part" ? icon("remove", { size: 16 }) : null));
  };
  const paint = () => {
    const q = fold(input.value.trim()), recent = recentTargets();
    const rank = (x: Target) => (!x.editable ? 4 : x.pinned ? 0 : m.in(x.uri, uris) !== "no" && m.in(x.uri, uris) !== "unknown" ? 1 : recent.includes(x.uri) ? 2 : 3);
    const hits = m.targets.map((x, i) => ({ x, i })).filter(({ x }) => !q || fold(`${x.name} ${x.folder}`).includes(q)).sort((a, b) => (q ? Number(b.x.editable) - Number(a.x.editable) : rank(a.x) - rank(b.x)) || a.i - b.i).map(({ x }) => x);
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.uri, top = box.scrollTop;
    let group = -1;
    const rows: HTMLElement[] = [];
    for (const x of hits.slice(0, 200)) {
      const r = rank(x);
      if (!q && r !== group) { group = r; rows.push(h("h3", null, r === 4 ? t("member.readOnly") : t(`pick.g.${["pinned", "inside", "recent", "all"][r]}`))); }
      rows.push(entry(x.uri, x.name, x.folder, x.image ? h("img", { src: x.image, alt: "", loading: "lazy" }) : icon("playlist", { size: 20 }), x.editable));
    }
    replace(box,
      h("button", { type: "button", class: "ob-pick", "data-nav": true, "data-new": true, onClick: () => void create() }, h("span", { class: "ob-pick-art" }, icon("add", { size: 20 })), h("span", null, input.value.trim() ? t("page.createNamed", { name: input.value.trim() }) : t("page.newPlaylist"))),
      likeable.length && (!q || fold(t("page.liked")).includes(q)) ? entry(LIKED_KEY, t("page.liked"), "", icon("favorite", { size: 20, fill: true }), true) : null,
      ...rows);
    box.scrollTop = top;
    if (focus) box.querySelector<HTMLElement>(`[data-uri="${focus}"]`)?.focus({ preventScroll: true });
    paintFoot();
  };
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); box.querySelector<HTMLElement>("[data-nav]:not([disabled])")?.focus(); } else if (e.key === "Enter") { if (e.ctrlKey) { if (want.size) void apply(); } else (box.querySelector<HTMLElement>("[data-uri]:not([disabled])") ?? box.querySelector<HTMLElement>("[data-new]"))?.click(); } });
  let off = () => {};
  const close = openPanel(anchor, h("div", { class: "ob-pick-wrap" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("page.addToPlaylist")), uris.length > 1 ? h("span", { class: "ob-muted" }, tp("tracks", uris.length)) : null), input, box, foot), { label: t("page.addToPlaylist"), width: 360, onClose: () => off() });
  off = m.events.on("change", () => paint());
  input.focus();
  void m.open(uris).then(paint, () => replace(box, h("p", { class: "ob-muted" }, t("page.changeFailed"))));
}

export interface RowMenu {
  /** Set on a playlist the user may edit. */
  playlistUri?: string;
  onRemove?: (rows: Row[]) => void;
  onMove?: (rows: Row[], where: "start" | "end") => void;
  liked: (uri: string) => boolean | null;
}

export function openRowMenu(d: ActionDeps, rows: Row[], e: MouseEvent, o: RowMenu): void {
  if (!rows.length) return;
  const { platform, store, client } = d;
  const uris = rows.map((r) => r.uri), one = rows.length === 1 ? rows[0] : null;
  const anchor = (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-i]") ?? document.body;
  const go = (u: string) => { const p = platform.uriToPath(u); if (p) platform.navigate(p); };
  const canSave = rows.some((r) => o.liked(r.uri) !== null);
  const allLiked = canSave && rows.every((r) => o.liked(r.uri) === true);

  const items: MenuItem[] = [];
  if (!one) items.push({ label: tp("tracks", rows.length), header: true, onSelect: () => {} });

  // 1. Playback
  items.push({
    label: one ? t("home.action.play") : t("menu.playSelected"),
    iconName: "play",
    onSelect: () => { if (one) platform.play(one.uri); else void platform.playList(o.playlistUri || uris[0], rows, null); },
  });
  if (platform.capabilities().queueAdd) {
    items.push({
      label: t("menu.queue"),
      iconName: "queue",
      action: "track.queue",
      onSelect: () => void platform.addToQueue(uris).then((ok) => platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok)),
    });
  }

  // 2. Library & playlist management
  items.push(menuLine);
  items.push({ label: t("page.addToPlaylist"), iconName: "add", action: "track.playlists", onSelect: () => pickPlaylist(anchor, d, uris) });
  if (canSave) {
    items.push({ label: t(allLiked ? "dock_favorite_remove" : "dock_favorite_add"), iconName: "favorite", action: "track.like", onSelect: () => void setSaved(d, uris, !allLiked).then((ok) => { if (ok) membership(platform).setLiked(uris, !allLiked); }) });
  }
  if (o.onRemove) {
    items.push({ label: t("page.remove"), iconName: "remove", action: "track.remove", danger: true, onSelect: () => o.onRemove!(rows) });
  }

  // 3. Where it comes from
  if (one) {
    items.push(menuLine);
    if (one.albumUri) items.push({ label: t("menu.album"), iconName: "album", action: "track.album", onSelect: () => go(one.albumUri) });
    const artists = artistItem(platform, one.artists);
    if (artists) items.push(artists);
    if (/^spotify:track:/.test(one.uri)) items.push({ label: t("page.radio"), iconName: "queueAuto", action: "track.radio", onSelect: () => platform.play(`spotify:station:track:${one.id}`) });
    const credits = creditsItem(platform, one.uri);
    if (credits) items.push(credits);
  }

  // 4. Secondary / organization submenu
  const moreSub: MenuItem[] = [];
  if (o.onMove) {
    moreSub.push(
      { label: t("page.moveTop"), iconName: "collapse", onSelect: () => o.onMove!(rows, "start") },
      { label: t("page.moveEnd"), iconName: "expand", onSelect: () => o.onMove!(rows, "end") },
    );
  }
  const taste = one && tasteItem(platform, one.uri);
  if (taste) moreSub.push(taste);
  if (one && canPin(one.uri)) {
    const pinned = isPinned(store, one.uri);
    moreSub.push({
      label: t(pinned ? "menu.unpin" : "menu.pin"),
      iconName: "pin",
      onSelect: () => void togglePin(d, one.uri, { name: one.title, subtitle: one.artists.map((a) => a.name).join(", "), image: one.image }),
    });
  }
  if (one && client?.canDownload(one.uri)) {
    const on = client.offline(one.uri) !== "no";
    moreSub.push({
      label: t(on ? "dl.remove" : "dl.add"),
      iconName: on ? "remove" : "download",
      onSelect: () => void (on ? client.undownload(one.uri) : client.download(one.uri)).then(() => platform.notify(t(on ? "dl.removed" : "dl.started")), () => platform.notify(t("dl.failedOne"), true)),
    });
  }
  if (one && /^spotify:track:/.test(one.uri) && client?.canDownload()) moreSub.push({ label: t("dl.track"), iconName: "download", onSelect: () => void downloadTrack({ platform, store, client }, one.uri) });
  const shareable = uris.filter((u) => /^spotify:(track|episode):[A-Za-z0-9]+$/.test(u));
  if (shareable.length) {
    items.push({
      label: shareable.length > 1 ? t("menu.copyLinks") : t("menu.copy"),
      iconName: "copy",
      action: "track.share",
      onSelect: () => {
        const text = shareable.map((u) => { const [, type, id] = u.split(":"); return `https://open.spotify.com/${type}/${id}`; }).join("\n");
        navigator.clipboard.writeText(text).then(() => platform.notify(t("menu.copied")), () => platform.notify(t("menu.copyFailed"), true));
      },
    });
  }

  if (moreSub.length) items.push(menuLine, { label: t("menu.moreActions"), iconName: "more", children: () => moreSub });

  openContextMenu(e, items);
}

/** Name and description of an own playlist. */
export function editDetails(d: ActionDeps, uri: string, now: { name: string; description: string; image?: string }, done: () => void): void {
  openPlaylistEditor(d.platform, uri, now, () => { d.platform.remote.invalidate("library"); done(); });
}
