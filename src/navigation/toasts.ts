/**
 * Toast positioning: Spotify's notistack container is placed with a fixed bottom offset that ignores the real
 * playback bar, leaving ~116 px of dead space. This measures the actual bar (any dock layout / sidebar width / window
 * size) and publishes CSS variables, so a toast sits 14 px above the player and is centred over the main content.
 * Event-driven (ResizeObserver + window resize), no polling.
 */
import { Scope } from "../core/lifecycle.ts";

const CLEARANCE = 14;
/** notistack keeps ~6 px of its own padding below each toast; subtracting it makes the VISIBLE gap the stated 14 px. */
const CONTAINER_INSET = 6;
const BAR_SELECTORS = [".Root__now-playing-bar", ".main-nowPlayingBar-nowPlayingBar", ".main-nowPlayingBar-container", ".ob-dock"];

export class ToastDock {
  private scope = new Scope("toasts");
  private raf = 0;
  private observed = new Set<Element>();
  private ro: ResizeObserver | null = null;
  readonly stats = { updates: 0 };

  init(): void {
    if (typeof window === "undefined") return;
    this.ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.schedule()) : null;
    this.scope.on(window, "resize", () => this.schedule());
    this.scope.add(() => { this.ro?.disconnect(); if (this.raf) cancelAnimationFrame(this.raf); });
    this.schedule();
    // The bar / main view mount a little after start-up: bounded retry until both exist, then observers take over.
    let tries = 0;
    const stop = this.scope.interval(() => { this.schedule(); if (this.observed.size >= 2 || ++tries > 40) stop(); }, 500);
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.update(); });
  }

  private watch(el: Element | null): void {
    if (el && !this.observed.has(el) && this.ro) { this.ro.observe(el); this.observed.add(el); }
  }

  /** Top edge (viewport y) of the visible player: the highest of the known bar elements that has a real size. */
  static barTop(doc: Document): number | null {
    let top: number | null = null;
    for (const sel of BAR_SELECTORS) {
      const el = doc.querySelector(sel);
      const r = el?.getBoundingClientRect();
      if (r && r.height > 8 && r.width > 8) top = top === null ? r.top : Math.min(top, r.top);
    }
    return top;
  }

  private update(): void {
    const root = document.documentElement;
    const bar = document.querySelector(".Root__now-playing-bar");
    const main = document.querySelector(".Root__main-view");
    this.watch(bar);
    this.watch(main);
    const top = ToastDock.barTop(document);
    if (top !== null) root.style.setProperty("--ob-toast-bottom", `${Math.max(CLEARANCE - CONTAINER_INSET, Math.round(window.innerHeight - top + CLEARANCE - CONTAINER_INSET))}px`);
    const mr = main?.getBoundingClientRect();
    if (mr && mr.width > 0) {
      root.style.setProperty("--ob-toast-left", `${Math.round(mr.left)}px`);
      root.style.setProperty("--ob-toast-width", `${Math.round(mr.width)}px`);
    }
    this.stats.updates++;
  }

  dispose(): void {
    this.scope.dispose();
    const root = document.documentElement;
    for (const v of ["--ob-toast-bottom", "--ob-toast-left", "--ob-toast-width"]) root.style.removeProperty(v);
  }
}
