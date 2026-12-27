/**
 * One stack for everything that floats: menus, submenus, panels, dialogs and tooltips. It owns placement (flip, shift, size limit),
 * outside clicks, Escape, focus return and resize, so no surface brings its own copy. Listeners exist only while something is open.
 */
import { h } from "../core/dom.ts";
import { t } from "../i18n/index.ts";

export interface Box { left: number; right: number; top: number; bottom: number }
export type Side = "bottom" | "top" | "right" | "left";
export interface PlaceOptions { side?: Side; align?: "start" | "end" | "center"; gap?: number; margin?: number; maxHeight?: number }
export interface Placement { left: number; top: number; maxHeight: number; maxWidth: number; side: Side }

/**
 * Pure placement: the preferred side is kept while the surface fits there, otherwise the side with more room wins; then the surface is
 * shifted along the other axis until it lies inside the window. `maxHeight` is what fits, so a long list scrolls instead of leaving the screen.
 */
export function place(a: Box, size: { w: number; h: number }, vw: number, vh: number, o: PlaceOptions = {}): Placement {
  const m = o.margin ?? 8, gap = o.gap ?? 6, align = o.align ?? "start", want = o.side ?? "bottom";
  const maxWidth = Math.max(0, vw - 2 * m), w = Math.min(size.w, maxWidth), cap = o.maxHeight ?? Infinity;
  const room: Record<Side, number> = { bottom: vh - m - a.bottom - gap, top: a.top - gap - m, right: vw - m - a.right - gap, left: a.left - gap - m };
  const opposite: Record<Side, Side> = { bottom: "top", top: "bottom", left: "right", right: "left" };
  const vertical = want === "bottom" || want === "top";
  const need = vertical ? Math.min(size.h, cap) : w;
  const side: Side = room[want] >= need || room[want] >= room[opposite[want]] ? want : opposite[want];
  const clampX = (x: number) => Math.max(m, Math.min(vw - m - w, x));
  if (vertical) {
    const maxHeight = Math.max(Math.min(120, vh - 2 * m), Math.min(cap, room[side]));
    const hh = Math.min(size.h, maxHeight);
    const top = side === "bottom" ? a.bottom + gap : a.top - gap - hh;
    const x = align === "end" ? a.right - w : align === "center" ? (a.left + a.right - w) / 2 : a.left;
    return { left: Math.round(clampX(x)), top: Math.round(Math.max(m, Math.min(vh - m - hh, top))), maxHeight: Math.floor(maxHeight), maxWidth, side };
  }
  const maxHeight = Math.min(cap, vh - 2 * m), hh = Math.min(size.h, maxHeight);
  const y = align === "end" ? a.bottom - hh : align === "center" ? (a.top + a.bottom - hh) / 2 : a.top;
  return { left: Math.round(clampX(side === "right" ? a.right + gap : a.left - gap - w)), top: Math.round(Math.max(m, Math.min(vh - m - hh, y))), maxHeight: Math.floor(maxHeight), maxWidth, side };
}

export interface LayerOptions extends PlaceOptions {
  /** Element the surface belongs to: gets aria-expanded, and the focus back. */
  anchor?: HTMLElement;
  /** Fixed point (context menus) instead of the anchor's box. */
  point?: { x: number; y: number };
  /** Layer this one was opened from (a submenu); it stays open. */
  parent?: Layer;
  /** Centred by CSS instead of being placed. */
  modal?: boolean;
  onKey?: (e: KeyboardEvent) => boolean | void;
  onClose?: () => void;
  /** False: closing leaves the focus where it is. */
  restoreFocus?: boolean;
}

/**
 * Calls back when the client goes to another view: whatever floats over the old one is stale then. A replaced entry on the same
 * path (the page updating its own query) is not a move. Actions that do not navigate (play, menus) never get here.
 */
export function onNavigate(fn: () => void): () => void {
  const history = (window as unknown as { Spicetify?: { Platform?: { History?: { location?: { pathname?: string }; listen?: (f: (to: { pathname?: string }, action?: string) => void) => () => void } } } }).Spicetify?.Platform?.History;
  if (!history?.listen) return () => undefined;
  let path = history.location?.pathname;
  const off = history.listen((to, action) => {
    const moved = action === "PUSH" || action === "POP" || to?.pathname !== path;
    path = to?.pathname;
    if (moved) fn();
  });
  return () => off?.();
}

const stack: Layer[] = [];
let leave: (() => void) | null = null;
let listening = false;

export class Layer {
  readonly el: HTMLElement;
  readonly opts: LayerOptions;
  readonly parent?: Layer;
  private prev: HTMLElement | null;
  private ro: ResizeObserver | null = null;
  closed = false;

  constructor(el: HTMLElement, opts: LayerOptions) {
    this.el = el;
    this.opts = opts;
    // A menu opened from inside a panel or a dialog belongs to it.
    this.parent = opts.parent ?? (opts.anchor ? [...stack].reverse().find((l) => l.el.contains(opts.anchor!)) : opts.modal ? stack.at(-1) : undefined);
    this.prev = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    closeAbove(this.parent);
    stack.push(this);
    document.body.append(el);
    if (!opts.point) opts.anchor?.setAttribute("aria-expanded", "true");
    if (!opts.modal) {
      this.place();
      if (typeof ResizeObserver !== "undefined") { this.ro = new ResizeObserver(() => this.place()); this.ro.observe(el); }
    }
    listen(true);
  }

  place(): void {
    if (this.opts.modal || this.closed) return;
    const { point, anchor } = this.opts, s = this.el.style;
    const r: Box = point ? { left: point.x, right: point.x, top: point.y, bottom: point.y } : anchor?.getBoundingClientRect?.() ?? { left: 12, right: 200, top: 40, bottom: 76 };
    const vw = window.innerWidth || 1280;
    let vh = window.innerHeight || 800;
    // Keep page menus and panels from covering the bottom player dock unless opened from inside the dock itself.
    const dock = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".ob-dock") : null;
    if (dock) {
      const dr = dock.getBoundingClientRect();
      const fromDock = anchor ? dock.contains(anchor) : !!point && point.y >= dr.top && point.y <= dr.bottom;
      if (!fromDock && dr.height > 0 && dr.top > vh * 0.5) vh = Math.max(200, Math.floor(dr.top - 4));
    }
    // natural height: what the content wants, not what an earlier limit left
    const natural = Math.max(this.el.scrollHeight || 0, this.el.offsetHeight || 0) || 240;
    const p = place(r, { w: this.el.offsetWidth || 240, h: natural }, vw, vh, point ? { gap: 2, ...this.opts } : this.opts);
    s.maxHeight = `${p.maxHeight}px`;
    s.left = `${p.left}px`;
    // Anchored by the edge next to the anchor, so a list that grows upwards does not cover it.
    if (p.side === "top") { s.top = "auto"; s.bottom = `${Math.round((window.innerHeight || 800) - r.top + (this.opts.gap ?? 6))}px`; } else { s.bottom = "auto"; s.top = `${p.top}px`; }
    this.el.setAttribute("data-side", p.side);
  }

  close = (): void => {
    if (this.closed) return;
    closeAbove(this);
    this.closed = true;
    const i = stack.indexOf(this);
    if (i >= 0) stack.splice(i, 1);
    this.ro?.disconnect();
    const held = this.el.contains(document.activeElement);
    this.el.remove();
    if (!this.opts.point) this.opts.anchor?.setAttribute("aria-expanded", "false");
    if (held && this.opts.restoreFocus !== false) (this.opts.point ? this.prev : this.opts.anchor ?? this.prev)?.focus?.({ preventScroll: true });
    if (!stack.length) listen(false);
    this.opts.onClose?.();
  };
}

/** The open surface this control owns. A control redrawn while its surface was open is still the same control (data-item). */
export const layerOf = (anchor: HTMLElement): Layer | undefined =>
  stack.find((l) => { const a = l.opts.anchor; return !l.opts.point && !!a && (a === anchor || (!a.isConnected && !!a.dataset.item && a.dataset.item === anchor.dataset.item)); });

/** Closes what was opened after `keep`; without it, everything. */
function closeAbove(keep?: Layer): void {
  const from = keep ? stack.indexOf(keep) : -1;
  for (const l of stack.slice(from + 1).reverse()) l.close();
}
export const closeLayers = (): void => { for (const l of [...stack].reverse()) l.close(); };
export const topLayer = (): Layer | undefined => stack.at(-1);

function listen(on: boolean): void {
  if (on === listening) return;
  listening = on;
  const f = on ? "addEventListener" : "removeEventListener";
  document[f]("pointerdown", onDown, true);
  document[f]("keydown", onKey as EventListener, true);
  window[f]("resize", onResize);
  // the window's drag areas swallow clicks before the page sees them: while something is open the whole bar is ordinary page
  document.documentElement.toggleAttribute("data-ob-layer", on);
  if (on) leave = onNavigate(closeLayers);
  else { leave?.(); leave = null; }
}
const onResize = () => { for (const l of stack) l.place(); };
function onDown(e: Event): void {
  const n = e.target as Node | null;
  if (!n) return;
  // Every layer above the one that was clicked goes; a dialog closes itself through its backdrop.
  for (const l of [...stack].reverse()) {
    if (l.el.contains(n) || l.opts.modal || (!l.opts.point && (l.opts.anchor?.contains(n) || layerOf((n as Element).closest?.("[data-item]") as HTMLElement ?? document.body) === l))) return;
    l.close();
  }
}
function onKey(e: KeyboardEvent): void {
  const l = stack.at(-1);
  if (!l) return;
  if (l.opts.onKey?.(e)) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); l.close(); }
}

// ---------------------------------------------------------------- tooltips

const TIP_DELAY = 450;
let shortcutOf: (action: string) => string = () => "";
/** Lets tooltips name the current shortcut of the action a control runs (data-action). */
export function setShortcutSource(fn: (action: string) => string): void { shortcutOf = fn; }

/** One tooltip for all of Obsidian's controls. It takes over the `title` of the element the pointer or the focus rests on. */
export class Tooltips {
  private tip: HTMLElement | null = null;
  private on: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastShown = 0;

  init(): void {
    document.addEventListener("pointerover", this.over, true);
    document.addEventListener("focusin", this.focus, true);
    for (const e of ["pointerdown", "keydown", "wheel"] as const) document.addEventListener(e, this.hide, { capture: true, passive: true });
    window.addEventListener("blur", this.hide);
  }
  private find(n: EventTarget | null): HTMLElement | null {
    const el = (n as Element | null)?.closest?.<HTMLElement>("[title], [data-ob-tip]") ?? null;
    return el?.closest('[class^="ob-"], [class*=" ob-"], [class^="oh-"], [class^="ins-"]') ? el : null;
  }
  private over = (e: Event): void => { const el = this.find(e.target); if (el !== this.on) this.arm(el, Date.now() - this.lastShown < 300 ? 60 : TIP_DELAY); };
  private focus = (e: Event): void => { const n = e.target as HTMLElement; if (n.matches?.(":focus-visible")) this.arm(this.find(n), TIP_DELAY); };
  private arm(el: HTMLElement | null, wait: number): void {
    this.hide();
    if (!el) return;
    this.on = el;
    const title = el.getAttribute("title");
    if (title) { el.dataset.obTip = title; el.removeAttribute("title"); if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title); }
    this.timer = setTimeout(() => this.show(el), wait);
  }
  private show(el: HTMLElement): void {
    const text = el.dataset.obTip;
    if (!text || !el.isConnected || el.getAttribute("aria-expanded") === "true" || el.classList.contains("is-peek")) return;
    const keys = el.dataset.action ? shortcutOf(el.dataset.action) : "";
    // A label that is fully readable already needs no tooltip.
    if (!keys && (el.innerText ?? el.textContent)?.trim() === text && el.scrollWidth <= el.clientWidth) return;
    this.tip = h("div", { class: "ob-tip", role: "tooltip" }, h("span", null, text), keys ? h("kbd", { class: "ob-kbd" }, keys) : null);
    document.body.append(this.tip);
    const p = place(el.getBoundingClientRect(), { w: this.tip.offsetWidth, h: this.tip.offsetHeight }, innerWidth, innerHeight, { align: "center", gap: 8 });
    this.tip.style.left = `${p.left}px`;
    this.tip.style.top = `${p.top}px`;
    this.lastShown = Date.now();
    this.timer = setTimeout(this.hide, 8000); // a pointer left lying on a button must not keep covering the page
  }
  hide = (): void => {
    clearTimeout(this.timer);
    if (this.tip) { this.tip.remove(); this.tip = null; this.lastShown = Date.now(); }
    if (this.on?.dataset.obTip && !this.on.hasAttribute("title")) { this.on.setAttribute("title", this.on.dataset.obTip); delete this.on.dataset.obTip; }
    this.on = null;
  };
  dispose(): void {
    this.hide();
    document.removeEventListener("pointerover", this.over, true);
    document.removeEventListener("focusin", this.focus, true);
    for (const e of ["pointerdown", "keydown", "wheel"] as const) document.removeEventListener(e, this.hide, { capture: true });
    window.removeEventListener("blur", this.hide);
  }
}

// ---------------------------------------------------------------- horizontal lists

const LEFT = "M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z", RIGHT = "M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z";
/**
 * Arrows, Shift+wheel, keyboard and edge fades for a row that is wider than its place. With everything visible there is nothing to see.
 * `row` keeps being the scroll container, so touchpads and focus work as in any list.
 */
export function scroller(row: HTMLElement, label: string): HTMLElement {
  const arrow = (dir: -1 | 1) => {
    const b = h("button", { type: "button", class: `ob-hs-arrow ${dir < 0 ? "is-prev" : "is-next"}`, tabindex: "-1", hidden: true, "aria-label": `${t(dir < 0 ? "hs.prev" : "hs.next")}: ${label}`, onClick: () => page(dir) });
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 -960 960 960"); s.setAttribute("width", "20"); s.setAttribute("height", "20"); s.setAttribute("fill", "currentColor"); s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", dir < 0 ? LEFT : RIGHT);
    s.append(p); b.append(s);
    return b;
  };
  const prev = arrow(-1), next = arrow(1);
  row.classList.add("ob-hs-row");
  const wrap = h("div", { class: "ob-hs", role: "group", "aria-label": label }, prev, row, next);
  /** Moves by the cards that fit completely, and lands on the start of one. */
  const page = (dir: -1 | 1) => {
    const kids = [...row.children] as HTMLElement[], step = kids.length > 1 ? kids[1].offsetLeft - kids[0].offsetLeft : row.clientWidth;
    const by = step > 0 ? Math.max(1, Math.floor(row.clientWidth / step)) * step : row.clientWidth * 0.8;
    const calm = /maximum|reduced/.test(document.documentElement.getAttribute("data-ob-perf") ?? "") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({ left: (step > 0 ? Math.round(row.scrollLeft / step) * step : row.scrollLeft) + dir * by, behavior: calm ? "auto" : "smooth" });
  };
  let raf = 0;
  const sync = () => {
    raf = 0;
    const max = row.scrollWidth - row.clientWidth, at = row.scrollLeft;
    prev.hidden = at <= 2;
    next.hidden = at >= max - 2;
    wrap.classList.toggle("has-prev", !prev.hidden);
    wrap.classList.toggle("has-next", !next.hidden);
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(sync); };
  row.addEventListener("scroll", later, { passive: true });
  row.addEventListener("wheel", (e) => {
    // A plain wheel scrolls the page; only Shift turns it sideways. Touchpads send deltaX and need no help.
    if (!e.shiftKey || !e.deltaY || row.scrollWidth <= row.clientWidth) return;
    e.preventDefault();
    row.scrollLeft += e.deltaY;
  }, { passive: false });
  row.addEventListener("keydown", (e) => {
    if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || (e.target as HTMLElement).matches("input, textarea")) return;
    const items = [...row.querySelectorAll<HTMLElement>(":scope > button, :scope > a, :scope > [tabindex], :scope > * > button:first-child, :scope > * > a:first-child")];
    const i = items.findIndex((x) => x === document.activeElement || x.contains(document.activeElement));
    const to = items[i + (e.key === "ArrowRight" ? 1 : -1)];
    if (i < 0 || !to) return;
    e.preventDefault();
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  if (typeof ResizeObserver !== "undefined") {
    // Observers of removed elements are collected together with them; nothing to dispose.
    const ro = new ResizeObserver(later);
    ro.observe(row);
    const mo = new MutationObserver(later);
    mo.observe(row, { childList: true });
  }
  later();
  return wrap;
}
