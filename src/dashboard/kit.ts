/**
 * Obsidian Home — reusable presentation components (media card, track/artist rows, stat tile,
 * skeleton, empty and error states). Every module composes these; no module hand-rolls its own markup.
 */
import { h, safeImageUrl } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { locale, t } from "../i18n/index.ts";
import type { PeriodDelta } from "../history/analytics.ts";

export function skeleton(rows = 3): HTMLElement {
  return h("div", { className: "oh-skel", "aria-busy": "true", "aria-label": t("home.state.loading") },
    ...Array.from({ length: rows }, () => h("div", { className: "oh-skel-row" }, h("span", { className: "oh-skel-art" }), h("span", { className: "oh-skel-lines" }, h("i", {}), h("i", {})))));
}

export function emptyBlock(text: string, iconName: IconName = "album", action?: { label: string; onClick: () => void }): HTMLElement {
  return h("div", { className: "oh-empty" }, icon(iconName, { size: 28 }), h("p", {}, text),
    action ? h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: action.onClick }, action.label) : null);
}

export function errorBlock(text: string, retry?: () => void): HTMLElement {
  return h("div", { className: "oh-empty is-error", role: "alert" }, icon("warning", { size: 28 }), h("p", {}, text),
    retry ? h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: retry }, t("home.state.retry")) : null);
}

/** Artwork element. `url` may be a string or a lazily resolved promise; an icon tile stays when there is no picture or it fails to load. */
export function artwork(url: string | Promise<string> | null | undefined, cls: string, fallback: IconName = "album", round = false): HTMLElement {
  const known = typeof url === "string" ? safeImageUrl(url) : "";
  const box = h("span", { className: `oh-art ${cls}${round ? " is-round" : ""}`, "data-src": known || undefined }, icon(fallback, { size: 20 }));
  const apply = (u: string) => {
    const safe = safeImageUrl(u);
    if (!safe) return;
    const img = h("img", { src: safe, alt: "", decoding: "async", draggable: "false" });
    img.addEventListener("load", () => { box.replaceChildren(img); box.classList.add("is-loaded"); });
  };
  if (known) apply(known);
  else if (url && typeof url !== "string") void url.then(apply).catch(() => undefined);
  return box;
}

/** Shows another cover in an existing artwork box. The old picture stays until the new one has loaded, so nothing flashes. */
export function setArtwork(box: HTMLElement, url: string | null | undefined, fallback: IconName = "album"): void {
  const safe = safeImageUrl(url ?? "");
  if ((box.getAttribute("data-src") ?? "") === safe) return;
  const clearBox = () => { box.classList.remove("is-loaded"); box.replaceChildren(icon(fallback, { size: 20 })); };
  if (!safe) { box.removeAttribute("data-src"); clearBox(); return; }
  box.setAttribute("data-src", safe);
  const img = h("img", { src: safe, alt: "", decoding: "async", draggable: "false" });
  const current = () => box.getAttribute("data-src") === safe;
  img.addEventListener("load", () => { if (current()) { box.replaceChildren(img); box.classList.add("is-loaded"); } });
  img.addEventListener("error", () => { if (current()) clearBox(); });
}

export interface MediaCardOpts {
  /** Identity of the item (its URI): live refreshes keep the node, its cover and its handlers while this stays the same. */
  key?: string;
  title: string;
  subtitle?: string;
  image?: string | Promise<string> | null;
  round?: boolean;
  fallback?: IconName;
  onOpen: () => void;
  onPlay?: () => void;
  menu?: (ev: MouseEvent) => void;
}

const made = new WeakMap<Element, () => HTMLElement>();
/** A fresh card or row with the same content and handlers as `node` (null for anything else). */
export const rebuild = (node: Element): HTMLElement | null => made.get(node)?.() ?? null;

export function mediaCard(o: MediaCardOpts): HTMLElement {
  const card = h("div", { className: "oh-media", role: "group", "data-key": o.key || `${o.title}|${o.subtitle ?? ""}` },
    h("button", { className: "oh-media-open", type: "button", onClick: o.onOpen, "aria-label": o.title },
      artwork(o.image, "oh-art-card", o.fallback ?? "album", o.round),
      h("span", { className: "oh-media-title oh-trunc" }, o.title),
      o.subtitle ? h("span", { className: "oh-media-sub oh-trunc" }, o.subtitle) : null),
    o.onPlay ? h("button", { className: "oh-media-play", type: "button", "aria-label": t("home.action.play"), onClick: (e: Event) => { e.stopPropagation(); o.onPlay?.(); } }, icon("play", { size: 20, fill: true })) : null);
  if (o.menu) card.addEventListener("contextmenu", (e) => { e.preventDefault(); o.menu?.(e as MouseEvent); });
  made.set(card, () => mediaCard(o));
  return card;
}

export interface RowOpts {
  /** Identity of the item (its URI), see MediaCardOpts.key. */
  key?: string;
  rank?: number;
  title: string;
  subtitle?: string;
  trailing?: string;
  image?: string | Promise<string> | null;
  round?: boolean;
  fallback?: IconName;
  bar?: number; // 0..1
  onOpen: () => void;
  onPlay?: () => void;
  menu?: (ev: MouseEvent) => void;
}

export function mediaRow(o: RowOpts): HTMLElement {
  const row = h("div", { className: `oh-row${o.onPlay ? " can-play" : ""}`, "data-key": o.key || `${o.title}|${o.subtitle ?? ""}` },
    o.rank !== undefined ? h("span", { className: "oh-row-rank" }, new Intl.NumberFormat(locale()).format(o.rank)) : null,
    h("button", { className: "oh-row-open", type: "button", onClick: o.onOpen },
      artwork(o.image, "oh-art-row", o.fallback ?? "album", o.round),
      h("span", { className: "oh-row-meta" },
        h("span", { className: "oh-row-title oh-trunc" }, o.title),
        o.subtitle ? h("span", { className: "oh-row-sub oh-trunc" }, o.subtitle) : null,
        o.bar !== undefined ? h("span", { className: "oh-row-bar" }, h("i", { style: `width:${Math.max(4, Math.round(o.bar * 100))}%` })) : null)),
    o.trailing ? h("span", { className: "oh-row-trail" }, o.trailing) : null,
    o.onPlay ? h("button", { className: "oh-row-play", type: "button", "aria-label": t("home.action.play"), onClick: o.onPlay }, icon("play", { size: 16, fill: true })) : null);
  if (o.menu) row.addEventListener("contextmenu", (e) => { e.preventDefault(); o.menu?.(e as MouseEvent); });
  made.set(row, () => mediaRow(o));
  return row;
}

/** Delta chip: hidden entirely when there is no valid comparison (never invents a zero change). */
export function deltaChip(d: PeriodDelta | null | undefined): HTMLElement | null {
  if (!d || d.pct === null || !Number.isFinite(d.pct)) return null;
  const pct = Math.round(d.pct);
  const cls = pct > 0 ? "is-up" : pct < 0 ? "is-down" : "is-flat";
  const sign = pct > 0 ? "+" : "";
  return h("span", { className: `oh-delta ${cls}`, title: t("home.stat.vsPrevious") }, `${sign}${new Intl.NumberFormat(locale()).format(pct)}%`);
}

export function statTile(o: { label: string; value: string; hint?: string; delta?: PeriodDelta | null; accent?: boolean }): HTMLElement {
  return h("div", { className: `oh-stat${o.accent ? " is-accent" : ""}` },
    h("span", { className: "oh-stat-label" }, o.label),
    h("span", { className: "oh-stat-value" }, o.value),
    h("span", { className: "oh-stat-foot" }, deltaChip(o.delta), o.hint ? h("span", { className: "oh-stat-hint" }, o.hint) : null));
}

export function sectionTitle(text: string): HTMLElement {
  return h("h3", { className: "oh-sec-title" }, text);
}
