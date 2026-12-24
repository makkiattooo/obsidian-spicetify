/** What can be done with tracks from any Obsidian page. Every change goes through the client's own API and is reported only after it answered. */
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t, tp } from "../i18n/index.ts";
import { Button, openContextMenu, openModal, openPanel, type MenuItem } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import type { Row } from "./model.ts";
import { fold } from "./model.ts";

export interface ActionDeps { platform: SpotifyPlatform; store: ConfigStore }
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

interface Target { uri: string; name: string; image: string; folder: string; pinned: boolean }
async function ownPlaylists(): Promise<Target[]> {
  const root = await P()?.RootlistAPI?.getContents?.();
  const out: Target[] = [];
  const walk = (items: any[], folder: string) => {
    for (const x of items ?? []) {
      if (x?.type === "folder") walk(x.items, sanitizeText(x.name, 80));
      else if (x?.uri && (x.canAdd || x.isOwnedBySelf)) out.push({ uri: x.uri, name: sanitizeText(x.name, 200), image: safeImageUrl(x.images?.[0]?.url ?? ""), folder, pinned: x.isPinned === true });
    }
  };
  walk(root?.items, "");
  return out;
}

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
const recentTargets = (): string[] => { try { const l = JSON.parse(localStorage.getItem(RECENT) ?? "[]"); return Array.isArray(l) ? l.filter((x) => typeof x === "string").slice(0, 6) : []; } catch { return []; } };

/** Playlist picker: search, recently used and pinned first, marks where the track already is, several playlists in one go. */
export function pickPlaylist(anchor: HTMLElement, d: ActionDeps, uris: string[]): void {
  const box = h("div", { class: "ob-pick-list" }, h("p", { class: "ob-muted" }, t("loading")));
  const input = h("input", { type: "search", class: "ob-input", placeholder: t("page.findPlaylist"), "aria-label": t("page.findPlaylist") });
  const foot = h("footer", { class: "ob-pick-foot", hidden: true }), one = uris.length === 1 ? uris[0] : "";
  let all: Target[] = [], inside = new Set<string>(), known = false;
  const want = new Map<string, boolean>();
  const api = () => P().PlaylistAPI;
  const add = async (target: Target): Promise<number> => {
    // tracks that are already there are skipped, as a second copy is rarely wanted
    const have = new Set<string>(((await api().getContents(target.uri, { limit: 1e6 }).catch(() => null))?.items ?? []).map((x: any) => String(x.uri)));
    const fresh = uris.filter((u) => !have.has(u));
    if (fresh.length) await api().add(target.uri, fresh, { after: "end" });
    return fresh.length;
  };
  const drop = async (target: Target): Promise<void> => {
    const rows = ((await api().getContents(target.uri, { limit: 1e6 }))?.items ?? []).filter((x: any) => uris.includes(String(x.uri)) && x.uid).map((x: any) => ({ uri: String(x.uri), uid: String(x.uid) }));
    if (rows.length) await api().remove(target.uri, rows);
  };
  const apply = async () => {
    close();
    const jobs = [...want].map(([uri, on]) => ({ target: all.find((x) => x.uri === uri)!, on })).filter((x) => x.target);
    let added = 0, bad = 0;
    for (const { target, on } of jobs) {
      try { if (on) { added += await add(target); } else await drop(target); } catch (e) { bad++; console.warn("[Obsidian] change refused", e); }
    }
    try { localStorage.setItem(RECENT, JSON.stringify([...new Set([...jobs.filter((x) => x.on).map((x) => x.target.uri), ...recentTargets()])].slice(0, 6))); } catch { /* full */ }
    if (bad) { d.platform.notify(t("page.changeFailed"), true); return; }
    const on = jobs.filter((x) => x.on), off = jobs.filter((x) => !x.on);
    d.platform.notify(jobs.length === 1 ? (on.length ? (added ? t("page.addedTo", { n: added, name: on[0].target.name }) : t("page.alreadyThere", { name: on[0].target.name })) : t("pick.removedFrom", { name: off[0].target.name })) : t("pick.changed", { n: jobs.length }));
  };
  const create = async () => {
    const name = input.value.trim() || t("page.newPlaylist");
    close();
    await change(d, async () => {
      const uri = await P().RootlistAPI.createPlaylist(name, { before: "start" });
      if (!uri) throw new Error("no uri");
      await api().add(uri, uris, { after: "end" });
    }, t("page.addedTo", { n: uris.length, name }));
  };
  const paintFoot = () => { foot.hidden = !want.size; replace(foot, h("span", { class: "ob-muted" }, t("pick.pending", { n: want.size })), Button(t("cancel"), () => { want.clear(); paint(); }), Button(t("save"), () => void apply(), { variant: "primary" })); };
  const paint = () => {
    const q = fold(input.value.trim()), recent = recentTargets(), at = (x: Target) => { const i = recent.indexOf(x.uri); return i < 0 ? 99 : i; };
    const rank = (x: Target) => (inside.has(x.uri) ? 0 : at(x) < 99 ? 1 : x.pinned ? 2 : 3);
    const hits = all.filter((x) => !q || fold(`${x.name} ${x.folder}`).includes(q)).map((x, i) => ({ x, i })).sort((a, b) => (q ? 0 : rank(a.x) - rank(b.x) || at(a.x) - at(b.x)) || a.i - b.i).map(({ x }) => x).slice(0, 120);
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.uri, top = box.scrollTop;
    let group = -1;
    const rows: HTMLElement[] = [];
    for (const x of hits) {
      const r = rank(x), on = want.get(x.uri) ?? inside.has(x.uri);
      if (!q && r !== group) { group = r; rows.push(h("h3", null, t(`pick.g.${["inside", "recent", "pinned", "all"][r]}`))); }
      rows.push(h("button", { type: "button", class: `ob-pick${on ? " is-on" : ""}`, "data-nav": true, "data-uri": x.uri, role: "checkbox", "aria-checked": String(on), onClick: () => { const now = !(want.get(x.uri) ?? inside.has(x.uri)); if (now === inside.has(x.uri)) want.delete(x.uri); else want.set(x.uri, now); paint(); } },
        h("span", { class: "ob-pick-art" }, x.image ? h("img", { src: x.image, alt: "", loading: "lazy" }) : icon("playlist", { size: 20 })), h("span", null, x.name, x.folder ? h("small", null, x.folder) : null), h("i", { class: "ob-pick-mark" }, on ? icon("check", { size: 16 }) : null)));
    }
    replace(box, h("button", { type: "button", class: "ob-pick", "data-nav": true, onClick: () => void create() }, h("span", { class: "ob-pick-art" }, icon("add", { size: 20 })), h("span", null, input.value.trim() ? t("page.createNamed", { name: input.value.trim() }) : t("page.newPlaylist"))), ...rows, !q && one && !known ? h("p", { class: "ob-muted" }, t("pick.unknown")) : null);
    box.scrollTop = top;
    if (focus) box.querySelector<HTMLElement>(`[data-uri="${focus}"]`)?.focus({ preventScroll: true });
    paintFoot();
  };
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); box.querySelector<HTMLElement>("[data-nav]")?.focus(); } else if (e.key === "Enter") { if (e.ctrlKey && want.size) void apply(); else (box.querySelectorAll<HTMLElement>("[data-nav]")[input.value.trim() ? 1 : 0] ?? box.querySelector<HTMLElement>("[data-nav]"))?.click(); } });
  const close = openPanel(anchor, h("div", { class: "ob-pick-wrap" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("page.addToPlaylist"))), input, box, foot), { label: t("page.addToPlaylist"), width: 360 });
  input.focus();
  Promise.all([ownPlaylists(), one ? playlistsWith(one) : null]).then(([l, has]) => { all = l; known = !!has; inside = new Set((has ?? []).map((x) => x.uri)); paint(); }, () => { replace(box, h("p", { class: "ob-muted" }, t("page.changeFailed"))); });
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
  const uris = rows.map((r) => r.uri), one = rows.length === 1 ? rows[0] : null;
  const anchor = (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-i]") ?? document.body;
  const allLiked = rows.every((r) => o.liked(r.uri) === true);
  const items: MenuItem[] = one ? entityMenuItems(d, one.uri, one) : [
    { label: tp("tracks", rows.length), header: true, onSelect: () => {} },
    { label: t("menu.queue"), iconName: "queue", onSelect: () => void d.platform.addToQueue(uris).then((ok) => d.platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok)) },
  ];
  const at = one ? 2 : items.length;
  items.splice(at, 0,
    { label: t("page.addToPlaylist"), iconName: "add", onSelect: () => pickPlaylist(anchor, d, uris) },
    { label: t(allLiked ? "dock_favorite_remove" : "dock_favorite_add"), iconName: "favorite", onSelect: () => void setSaved(d, uris, !allLiked) });
  if (one && /^spotify:track:/.test(one.uri)) items.push({ label: t("page.radio"), iconName: "queueAuto", onSelect: () => d.platform.play(`spotify:station:track:${one.id}`) });
  if (o.onMove) items.push({ label: t("page.moveTop"), iconName: "collapse", onSelect: () => o.onMove!(rows, "start") }, { label: t("page.moveEnd"), iconName: "expand", onSelect: () => o.onMove!(rows, "end") });
  if (o.onRemove) items.push({ label: t("page.remove"), iconName: "remove", onSelect: () => o.onRemove!(rows) });
  openContextMenu(e, items);
}

/** Name and description of an own playlist. */
export function editDetails(d: ActionDeps, uri: string, now: { name: string; description: string }, done: () => void): void {
  const name = h("input", { type: "text", class: "ob-input", maxlength: "100", value: now.name, "aria-label": t("page.name") });
  const desc = h("textarea", { class: "ob-input", rows: "4", maxlength: "300", "aria-label": t("page.description") }, now.description);
  let close = () => {};
  const save = () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return; }
    close();
    void change(d, () => P().PlaylistAPI.setAttributes(uri, { name: n, description: desc.value.trim() }), t("page.detailsSaved")).then((ok) => { if (ok) done(); });
  };
  close = openModal({ title: t("page.edit"), body: h("div", { class: "ob-form" }, h("label", null, t("page.name"), name), h("label", null, t("page.description"), desc)), actions: [Button(t("cancel"), () => close()), Button(t("save"), save, { variant: "primary" })] });
}
