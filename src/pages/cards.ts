/** Cards and section heads shared by the artist, album, search and browse pages. */
import { h, type Child } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { scroller } from "../components/layer.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";

export interface CardDeps { platform: SpotifyPlatform; store: ConfigStore }
const FALLBACK: Record<string, IconName> = { artist: "artist", user: "person", playlist: "playlist", album: "album", track: "library", episode: "audio", show: "audio", audiobook: "audio" };

/** A link inside Obsidian's pages: a real anchor, opened by the client's own router. */
export function pageLink(d: CardDeps, uri: string, cls: string, ...kids: Child[]): HTMLElement {
  const path = d.platform.uriToPath(uri);
  if (!path) return h("span", { class: cls }, ...kids);
  return h("a", { class: cls, href: path, draggable: "false", onClick: (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); d.platform.navigate(path); } }, ...kids);
}

export function card(d: CardDeps, e: SpotifyEntity, o: { wide?: boolean; tag?: string } = {}): HTMLElement {
  const path = d.platform.uriToPath(e.uri);
  const open = () => { if (path) d.platform.navigate(path); };
  const playable = !/^spotify:(user|genre|page|section):/.test(e.uri);
  return h("article", {
    class: `ob-ecard is-${e.type}${o.wide ? " is-wide" : ""}`, tabindex: "0", role: "link", "aria-label": [e.name, e.subtitle].filter(Boolean).join(", "), draggable: "true", "data-uri": e.uri,
    onClick: open,
    onKeydown: (ev: KeyboardEvent) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) { ev.preventDefault(); open(); } },
    onContextmenu: (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); openEntityMenu(d, e.uri, ev, undefined, { name: e.name, subtitle: e.subtitle, image: e.image ?? "" }); },
    onDragstart: (ev: DragEvent) => { ev.dataTransfer?.setData(e.type === "track" ? "text/x-spotify-tracks" : "text/plain", e.type === "track" ? e.uri : e.uri.replace(/^spotify:(\w+):/, "https://open.spotify.com/$1/")); },
  },
    h("span", { class: "ob-ecard-art" }, e.image ? h("img", { src: e.image, alt: "", loading: "lazy", decoding: "async", draggable: "false" }) : icon(FALLBACK[e.type] ?? "library", { size: 32 }),
      playable ? h("button", { type: "button", class: "ob-ecard-play", tabindex: "-1", "aria-label": `${t("home.action.play")}: ${e.name}`, onClick: (ev: MouseEvent) => { ev.stopPropagation(); d.platform.play(e.uri); } }, icon("play", { size: 24, fill: true })) : null),
    h("span", { class: "ob-ecard-txt" }, h("strong", { title: e.name }, e.name), h("span", { title: e.subtitle || undefined }, [o.tag, e.subtitle].filter(Boolean).join(" · "))));
}

/** Cards that fill whole rows. With `rows` the rest stays hidden until "show all". */
export function cardGrid(d: CardDeps, items: SpotifyEntity[], o: { rows?: number; wide?: boolean; tag?: (e: SpotifyEntity) => string } = {}): HTMLElement {
  return h("div", { class: `ob-egrid${o.wide ? " is-wide" : ""}${o.rows ? ` is-rows-${o.rows}` : ""}` }, ...items.map((e) => card(d, e, { wide: o.wide, tag: o.tag?.(e) })));
}

/** Section links of a page, in one row that scrolls when there are many. */
export function navRow(nav: HTMLElement): HTMLElement {
  const w = scroller(nav, nav.getAttribute("aria-label") ?? "");
  w.classList.add("ob-page-navrow", "is-small");
  return w;
}

export function section(id: string, title: string, body: Child | Child[], action?: Child): HTMLElement {
  return h("section", { class: "ob-psec", id: `ob-sec-${id}`, "aria-label": title }, h("header", { class: "ob-psec-head" }, h("h2", null, title), action ?? null), ...(Array.isArray(body) ? body : [body]));
}

/** One row with arrows that opens to the full grid on request. */
export function expandable(d: CardDeps, id: string, title: string, items: SpotifyEntity[], o: Parameters<typeof cardGrid>[2] = {}): HTMLElement | null {
  if (!items.length) return null;
  const grid = cardGrid(d, items, o), row = scroller(grid, title);
  grid.classList.add("is-row");
  const btn = h("button", { type: "button", class: "ob-plink", "aria-expanded": "false", onClick: () => { const all = !grid.classList.toggle("is-row"); grid.scrollLeft = 0; btn.setAttribute("aria-expanded", String(all)); btn.textContent = t(all ? "page.showLess" : "page.showAll"); } }, t("page.showAll"));
  return section(id, title, row, items.length > 4 ? btn : null);
}
