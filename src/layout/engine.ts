/**
 * Authoritative Responsive Layout Engine — Obsidian.
 *
 * - Synchronizes BOTH Obsidian CSS variables (--ob-left-w, --ob-right-w, --ob-left-gap,
 *   --ob-right-gap) AND Spotify's native variables (--left-sidebar-width,
 *   --right-sidebar-width) on <html> and .Root__top-container.
 * - Full-height VS Code-style resize separators (10px hit area, 2px hover/drag indicator,
 *   pointer capture, rAF updates, double-click to reset default width).
 * - Panel states: collapsed, expanded (remembers previous width), maximized.
 * - Drag-to-dock panel headers with visual left/right drop zone preview.
 */
import { h, nextFrame, setAttr } from "../core/dom.ts";
import { Emitter, Scope } from "../core/lifecycle.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import { DEFAULT_CONFIG, clamp } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import { islandGaps, islandVars } from "./islands.ts";
import { computeLayoutGeometry, LAYOUT_BOUNDS, type LayoutGeometry, type PanelState } from "./geometry.ts";

export class LayoutEngine {
  readonly events = new Emitter<{ change: LayoutGeometry }>();
  private scope = new Scope("layout-engine");
  private store: ConfigStore;
  private leftHandle: HTMLElement | null = null;
  private rightHandle: HTMLElement | null = null;
  private viewportWidth = 1280;
  private leftMax = false;
  private rightMax = false;
  private wide = false;
  private lastGeom: LayoutGeometry | null = null;
  private nativeIconOnly = false;
  private prevRootVars = new Map<string, string>();
  private prevTopVars = new Map<string, string>();
  private vtResolve: (() => void) | null = null;
  private vtActive = false;
  private vLeft: HTMLElement | null = null;
  private vRight: HTMLElement | null = null;

  constructor(store: ConfigStore) {
    this.store = store;
  }

  init(): void {
    this.viewportWidth = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
    this.apply();
    this.mountHandles();

    this.scope.add(this.store.events.on("change", ({ keys }) => {
      const discrete = keys.some((k) => k === "sidebarSwap" || k === "leftCollapsed" || k === "rightCollapsed" || k === "sidebarFullHeight");
      if (discrete) this.transition(() => { this.apply(); });
      else if (keys.some((k) => k === "leftWidth" || k === "rightWidth" || ["libraryRail", "libraryOwn", "lib", "islands", "panelGap", "radii", "dockExtra", "dockMode", "dockEnabled", "dockRadius"].includes(k))) this.apply();
    }));

    // Spotify's own collapse / expand buttons change the layout from React, in several steps, ~400ms after the click.
    // Freeze on the old frame, let it settle, then cross-fade once (no visible intermediate states = no "jumping").
    this.scope.on(document, "click", (e) => {
      const b = (e.target as Element | null)?.closest?.(".main-yourLibraryX-header button");
      if (!b || b.matches('[aria-label="Utwórz"], [aria-label="Create"]')) return;
      this.transition(() => new Promise<void>((res) => {
        this.vtResolve = res;
        this.scope.timeout(res, 700);
      }));
    }, true);

    if (typeof window !== "undefined") {
      let raf = 0;
      const onResize = () => {
        if (raf || typeof requestAnimationFrame === "undefined") return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (this.scope.isDisposed) return;
          const w = window.innerWidth || 1280;
          if (w !== this.viewportWidth) {
            this.viewportWidth = w;
            this.apply();
          }
        });
      };
      this.scope.on(window, "resize", onResize);
      this.scope.add(() => { if (raf) cancelAnimationFrame(raf); });
      // Spotify can still be resizing its window when a late-injected script (e.g. installed through Marketplace) starts:
      // re-sync the viewport a few times shortly after init so the first measurement is never stale.
      for (const ms of [500, 1500, 4000]) this.scope.timeout(onResize, ms);
    }

    // Observe .Root__top-container for native ResizeObserver changes (DPI/window snap)
    const top = typeof document !== "undefined" ? document.querySelector(".Root__top-container") : null;
    if (top) {
      this.scope.resize(top, (entries) => {
        const w = Math.round(entries[0]?.contentRect?.width ?? 0);
        if (w > 0 && Math.abs(w - this.viewportWidth) >= 2) {
          this.viewportWidth = w;
          this.apply();
        }
      });
    }

    this.watchNativeCollapse();

    if (!this.leftHandle || !this.rightHandle) {
      let tries = 0;
      const stop = this.scope.interval(() => {
        this.mountHandles();
        tries++;
        if ((this.leftHandle && this.rightHandle && this.vLeft && this.vRight) || tries >= 20) stop();
      }, 400);
    }
  }

  /** Runs a discrete layout change inside a View Transition (single cross-fade) when supported and motion is allowed. */
  private transition(run: () => void | Promise<void>): void {
    const doc = document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => unknown };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || /reduced|maximum/.test(document.documentElement.getAttribute("data-ob-perf") ?? "");
    if (!doc.startViewTransition || reduced || this.vtActive) {
      void run();
      return;
    }
    this.vtActive = true;
    try {
      const vt = doc.startViewTransition(run) as { finished?: Promise<unknown> };
      Promise.resolve(vt.finished).catch(() => {}).finally(() => { this.vtActive = false; });
    } catch {
      this.vtActive = false;
      void run();
    }
  }

  /** Follow Spotify's own "collapse library" rail so the grid track shrinks with it (no dead 400px column). */
  private watchNativeCollapse(): void {
    if (typeof document === "undefined") return;
    let tries = 0;
    const hook = (): boolean => {
      const lib = document.querySelector<HTMLElement>(".main-yourLibraryX-libraryContainer");
      if (!lib) return false;
      // The rail state comes from the collapse button's label ("Collapse Your Library" = expanded,
      // "Open Your Library" = rail). The old class-count heuristic also fired while dragging a track over
      // the library (Spotify adds a drop-target class), which made the layout flip back and forth.
      const EXPANDED = /zwi[ńn]|collapse|minimi|cerrar|schlie|r[ée]duire|riduci|свернуть|fechar|colaps/i;
      const RAIL = /otw[óo]rz|open|abrir|[öo]ffnen|ouvrir|apri|развернуть|rozwi|expand/i;
      const read = () => {
        const label = document.querySelector(".main-yourLibraryX-collapseButton button")?.getAttribute("aria-label") ?? "";
        const collapsed = EXPANDED.test(label) ? false : RAIL.test(label) ? true : this.nativeIconOnly;
        if (collapsed !== this.nativeIconOnly) {
          this.nativeIconOnly = collapsed;
          this.apply();
        }
      };
      read();
      let rq = 0;
      const header = lib.closest(".Root__nav-bar") ?? lib;
      this.scope.observe(header, { subtree: true, attributes: true, attributeFilter: ["aria-label"] }, () => {
        if (rq) return;
        rq = requestAnimationFrame(() => { rq = 0; read(); });
      });
      const nav = lib.closest<HTMLElement>(".Root__nav-bar");
      if (nav) {
        // Spotify's "Expand Your Library" makes the nav wider than its grid track (it overlays the main view on purpose).
        this.scope.resize(nav, () => {
          const wide = nav.getBoundingClientRect().width > this.geometry.leftWidth + 40 && this.geometry.leftWidth > 0;
          document.documentElement.toggleAttribute("data-ob-left-wide", wide);
        });
      }
      return true;
    };
    if (hook()) return;
    const stop = this.scope.interval(() => {
      tries++;
      if (hook() || tries > 40) stop();
    }, 400);
  }

  /** The library shows as a narrow rail: Obsidian's own state, or Spotify's when its library is used. */
  private get iconOnly(): boolean { const c = this.store.get(); return c.libraryOwn ? this.railNow() : this.nativeIconOnly; }
  /** The own library is narrow: chosen by the user, or because the window is narrower than they allow. */
  railNow(): boolean { const c = this.store.get(); return c.libraryRail || (c.lib.autoRail > 0 && window.innerWidth < c.lib.autoRail); }

  private limits() {
    const c = this.store.get(), g = islandGaps(c.islands, c.panelGap);
    return { leftMin: c.lib.min, leftMax: c.lib.max, gapLeft: g.left, gapRight: g.right, outer: g.outer };
  }

  effective(): LayoutGeometry {
    const c = this.store.get();
    const leftState: PanelState = c.leftCollapsed ? "collapsed" : this.leftMax ? "maximized" : "expanded";
    const rightState: PanelState = c.rightCollapsed || this.wide ? "collapsed" : this.rightMax ? "maximized" : "expanded";
    return computeLayoutGeometry({
      viewportWidth: this.viewportWidth,
      swap: c.sidebarSwap,
      leftState,
      rightState,
      leftWidth: c.leftWidth,
      rightWidth: c.rightWidth,
      leftIconOnly: this.iconOnly,
      ...this.limits(),
    });
  }

  apply(override?: Partial<{ leftWidth: number; rightWidth: number }>): LayoutGeometry {
    const c = this.store.get();
    const leftState: PanelState = c.leftCollapsed ? "collapsed" : this.leftMax ? "maximized" : "expanded";
    const rightState: PanelState = c.rightCollapsed || this.wide ? "collapsed" : this.rightMax ? "maximized" : "expanded";
    const g = computeLayoutGeometry({
      viewportWidth: this.viewportWidth,
      swap: c.sidebarSwap,
      leftState,
      rightState,
      leftWidth: override?.leftWidth ?? c.leftWidth,
      rightWidth: override?.rightWidth ?? c.rightWidth,
      leftIconOnly: this.iconOnly,
      ...this.limits(),
    });
    this.lastGeom = g;

    if (typeof document !== "undefined") {
      const root = document.documentElement;
      const top = document.querySelector<HTMLElement>(".Root__top-container");
      const setVar = (k: string, v: string) => {
        if (!this.prevRootVars.has(k)) {
          const prev = typeof root.style.getPropertyValue === "function" ? root.style.getPropertyValue(k) : "";
          this.prevRootVars.set(k, prev);
        }
        root.style.setProperty(k, v);
        if (top) {
          if (!this.prevTopVars.has(k)) {
            const prev = typeof top.style.getPropertyValue === "function" ? top.style.getPropertyValue(k) : "";
            this.prevTopVars.set(k, prev);
          }
          top.style.setProperty(k, v);
        }
      };
      setVar("--ob-left-w", `${g.leftWidth}px`);
      setVar("--ob-right-w", `${g.rightWidth}px`);
      setVar("--ob-left-gap", `${g.leftGap}px`);
      setVar("--ob-right-gap", `${g.rightGap}px`);
      // Keep Spotify's own native layout variables in exact lockstep so native children NEVER overflow their grid tracks
      setVar("--left-sidebar-width", `${g.leftWidth}px`);
      setVar("--ob-lib-open", `${c.leftWidth}px`);
      setVar("--right-sidebar-width", `${g.rightWidth}px`);
      const isl = islandVars({ islands: c.islands, radius: c.radii.panel, gap: c.panelGap, swap: g.swap, left: g.leftState !== "collapsed", right: g.rightState !== "collapsed", full: c.sidebarFullHeight, dockAt: c.dockEnabled ? c.dockExtra.position : "bottom", dockFlat: !c.dockEnabled || c.dockMode === "integrated", dockRadius: c.dockRadius < 0 ? c.radii.panel : c.dockRadius });
      for (const [k, v] of Object.entries(isl)) setVar(k, v);
      for (const k of ["--isl-d-r", "--isl-d-w", "--isl-d-c"]) if (!isl[k] && this.prevRootVars.has(k)) { root.style.removeProperty(k); top?.style.removeProperty(k); }
      setAttr(root, "data-ob-isl-top", String(c.islands.top));

      root.toggleAttribute?.("data-ob-left-icons", this.iconOnly);
      setAttr(root, "data-ob-swap", g.swap ? "true" : "false");
      setAttr(root, "data-ob-fullh", c.sidebarFullHeight);
      setAttr(root, "data-ob-left-collapsed", g.leftState === "collapsed" ? "true" : "false");
      setAttr(root, "data-ob-right-collapsed", g.rightState === "collapsed" ? "true" : "false");
      setAttr(root, "data-ob-left-max", g.leftState === "maximized" ? "true" : "false");
      setAttr(root, "data-ob-right-max", g.rightState === "maximized" ? "true" : "false");
    }

    this.events.emit("change", g);
    if (this.vtResolve) {
      const r = this.vtResolve;
      this.vtResolve = null;
      nextFrame(r);
    }
    return g;
  }

  /** Measured (DOM) vs expected (model) panel rectangles, plus overlap detection. For diagnostics. */
  measure(): Record<string, unknown> {
    if (typeof document === "undefined") return { available: false };
    const rect = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const left = rect(".Root__nav-bar");
    const main = rect(".Root__main-view");
    const right = rect(".Root__right-sidebar");
    const cols = [left, main, right].filter((r): r is { x: number; w: number; h: number } => !!r && r.w > 4).sort((a, b) => a.x - b.x);
    const overlaps: string[] = [];
    for (let i = 1; i < cols.length; i++) {
      const prevEnd = cols[i - 1].x + cols[i - 1].w;
      if (cols[i].x < prevEnd - 1) overlaps.push(`columns ${i - 1}/${i} overlap by ${prevEnd - cols[i].x}px`);
    }
    const g = this.geometry;
    const drift: string[] = [];
    if (left && g.leftWidth > 0 && Math.abs(left.w - g.leftWidth) > 2) drift.push(`left measured ${left.w} expected ${g.leftWidth}`);
    if (right && g.rightWidth > 0 && Math.abs(right.w - g.rightWidth) > 2) drift.push(`right measured ${right.w} expected ${g.rightWidth}`);
    if (main && Math.abs(main.w - g.mainWidth) > 2) drift.push(`main measured ${main.w} expected ${g.mainWidth}`);
    return { viewportWidth: this.viewportWidth, state: { left: g.leftState, right: g.rightState, swap: g.swap }, measured: { left, main, right }, overlaps, drift, consistent: overlaps.length === 0 && drift.length === 0 };
  }

  get geometry(): LayoutGeometry {
    return this.lastGeom ?? this.effective();
  }

  /** Native "Collapse Your Library" toggle (rail <-> full). */
  private toggleRail(): void {
    const c = this.store.get();
    if (c.libraryOwn) { this.store.update({ libraryRail: !c.libraryRail }); return; }
    document.querySelector<HTMLElement>(".main-yourLibraryX-collapseButton button")?.click();
  }

  /**
   * One collapse control for the Library: expanded -> icon rail (Spotify's own collapse) -> hidden -> expanded.
   * (Before, the top-bar button and Spotify's header button were two unrelated collapses.)
   */
  cycleLeft(): void {
    this.leftMax = false;
    if (this.store.get().leftCollapsed) {
      this.store.update({ leftCollapsed: false });
      if (this.iconOnly) this.toggleRail();
    } else if (this.iconOnly) {
      this.store.update({ leftCollapsed: true });
    } else {
      this.toggleRail();
    }
  }

  toggleLeft(): void {
    this.leftMax = false;
    this.store.update({ leftCollapsed: !this.store.get().leftCollapsed });
  }

  /** Lends the room of the right panel to a page that needs it (Theme Studio). The user's own setting is not touched. */
  setWide(on: boolean): void {
    if (on === this.wide) return;
    this.wide = on;
    this.apply();
  }

  toggleRight(): void {
    this.rightMax = false;
    if (this.wide) {
      this.setWide(false);
      if (!this.store.get().rightCollapsed) return;
    }
    this.store.update({ rightCollapsed: !this.store.get().rightCollapsed });
  }

  toggleMaximize(side: "left" | "right"): void {
    if (side === "left") {
      this.leftMax = !this.leftMax;
      if (this.store.get().leftCollapsed) this.store.update({ leftCollapsed: false });
      else this.apply();
    } else {
      this.rightMax = !this.rightMax;
      if (this.store.get().rightCollapsed) this.store.update({ rightCollapsed: false });
      else this.apply();
    }
  }

  swapSidebars(): void {
    this.store.update({ sidebarSwap: !this.store.get().sidebarSwap });
  }

  setSide(panel: "left" | "right", targetSide: "left" | "right"): void {
    const wantSwap = panel !== targetSide;
    if (this.store.get().sidebarSwap !== wantSwap) this.store.update({ sidebarSwap: wantSwap });
  }

  resetLayout(): void {
    this.leftMax = false;
    this.rightMax = false;
    this.store.update({
      sidebarSwap: DEFAULT_CONFIG.sidebarSwap,
      leftCollapsed: DEFAULT_CONFIG.leftCollapsed,
      rightCollapsed: DEFAULT_CONFIG.rightCollapsed,
      leftWidth: DEFAULT_CONFIG.leftWidth,
      rightWidth: DEFAULT_CONFIG.rightWidth,
    });
  }

  /**
   * Starts a drag-to-dock gesture from a panel header (e.g. Playback Center header).
   * Displays visual Left/Right docking targets and drop preview; updates swap on drop.
   */
  startHeaderDockDrag(panel: "left" | "right", startEv: PointerEvent): void {
    if (startEv.button !== 0) return;
    const target = startEv.target as HTMLElement | null;
    if (target?.closest("button, input, a, [role='tab']")) return;
    startEv.preventDefault();

    const startX = startEv.clientX;
    let active = false;
    let chosenSide: "left" | "right" | null = null;
    let overlay: HTMLElement | null = null;
    let leftZone: HTMLElement | null = null;
    let rightZone: HTMLElement | null = null;

    const showOverlay = () => {
      leftZone = h("div", { class: "ob-dock-zone is-left" }, h("span", null, t("opt_left")));
      rightZone = h("div", { class: "ob-dock-zone is-right" }, h("span", null, t("layout_swap")));
      overlay = h("div", { class: "ob-dock-overlay", "aria-hidden": "true" }, leftZone, rightZone);
      document.body.append(overlay);
    };

    const onMove = (ev: PointerEvent) => {
      if (!active && Math.abs(ev.clientX - startX) > 14) {
        active = true;
        showOverlay();
      }
      if (!active) return;
      const vw = window.innerWidth || 1280;
      chosenSide = ev.clientX < vw * 0.4 ? "left" : ev.clientX > vw * 0.6 ? "right" : null;
      leftZone?.classList.toggle("is-hot", chosenSide === "left");
      rightZone?.classList.toggle("is-hot", chosenSide === "right");
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      overlay?.remove();
      if (active && chosenSide) this.setSide(panel, chosenSide);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  private mountHandles(): void {
    if (typeof document === "undefined") return;
    // side handles are grid items of the window itself: inside a panel its rounded, clipped edge would cut them
    const grid = document.querySelector<HTMLElement>(".Root__top-container"), leftHost = q("leftSidebar"), rightHost = q("rightSidebar");
    if (leftHost && !this.leftHandle?.isConnected) { this.leftHandle?.remove(); this.leftHandle = this.makeHandle("left"); (grid ?? leftHost).append(this.leftHandle); }
    if (rightHost && !this.rightHandle?.isConnected) { this.rightHandle?.remove(); this.rightHandle = this.makeHandle("right"); (grid ?? rightHost).append(this.rightHandle); }
    if (leftHost && !this.vLeft?.isConnected) { this.vLeft?.remove(); this.vLeft = this.makeVHandle("left"); leftHost.append(this.vLeft); }
    if (rightHost && !this.vRight?.isConnected) { this.vRight?.remove(); this.vRight = this.makeVHandle("right"); rightHost.append(this.vRight); }
  }

  /** Is this panel currently running down to the window edge (data-ob-fullh)? */
  private isFull(side: "left" | "right"): boolean {
    const v = this.store.get().sidebarFullHeight;
    return v === "both" || v === side;
  }

  private setFull(side: "left" | "right", on: boolean): void {
    const l = side === "left" ? on : this.isFull("left");
    const r = side === "right" ? on : this.isFull("right");
    this.store.update({ sidebarFullHeight: l && r ? "both" : l ? "left" : r ? "right" : "none" });
  }

  /**
   * Bottom-edge handle: drag DOWN past a threshold to let the column run to the window edge (dock fits between),
   * drag UP to give the space back. Same interaction model as the side handles: pointer capture, live tooltip,
   * magnetic threshold, Escape cancels, keyboard Arrow Up/Down.
   */
  private makeVHandle(side: "left" | "right"): HTMLElement {
    const el = h("div", {
      class: `ob-resize-handle-v is-${side}`,
      role: "separator",
      "aria-orientation": "horizontal",
      "aria-label": t("layout_resize_v"),
      tabindex: "0",
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); this.setFull(side, true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); this.setFull(side, false); }
    });
    el.addEventListener("dblclick", (e) => { e.preventDefault(); this.setFull(side, !this.isFull(side)); });
    el.addEventListener("pointerdown", (startEv) => {
      if (startEv.button !== 0) return;
      startEv.preventDefault();
      startEv.stopPropagation();
      el.setPointerCapture?.(startEv.pointerId);
      const startY = startEv.clientY;
      const startFull = this.isFull(side);
      const THRESH = 36;
      let want = startFull;
      el.classList.add("is-dragging");
      document.documentElement.classList.add("ob-is-resizing-v");
      const tip = h("div", { class: "ob-resize-tip", "aria-hidden": "true" });
      document.body.append(tip);
      const onMove = (ev: PointerEvent) => {
        const dy = ev.clientY - startY;
        want = startFull ? !(dy < -THRESH) : dy > THRESH;
        el.classList.toggle("is-armed", want !== startFull);
        tip.textContent = want !== startFull ? (want ? t("layout_release_extend") : t("layout_release_retract")) : t(startFull ? "layout_drag_up" : "layout_drag_down");
        tip.style.left = `${ev.clientX + 14}px`;
        tip.style.top = `${ev.clientY + 14}px`;
      };
      const finish = (ev: Event) => {
        el.releasePointerCapture?.((startEv as PointerEvent).pointerId);
        tip.remove();
        el.classList.remove("is-dragging", "is-armed");
        document.documentElement.classList.remove("ob-is-resizing-v");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        window.removeEventListener("keydown", onKey, true);
        if (ev.type !== "pointercancel" && want !== startFull) this.setFull(side, want);
      };
      const onKey = (ke: KeyboardEvent) => { if (ke.key === "Escape") { want = startFull; finish(new Event("pointercancel")); } };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
      window.addEventListener("keydown", onKey, true);
    });
    return el;
  }

  private makeHandle(side: "left" | "right"): HTMLElement {
    const el = h("div", {
      class: `ob-resize-handle is-${side}`,
      role: "separator",
      "aria-orientation": "vertical",
      "aria-label": t("layout_resize"),
      tabindex: "0",
    });

    // Double-click separator restores default width
    el.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (side === "left") {
        this.leftMax = false;
        this.store.update({ leftWidth: LAYOUT_BOUNDS.LEFT_DEFAULT, leftCollapsed: false });
      } else {
        this.rightMax = false;
        this.store.update({ rightWidth: LAYOUT_BOUNDS.RIGHT_DEFAULT, rightCollapsed: false });
      }
    });

    // Keyboard resize support
    el.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 32 : 16;
      const swap = this.store.get().sidebarSwap;
      const isOnLeft = (side === "left") !== swap;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const delta = (e.key === "ArrowRight" ? 1 : -1) * (isOnLeft ? step : -step);
        if (side === "left") {
          this.leftMax = false;
          this.store.update({ leftWidth: clamp(this.store.get().leftWidth + delta, this.store.get().lib.min, this.store.get().lib.max, LAYOUT_BOUNDS.LEFT_DEFAULT), leftCollapsed: false });
        } else {
          this.rightMax = false;
          this.store.update({ rightWidth: clamp(this.store.get().rightWidth + delta, LAYOUT_BOUNDS.RIGHT_MIN, LAYOUT_BOUNDS.RIGHT_MAX, LAYOUT_BOUNDS.RIGHT_DEFAULT), rightCollapsed: false });
        }
      }
    });

    // Smooth rAF pointer-capture resizing with guaranteed cleanup
    el.addEventListener("pointerdown", (startEv) => {
      if (startEv.button !== 0) return;
      startEv.preventDefault();
      startEv.stopPropagation();
      el.setPointerCapture?.(startEv.pointerId);
      el.classList.add("is-dragging");
      document.documentElement.classList.add("ob-is-resizing");

      const startX = startEv.clientX;
      const startW = side === "left" ? this.geometry.leftWidth || this.store.get().leftWidth : this.geometry.rightWidth || this.store.get().rightWidth;
      const swap = this.store.get().sidebarSwap;
      const dir = (side === "left") !== swap ? 1 : -1;
      let latestW = startW;
      let raf = 0;

      const min = side === "left" ? this.store.get().lib.min : LAYOUT_BOUNDS.RIGHT_MIN;
      const max = side === "left" ? this.store.get().lib.max : LAYOUT_BOUNDS.RIGHT_MAX;
      const def = side === "left" ? LAYOUT_BOUNDS.LEFT_DEFAULT : LAYOUT_BOUNDS.RIGHT_DEFAULT;
      let rawW = startW;
      const tip = h("div", { class: "ob-resize-tip", "aria-hidden": "true" });
      document.body.append(tip);

      const onMove = (ev: PointerEvent) => {
        rawW = startW + (ev.clientX - startX) * dir;
        // VS Code-style: magnetic snap to the default width, and a pull-to-collapse zone below the minimum.
        const snapped = Math.abs(rawW - def) <= 10 ? def : rawW;
        latestW = Math.min(max, Math.max(min, snapped));
        const willCollapse = rawW < min - 60;
        el.classList.toggle("is-collapsing", willCollapse);
        tip.textContent = willCollapse ? t("layout_release_collapse") : `${Math.round(latestW)}px${latestW === def ? " · " + t("layout_default") : ""}`;
        tip.style.left = `${ev.clientX + 14}px`;
        tip.style.top = `${ev.clientY + 14}px`;
        if (!raf) {
          raf = requestAnimationFrame(() => {
            raf = 0;
            this.apply(side === "left" ? { leftWidth: latestW } : { rightWidth: latestW });
          });
        }
      };

      let cancelled = false;
      const onKey = (ev: KeyboardEvent) => { if (ev.key !== "Escape") return; ev.preventDefault(); ev.stopPropagation(); cancelled = true; finish(); };
      const finish = () => {
        if (raf) cancelAnimationFrame(raf);
        tip.remove();
        el.classList.remove("is-dragging", "is-collapsing");
        document.documentElement.classList.remove("ob-is-resizing");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        window.removeEventListener("keydown", onKey, true);
        if (cancelled) { this.apply(); return; }
        if (rawW < min - 60) {
          if (side === "left") this.store.update({ leftCollapsed: true });
          else this.store.update({ rightCollapsed: true });
          return;
        }
        if (side === "left") {
          this.leftMax = false;
          this.store.update({ leftWidth: Math.round(latestW), leftCollapsed: false });
        } else {
          this.rightMax = false;
          this.store.update({ rightWidth: Math.round(latestW), rightCollapsed: false });
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
      window.addEventListener("keydown", onKey, true);
    });

    return el;
  }

  dispose(): void {
    this.leftHandle?.remove();
    this.rightHandle?.remove();
    this.leftHandle = null;
    this.rightHandle = null;
    this.vLeft?.remove();
    this.vRight?.remove();
    this.vLeft = this.vRight = null;
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      const top = document.querySelector<HTMLElement>(".Root__top-container");
      root.classList.remove("ob-is-resizing", "ob-is-resizing-v");
      for (const [k, prev] of this.prevRootVars.entries()) {
        if (prev) root.style.setProperty(k, prev);
        else root.style.removeProperty(k);
      }
      this.prevRootVars.clear();
      if (top) {
        for (const [k, prev] of this.prevTopVars.entries()) {
          if (prev) top.style.setProperty(k, prev);
          else top.style.removeProperty(k);
        }
      }
      this.prevTopVars.clear();
      const attrs = [
        "data-ob-swap", "data-ob-fullh", "data-ob-left-collapsed", "data-ob-right-collapsed",
        "data-ob-left-max", "data-ob-right-max", "data-ob-isl-top",
      ];
      for (const a of attrs) root.removeAttribute(a);
    }
    this.scope.dispose();
  }
}
