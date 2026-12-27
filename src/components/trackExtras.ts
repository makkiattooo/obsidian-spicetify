/**
 * Menu entries for Spotify's own functions beyond play and queue: artists of a track, credits, the taste profile and the management
 * of a playlist. Each uses the client's API; where the installed version does not have it, the entry says so instead of pretending.
 */
import { h, replace, sanitizeText } from "../core/dom.ts";
import { t } from "../i18n/index.ts";
import { editDetails } from "../pages/actions.ts";
import { inviteLink, openPeople } from "../playlists/editor.ts";
import { rootPlaylists } from "../playlists/membership.ts";
import { platformService } from "../platform/services.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { EntityMenuDeps } from "./entityMenu.ts";
import { Button, askText, openModal, type MenuItem } from "./ui.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
const unavailable = (): MenuItem[] => [{ label: t("menu.unsupported"), disabled: true }];

const copy = (platform: SpotifyPlatform, text: string): void => {
  navigator.clipboard.writeText(text).then(() => platform.notify(t("menu.copied")), () => platform.notify(t("menu.copyFailed"), true));
};
const attempt = (platform: SpotifyPlatform, run: () => Promise<unknown>, done = ""): void => {
  run().then(() => { if (done) platform.notify(done); }, (e) => { console.warn("[Obsidian] change refused", e); platform.notify(t("page.changeFailed"), true); });
};

/** One artist: go there. Several: a submenu with all of them. */
export function artistItem(platform: SpotifyPlatform, artists: readonly { name: string; uri?: string }[]): MenuItem | null {
  const list = artists.filter((a): a is { name: string; uri: string } => !!a.uri && !!platform.uriToPath(a.uri));
  if (!list.length) return null;
  const go = (uri: string) => platform.navigate(platform.uriToPath(uri)!);
  const base: MenuItem = { label: t("menu.artist"), iconName: "artist", action: "track.artist" };
  if (list.length === 1) return { ...base, onSelect: () => go(list[0].uri) };
  // portraits are a nicety: the submenu does not wait for a slow one
  const portrait = (uri: string) => Promise.race([Promise.resolve(platform.artistImage?.(uri) ?? "").catch(() => ""), new Promise<string>((r) => setTimeout(() => r(""), 500))]);
  return { ...base, children: () => Promise.all(list.map(async (a): Promise<MenuItem> => ({ label: a.name, image: (await portrait(a.uri)) || undefined, iconName: "artist", onSelect: () => go(a.uri) }))) };
}

/** Spotify's own "exclude from your taste profile" (the ignore-in-recommendations set of the account). */
export function tasteItem(platform: SpotifyPlatform, uri: string): MenuItem | null {
  if (!/^spotify:(track|playlist):/.test(uri)) return null;
  return {
    label: t("menu.taste"), iconName: "privacy",
    children: async () => {
      const api = platformService("CollectionPlatformAPI");
      if (typeof api?.contains !== "function") return unavailable();
      const [out] = await api.contains("ignoreinrecs", [uri]);
      return [{ label: t(out ? "menu.tasteInclude" : "menu.tasteExclude"), iconName: out ? "add" : "remove", onSelect: () => attempt(platform, () => api[out ? "remove" : "add"]("ignoreinrecs", [uri]), t("menu.tasteSaved")) }];
    },
  };
}

export function creditsItem(platform: SpotifyPlatform, uri: string): MenuItem | null {
  if (!/^spotify:track:/.test(uri)) return null;
  return { label: t("menu.credits"), iconName: "info", onSelect: () => openCredits(platform, uri) };
}

function openCredits(platform: SpotifyPlatform, uri: string): void {
  const body = h("div", { class: "ob-credits" }, h("p", { class: "ob-muted" }, t("loading")));
  const close = openModal({ title: t("menu.credits"), body });
  platform.queryWhenReady("queryTrackCreditsGroupedModal", { trackUri: uri, contributorsLimit: 100, contributorsOffset: 0, enableAiDisclosure: false }, 2000).then((data) => {
    const track = data?.trackUnion, items: any[] = track?.creditsTrait?.contributors?.items ?? [];
    if (!items.length) { replace(body, h("p", { class: "ob-muted" }, t("menu.creditsNone"))); return; }
    const roles = new Map<string, HTMLElement[]>();
    for (const x of items) {
      const role = sanitizeText(x?.role?.name ?? x?.role ?? x?.roleGroup?.name ?? x?.roleGroup ?? "", 80);
      const name = sanitizeText(x?.name, 120), path = x?.uri ? platform.uriToPath(String(x.uri)) : null;
      if (!name) continue;
      const list = roles.get(role) ?? [];
      list.push(path ? h("button", { type: "button", class: "ob-plink", onClick: () => { close(); platform.navigate(path); } }, name) : h("span", null, name));
      roles.set(role, list);
    }
    const sources = (track.creditsTrait.sources?.items ?? []).map((s: any) => sanitizeText(s?.name, 120)).filter(Boolean).join(", ");
    replace(body, ...[...roles].map(([role, names]) => h("section", null, role ? h("h3", null, role) : null, h("div", { class: "ob-inline is-wrap" }, ...names))), sources ? h("p", { class: "ob-hint" }, `${t("menu.creditsSource")}: ${sources}`) : null);
  }, () => replace(body, h("p", { class: "ob-muted" }, t("menu.loadFailed")), Button(t("close"), close)));
}

/** Folders of the rootlist, with the first entry inside each: the only position the client accepts for "move into". */
async function folders(): Promise<{ name: string; uri: string; uid?: string; first: any; items: any[] }[]> {
  const out: { name: string; uri: string; uid?: string; first: any; items: any[] }[] = [];
  const walk = (items: any[]) => { for (const x of items ?? []) if (x?.type === "folder") { out.push({ name: sanitizeText(x.name, 80), uri: x.uri, uid: x.uid, first: x.items?.[0], items: x.items ?? [] }); walk(x.items); } };
  walk((await P()?.RootlistAPI?.getContents?.())?.items);
  return out;
}

export function renameFolderItem(platform: SpotifyPlatform, folder: { uri: string; uid?: string; name: string }, done: () => void): MenuItem {
  return { label: t("lib.renameFolder"), iconName: "edit", onSelect: () => askText(t("lib.renameFolder"), folder.name, (name) => attempt(platform, async () => { await P().RootlistAPI.renameFolder({ uri: folder.uri, uid: folder.uid }, name); done(); }), 100) };
}

async function folderItems(platform: SpotifyPlatform, uri: string): Promise<MenuItem[]> {
  const R = P()?.RootlistAPI;
  if (typeof R?.move !== "function") return unavailable();
  const all = await folders(), inside = all.find((f) => f.items.some((x) => x?.uri === uri));
  const move = (to: any) => attempt(platform, () => R.move([{ uri }], { before: to }), t("menu.moved"));
  const items: MenuItem[] = all.filter((f) => f !== inside && f.first).map((f) => ({ label: f.name, iconName: "playlist", onSelect: () => move({ uri: f.first.uri, uid: f.first.uid }) }));
  if (inside) items.unshift({ label: t("menu.folderOut"), iconName: "back", onSelect: () => move("start") });
  return items.length ? items : [{ label: t("menu.noFolders"), disabled: true }];
}

/** Everything that changes a playlist itself. Asked when the submenu opens, so ownership is current. */
export function playlistItem(d: EntityMenuDeps, uri: string): MenuItem | null {
  if (!/^spotify:playlist:/.test(uri)) return null;
  const { platform } = d;
  return {
    label: t("menu.manage"), iconName: "tune",
    children: async () => {
      const api = P()?.PlaylistAPI;
      const mine = (await rootPlaylists()).find((x) => x.uri === uri);
      const meta: any = await api?.getMetadata?.(uri);
      const own = !!meta?.isOwnedBySelf, items: MenuItem[] = [];
      if (own || meta?.permissions?.canEditMetadata) items.push({ label: t("page.edit"), iconName: "edit", onSelect: () => editDetails(d, uri, { name: String(meta?.name ?? mine?.name ?? ""), description: String(meta?.description ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'") }, () => platform.remote.invalidate("library")) });
      // visibility and profile listing live in the editor, which shows what Spotify currently has
      if (own || meta?.permissions?.canEditMetadata) items.push({ label: t("people.title"), iconName: "friends", onSelect: () => openPeople(platform, uri) });
      const perms = platformService("PlaylistPermissionsAPI");
      if (own && typeof perms?.getPermissionGrant === "function") {
        items.push({ label: t("menu.invite"), iconName: "friends", onSelect: () => attempt(platform, async () => copy(platform, await inviteLink(uri))) });
      }
      if (mine) items.push({ label: t("menu.folder"), iconName: "library", children: () => folderItems(platform, uri) });
      return items.length ? items : unavailable();
    },
  };
}
