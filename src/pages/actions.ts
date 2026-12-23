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

interface Target { uri: string; name: string; image: string; folder: string }
async function ownPlaylists(): Promise<Target[]> {
  const root = await P()?.RootlistAPI?.getContents?.();
  const out: Target[] = [];
  const walk = (items: any[], folder: string) => {
    for (const x of items ?? []) {
      if (x?.type === "folder") walk(x.items, sanitizeText(x.name, 80));
      else if (x?.uri && (x.canAdd || x.isOwnedBySelf)) out.push({ uri: x.uri, name: sanitizeText(x.name, 200), image: safeImageUrl(x.images?.[0]?.url ?? ""), folder });
    }
  };
  walk(root?.items, "");
  return out;
}

/** Playlist picker with search and "new playlist". */
export function pickPlaylist(anchor: HTMLElement, d: ActionDeps, uris: string[]): void {
  const box = h("div", { class: "ob-pick-list" }, h("p", { class: "ob-muted" }, t("loading")));
  const input = h("input", { type: "search", class: "ob-input", placeholder: t("page.findPlaylist"), "aria-label": t("page.findPlaylist") });
  let all: Target[] = [], close = () => {};
  const add = async (target: Target) => {
    close();
    const api = P().PlaylistAPI;
    // tracks that are already there are skipped, as a second copy is rarely wanted
    const have = new Set<string>(((await api.getContents(target.uri, { limit: 1e6 }).catch(() => null))?.items ?? []).map((x: any) => String(x.uri)));
    const fresh = uris.filter((u) => !have.has(u));
    if (!fresh.length) { d.platform.notify(t("page.alreadyThere", { name: target.name })); return; }
    await change(d, () => api.add(target.uri, fresh, { after: "end" }), t("page.addedTo", { n: fresh.length, name: target.name }));
  };
  const create = async () => {
    const name = input.value.trim() || t("page.newPlaylist");
    close();
    await change(d, async () => {
      const uri = await P().RootlistAPI.createPlaylist(name, { before: "start" });
      if (!uri) throw new Error("no uri");
      await P().PlaylistAPI.add(uri, uris, { after: "end" });
    }, t("page.addedTo", { n: uris.length, name }));
  };
  const paint = () => {
    const q = fold(input.value.trim());
    const hits = all.filter((x) => !q || fold(`${x.name} ${x.folder}`).includes(q)).slice(0, 80);
    replace(box,
      h("button", { type: "button", class: "ob-pick", "data-nav": true, onClick: () => void create() }, h("span", { class: "ob-pick-art" }, icon("add", { size: 20 })), h("span", null, input.value.trim() ? t("page.createNamed", { name: input.value.trim() }) : t("page.newPlaylist"))),
      ...hits.map((x) => h("button", { type: "button", class: "ob-pick", "data-nav": true, onClick: () => void add(x) },
        h("span", { class: "ob-pick-art" }, x.image ? h("img", { src: x.image, alt: "", loading: "lazy" }) : icon("playlist", { size: 20 })), h("span", null, x.name, x.folder ? h("small", null, x.folder) : null))));
  };
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); box.querySelector<HTMLElement>("[data-nav]")?.focus(); } else if (e.key === "Enter") (box.querySelectorAll<HTMLElement>("[data-nav]")[input.value.trim() ? 1 : 0] ?? box.querySelector<HTMLElement>("[data-nav]"))?.click(); });
  close = openPanel(anchor, h("div", { class: "ob-pick-wrap" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("page.addToPlaylist"))), input, box), { label: t("page.addToPlaylist"), width: 340 });
  input.focus();
  ownPlaylists().then((l) => { all = l; paint(); }, () => { replace(box, h("p", { class: "ob-muted" }, t("page.changeFailed"))); });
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
