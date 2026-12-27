/**
 * Obsidian Home — Interactive Modular Dashboard & Home Mode Controller.
 *
 * Modes:
 * - "obsidian": Full Obsidian Home dashboard overlay on the Home route.
 * - "native": Native Spotify Home (Obsidian dashboard unmounted).
 * - "hybrid": Obsidian dashboard rendered above native Spotify Home recommendations.
 */
import { h, replace, setAttr } from "../core/dom.ts";
import { Scope, type Disposer } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import { downloadText } from "../history/utils.ts";
import { openPopoverMenu } from "../components/ui.ts";
import { openHomeDialog } from "./dialog.ts";
import { HomeHeader } from "../home/header.ts";
import { openModuleLibrary } from "./picker.ts";
import { fitBody } from "./fit.ts";
import { applyLook, overflowOf } from "./look.ts";
import { configForm, livePreview, type Draft, type Size } from "./form.ts";
import { CHROMELESS, instanceName, moduleName } from "./modules/shared.ts";
import {
  clampModuleBounds,
  compactLayout,
  findNextOpenSlot,
  projectLayoutForColumns,
  resolveCollisions,
  placementFree,
  settleModule,
  responsiveColumns,
  UndoRedoStack,
  validateAndMigrateLayout,
} from "./grid.ts";
import type { GridRect } from "./types.ts";
import { BUILTIN_DASHBOARD_PRESETS, LEGACY_MINIMAL_SIGNATURE, createPresetLayout, layoutSignature } from "./presets.ts";
import { createDefaultRegistry } from "./modules/index.ts";
import type {
  DashboardLayout,
  DashboardPresetId,
  DashboardRuntimeDeps,
  HomeMode,
  ModuleDefinition,
  ModuleInstance,
} from "./types.ts";

const HOME_UI_REV = 2;
const ROW_HEIGHT = 80;

/** One module on the grid. `inst` follows the saved layout, so handlers always see the current position and flags. */
interface MountedModule {
  inst: ModuleInstance;
  /** Everything that requires a rebuild; position and size are applied in place instead. */
  sig: string;
  card: HTMLElement;
  dispose: Disposer | null;
}

export class ObsidianHome {
  readonly registry = createDefaultRegistry();
  private scope = new Scope("obsidian-home");
  private mountScope: Scope | null = null;
  private rootEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private barEl: HTMLElement | null = null;
  private isEditing = false;
  private activeCols = 12;
  private undoStack = new UndoRedoStack<DashboardLayout>(40);
  private mounted = new Map<string, MountedModule>();
  private deps: DashboardRuntimeDeps;
  private editSnapshot: DashboardLayout | null = null;
  private pendingFocus: string | null = null;
  private liveEl: HTMLElement | null = null;
  private header: HomeHeader | null = null;
  private barSig = "";
  private savedScroll = 0;
  /** Another route is open: Home stays built but hidden and idle, so returning is instant and keeps its scroll position. */
  private suspended = false;
  /** An Obsidian workspace covers Home. */
  private covered = false;
  private pendingEdit = false;
  private paused = false;
  /** Developer inspector data: one record per mounted module (local only, no account data). */
  private modStats = new Map<string, { type: string; deps: string[]; mountedAt: number; refreshes: number; lastAt: number; lastMs: number }>();

  constructor(deps: DashboardRuntimeDeps) {
    this.deps = deps;
  }

  init(): void {
    // One-time upgrade: Obsidian Home is the default experience. A "native" mode persisted by an earlier build is
    // switched once; afterwards Native Home is an explicit opt-out in Settings -> Home and is never overridden again.
    const cur = this.deps.store.get();
    if ((cur.homeUiRev ?? 0) < HOME_UI_REV) this.deps.store.update({ homeUiRev: HOME_UI_REV, ...(cur.homeMode === "native" ? { homeMode: "obsidian" as HomeMode } : {}) });
    this.scope.add(this.deps.platform.events.on("route", () => this.syncRoute()));
    this.scope.add(
      this.deps.store.events.on("change", ({ keys }) => {
        if (
          keys.some((k) =>
            ["homeMode", "activeLayoutId", "dashboardLayouts", "dashboardHeader", "dashboardDensity", "dashboardBorders", "dashboardFont", "gridGap", "language"].includes(k),
          )
        ) {
          this.syncRoute();
        }
      }),
    );
    this.syncRoute();
    // Bounded startup retry for late-injected / slowly-mounted .Root__main-view
    if (!this.rootEl && this.isHomeRoute() && (this.deps.store.get().homeMode ?? "obsidian") !== "native") {
      let tries = 0;
      const stop = this.scope.interval(() => {
        this.syncRoute();
        tries++;
        if (this.rootEl || tries >= 25) stop();
      }, 300);
    }
  }

  private isHomeRoute(): boolean {
    const p = this.deps.platform.route();
    return p === "" || p === "/" || /^\/intl-[^/]+\/?$/.test(p);
  }

  getActiveLayout(): DashboardLayout {
    const cfg = this.deps.store.get();
    const layouts = cfg.dashboardLayouts ?? {};
    const activeId = cfg.activeLayoutId || "preset-minimal";
    const stored = layouts[activeId];
    // A stored default that still has the untouched 6.1.0-beta.1 geometry was never customized: upgrade it to the new design.
    if (stored && !(activeId === "preset-minimal" && layoutSignature(stored) === LEGACY_MINIMAL_SIGNATURE)) return structuredClone(stored);
    const presetKey = activeId.replace(/^preset-/, "") as DashboardPresetId;
    if (BUILTIN_DASHBOARD_PRESETS.includes(presetKey)) {
      return createPresetLayout(presetKey);
    }
    return createPresetLayout("minimal");
  }

  private saveLayout(layout: DashboardLayout, recordUndo = false): void {
    if (recordUndo) {
      this.undoStack.push(this.getActiveLayout());
    }
    const cfg = this.deps.store.get();
    const nextLayouts = { ...(cfg.dashboardLayouts ?? {}), [layout.id]: { ...layout, updatedAt: Date.now() } };
    this.deps.store.update({ activeLayoutId: layout.id, dashboardLayouts: nextLayouts });
  }

  applyPreset(presetId: DashboardPresetId): void {
    const cfg = this.deps.store.get();
    const id = `preset-${presetId}`;
    const existing = cfg.dashboardLayouts?.[id];
    const layout = existing ? structuredClone(existing) : createPresetLayout(presetId);
    this.undoStack.clear();
    this.saveLayout(layout, false);
  }

  resetActiveLayout(): void {
    const cur = this.getActiveLayout();
    const presetId = cur.presetId && BUILTIN_DASHBOARD_PRESETS.includes(cur.presetId) ? cur.presetId : "minimal";
    const fresh = createPresetLayout(presetId);
    fresh.id = cur.id;
    fresh.name = cur.name;
    this.saveLayout(fresh, true);
  }

  /** Enter/leave edit mode. Leaving with `commit=false` restores the layout captured when editing began (Cancel). */
  setEditMode(on: boolean, commit = true): void {
    if (on === this.isEditing) return;
    if (on) {
      this.editSnapshot = this.getActiveLayout();
      this.undoStack.clear();
    } else if (!commit && this.editSnapshot) {
      this.saveLayout(this.editSnapshot, false);
    }
    if (!on) this.editSnapshot = null;
    this.isEditing = on;
    if (this.rootEl && !this.suspended) this.render();
  }

  /** Opens the layout editor from anywhere: goes to Home first when another page is open. */
  openEditor(): void {
    if ((this.deps.store.get().homeMode ?? "obsidian") === "native") this.setHomeMode("obsidian");
    if (this.isHomeRoute() && this.rootEl) { this.setEditMode(true); return; }
    this.pendingEdit = true;
    this.deps.platform.navigate("/");
  }

  /** Tells Home that a workspace covers it, so its modules stop refreshing until they can be seen again. */
  setCovered(on: boolean): void {
    if (this.covered === on) return;
    this.covered = on;
    this.applyPause();
  }

  private applyPause(): void {
    if (typeof document === "undefined") return;
    const pause = this.suspended || this.covered;
    const root = document.documentElement;
    if (this.paused === pause) return;
    this.paused = pause;
    if (pause) root.setAttribute("data-oh-paused", "true");
    else { root.removeAttribute("data-oh-paused"); document.dispatchEvent(new Event("oh-resume")); }
  }

  isEditingLayout(): boolean {
    return this.isEditing;
  }

  toggleEditMode(): void {
    this.setEditMode(!this.isEditing);
  }

  setHomeMode(mode: HomeMode): void {
    this.deps.store.update({ homeMode: mode });
  }

  syncRoute(): void {
    const mode = this.deps.store.get().homeMode ?? "obsidian";
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-ob-home-mode", mode);
    }
    if (mode === "native") {
      this.unmount();
      return;
    }
    if (!this.isHomeRoute()) {
      this.suspend();
      return;
    }
    const host = q("mainView");
    if (!host) return; // Spotify is still building the page; the next route or retry tick mounts Home
    const target = mode === "hybrid" ? (host.querySelector<HTMLElement>(".main-view-container__scroll-node-child") ?? host) : host;
    if (!this.rootEl) this.mount();
    const root = this.rootEl!;
    root.classList.toggle("is-hybrid", mode === "hybrid");
    const moved = root.parentElement !== target;
    if (moved) { if (mode === "hybrid") target.prepend(root); else target.append(root); }
    const resumed = this.suspended;
    this.suspended = false;
    root.hidden = false;
    // Measuring forces a layout of the whole page. Coming back needs none: the ResizeObserver corrects the columns before paint.
    if (moved) this.activeCols = this.measureCols(host);
    this.render();
    if ((moved || resumed) && this.savedScroll) root.scrollTop = this.savedScroll;
    this.applyPause();
    if (this.pendingEdit) { this.pendingEdit = false; this.setEditMode(true); }
  }

  /** Columns that fit the space inside the padding (what the ResizeObserver reports later, so there is no second layout pass). */
  private measureCols(host: HTMLElement): number {
    const root = this.rootEl;
    let w = root?.clientWidth ?? 0;
    if (w && root && typeof getComputedStyle === "function") {
      const cs = getComputedStyle(root);
      w -= (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    }
    return responsiveColumns(w || host.clientWidth || 1200);
  }

  private mount(): void {
    this.mountScope = new Scope("obsidian-home-mount");
    const root = h("section", { className: "oh-home", "data-ob-home": "true", role: "region", "aria-label": t("home.region") });
    this.rootEl = root;
    this.savedScroll = 0;
    // The header owns its greeting/message elements and updates them in place.
    this.header = new HomeHeader({ platform: this.deps.platform, history: this.deps.history, store: this.deps.store }, root, this.mountScope);
    this.barEl = h("div", { className: "oh-home-bar" });
    this.gridEl = h("div", { className: "oh-grid" });
    this.liveEl = h("div", { className: "oh-sr-only", "aria-live": "polite", role: "status" });
    this.barSig = "";
    root.append(this.barEl, this.gridEl, this.liveEl);
    this.header.start();
    this.mountScope.on(root, "scroll", () => { if (!this.suspended) this.savedScroll = root.scrollTop; }, { passive: true });
    this.mountScope.resize(root, (entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (!w || this.suspended) return; // hidden: keep the last layout
      const next = responsiveColumns(w);
      if (next !== this.activeCols) { this.activeCols = next; this.renderGrid(); }
    });
  }

  private suspend(): void {
    if (this.suspended || !this.rootEl) return;
    this.setEditMode(false);
    this.suspended = true;
    this.rootEl.hidden = true;
    this.applyPause();
  }

  private dropModule(id: string): void {
    const m = this.mounted.get(id);
    if (!m) return;
    try { m.dispose?.(); } catch { /* a broken module must not block the others */ }
    m.card.remove();
    this.mounted.delete(id);
    this.modStats.delete(id);
  }

  private unmount(): void {
    for (const id of [...this.mounted.keys()]) this.dropModule(id);
    this.header?.dispose();
    this.header = null;
    this.mountScope?.dispose();
    this.mountScope = null;
    this.editSnapshot = null;
    this.rootEl?.remove();
    this.rootEl = this.gridEl = this.barEl = this.liveEl = null;
    this.isEditing = false;
    this.suspended = false;
    this.applyPause();
  }

  private announce(msg: string): void {
    if (this.liveEl) this.liveEl.textContent = msg;
  }

  private installedCounts(): Map<string, number> {
    const m = new Map<string, number>();
    for (const x of this.getActiveLayout().modules) m.set(x.type, (m.get(x.type) ?? 0) + 1);
    return m;
  }

  private undo(): void {
    const prev = this.undoStack.undo(this.getActiveLayout());
    if (prev) { this.saveLayout(prev, false); this.announce(t("home.edit.undone")); }
  }

  private redo(): void {
    const next = this.undoStack.redo(this.getActiveLayout());
    if (next) { this.saveLayout(next, false); this.announce(t("home.edit.redone")); }
  }

  private render(): void {
    if (!this.rootEl) return;
    const cfg = this.deps.store.get();
    const hdr = cfg.dashboardHeader;
    setAttr(this.rootEl, "data-font", cfg.dashboardFont ?? "sans");
    setAttr(this.rootEl, "data-density", cfg.dashboardDensity ?? "comfortable");
    setAttr(this.rootEl, "aria-label", t("home.region"));
    this.rootEl.classList.toggle("is-editing", this.isEditing);
    this.renderBar(hdr.showEditButton || hdr.hidden);
    if (this.gridEl) {
      setAttr(this.gridEl, "data-borders", cfg.dashboardBorders ?? "subtle");
      this.gridEl.classList.toggle("is-editing", this.isEditing);
    }
    this.renderGrid();
  }

  /** Greeting row and edit toolbar; rebuilt only when something in them changes. */
  private renderBar(showEdit: boolean): void {
    if (!this.barEl || !this.header) return;
    const hd = this.deps.store.get().dashboardHeader, small = hd.hidden || hd.compact || (!hd.showGreeting && !hd.showMessage);
    const sig = [JSON.stringify(hd), locale(), this.isEditing, showEdit, this.undoStack.canUndo, this.undoStack.canRedo].join("|");
    if (sig === this.barSig) return;
    this.barSig = sig;
    const titleEl = this.header.titleEl, summaryEl = this.header.summaryEl;

    const moreBtn = h("button", { className: "oh-icon-btn", type: "button", "aria-label": t("home.menu.more"), "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => this.openMenu(moreBtn) }, icon("more", { size: 20 }));
    const actions = h("div", { className: "oh-home-actions" },
      showEdit ? h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => this.setEditMode(true) }, icon("edit", { size: 16 }), h("span", {}, t("home.customize"))) : null,
      h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => this.deps.openInsights() }, icon("insights", { size: 16 }), h("span", {}, t("insights.title"))),
      moreBtn);

    const headerEl = h("header", { className: `oh-home-header is-${hd.size} is-at-${hd.align}${small ? " is-small" : ""}${hd.hidden || (!hd.showGreeting && !hd.showMessage) ? " is-bare" : ""}` }, h("div", { className: "oh-home-heading" }, titleEl, summaryEl), this.isEditing ? null : actions);

    const editBar = this.isEditing
      ? h("div", { className: "oh-editbar", role: "toolbar", "aria-label": t("home.edit.toolbar") },
          h("div", { className: "oh-editbar-text" }, h("strong", {}, t("home.edit.title")), h("span", {}, t("home.edit.hint"))),
          h("div", { className: "oh-editbar-actions" },
            h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => this.openModulePicker() }, icon("add", { size: 16 }), h("span", {}, t("home.addModule"))),
            h("button", { className: "oh-icon-btn", type: "button", "aria-label": t("home.edit.undo"), title: t("home.edit.undo"), disabled: !this.undoStack.canUndo, onClick: () => this.undo() }, icon("undo", { size: 20 })),
            h("button", { className: "oh-icon-btn oh-flip", type: "button", "aria-label": t("home.edit.redo"), title: t("home.edit.redo"), disabled: !this.undoStack.canRedo, onClick: () => this.redo() }, icon("undo", { size: 20 })),
            h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => this.tidyLayout() }, t("home.edit.tidy")),
            h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => this.setEditMode(false, false) }, t("cancel")),
            h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => this.setEditMode(false, true) }, icon("check", { size: 16 }), h("span", {}, t("home.doneEditing")))))
      : null;

    replace(this.barEl, headerEl, editBar);
  }

  private openMenu(anchor: HTMLElement): void {
    const cfg = this.deps.store.get();
    const activeId = this.getActiveLayout().id;
    const items = [
      { label: t("home.layout"), header: true, onSelect: () => undefined },
      ...BUILTIN_DASHBOARD_PRESETS.filter((p) => p !== "custom").map((p) => ({ label: t(`home.preset.${p}`), active: activeId === `preset-${p}`, onSelect: () => this.applyPreset(p) })),
      ...Object.values(cfg.dashboardLayouts ?? {}).filter((l) => !l.id.startsWith("preset-")).map((l) => ({ label: l.name, active: activeId === l.id, onSelect: () => this.deps.store.update({ activeLayoutId: l.id }) })),
      { label: t("home.mode"), header: true, onSelect: () => undefined },
      ...(["obsidian", "hybrid", "native"] as HomeMode[]).map((m) => ({ label: t(`home.mode.${m}`), active: (cfg.homeMode ?? "obsidian") === m, onSelect: () => this.setHomeMode(m) })),
      { label: t("home.menu.manage"), header: true, onSelect: () => undefined },
      { label: t("home.addModule"), iconName: "add" as const, onSelect: () => this.openModulePicker() },
      { label: t("home.layout.saveAs"), iconName: "copy" as const, onSelect: () => this.saveLayoutAs() },
      ...(activeId.startsWith("preset-") ? [] : [
        { label: t("home.layout.rename"), iconName: "edit" as const, onSelect: () => { const cur = this.getActiveLayout(); this.askName(t("home.layout.rename"), cur.name, (name) => this.saveLayout({ ...cur, name }, false)); } },
        { label: t("home.layout.delete"), iconName: "delete" as const, onSelect: () => this.deleteLayout() },
      ]),
      { label: t("home.menu.export"), iconName: "export" as const, onSelect: () => downloadText(`obsidian-layout-${activeId}.json`, JSON.stringify(this.getActiveLayout(), null, 2), "application/json") },
      { label: t("home.menu.import"), iconName: "import" as const, onSelect: () => this.pickImport() },
      { label: t("home.menu.reset"), iconName: "reset" as const, onSelect: () => this.resetActiveLayout() },
      { label: t("home.menu.settings"), iconName: "settings" as const, onSelect: () => this.deps.openSettings("home") },
    ];
    openPopoverMenu(anchor, items, "right");
  }

  private pickImport(): void {
    const input = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      const res = this.importLayoutJSON(await f.text());
      this.announce(res.ok ? t("home.menu.imported") : t("home.menu.importFailed"));
    });
    document.body.append(input);
    input.click();
  }

  /** Live dashboard inspector: mounted modules, their data dependencies and refresh timings. */
  inspector(): Record<string, unknown> {
    const now = Date.now();
    return {
      mounted: this.rootEl !== null,
      editing: this.isEditing,
      columns: this.activeCols,
      modules: [...this.modStats.entries()].map(([id, m]) => ({ id, type: m.type, deps: m.deps, refreshes: m.refreshes, lastRefreshAgoMs: m.lastAt ? now - m.lastAt : null, lastRefreshMs: Math.round(m.lastMs * 10) / 10, mountedForMs: now - m.mountedAt })),
      subscriptions: { platform: this.deps.platform.events.count(), history: this.deps.history.events.count(), config: this.deps.store.events.count() },
      history: { ...this.deps.history.stats, live: this.deps.history.liveSession() ? true : false },
      paused: this.paused,
    };
  }

  private renderGrid(): void {
    const grid = this.gridEl;
    if (!grid) return;
    const layout = this.getActiveLayout();
    const cols = this.activeCols;
    const projected = projectLayoutForColumns(layout.modules, cols, layout.columns);
    grid.style.setProperty("--oh-cols", String(cols));
    grid.style.setProperty("--oh-row-h", `${ROW_HEIGHT}px`);
    grid.style.setProperty("--oh-gap", `${this.gap()}px`);

    const visible = projected.filter((m) => (this.isEditing || !m.hidden) && this.registry.has(m.type));
    const keep = new Set(visible.map((m) => m.id));
    for (const id of [...this.mounted.keys()]) if (!keep.has(id)) this.dropModule(id);

    const cards: HTMLElement[] = [];
    let maxRow = 0;
    for (const inst of visible) {
      maxRow = Math.max(maxRow, inst.y + inst.h);
      const sig = JSON.stringify([inst.type, inst.config, !!inst.locked, !!layout.locked, !!inst.hidden, this.isEditing, locale()]);
      let m = this.mounted.get(inst.id);
      if (m && m.sig === sig) m.inst = inst;
      else {
        if (m) this.dropModule(inst.id);
        m = this.mountModule(inst, sig, !!layout.locked);
        this.mounted.set(inst.id, m);
      }
      this.place(m.card, inst);
      cards.push(m.card);
    }

    const extra: HTMLElement[] = [];
    if (!cards.length) {
      extra.push(h("div", { className: "oh-empty oh-home-empty" }, icon("homePage", { size: 40 }), h("h2", {}, t("home.empty.title")), h("p", {}, t("home.empty.body")),
        h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => this.openModulePicker() }, icon("add", { size: 16 }), h("span", {}, t("home.addModule")))));
    }
    if (this.isEditing) for (let r = 0; r < maxRow + 2; r++) for (let c = 0; c < cols; c++) extra.push(h("i", { className: "oh-guide", style: `grid-column:${c + 1};grid-row:${r + 1}`, "aria-hidden": "true" }));

    // Cards already in place are not touched: moving a node would restart its images and lose focus and scroll.
    const want = new Set<Node>(cards);
    for (const n of [...grid.childNodes]) if (!want.has(n)) (n as ChildNode).remove();
    cards.forEach((card, i) => { const at = grid.childNodes[i] ?? null; if (at !== card) grid.insertBefore(card, at); });
    grid.prepend(...extra);

    if (this.pendingFocus) {
      const m = this.mounted.get(this.pendingFocus);
      this.pendingFocus = null;
      m?.card.focus();
    }
  }

  private gap(): number { return this.deps.store.get().gridGap; }

  private place(card: HTMLElement, r: { x: number; y: number; w: number; h: number }): void {
    card.style.gridColumn = `${r.x + 1} / span ${r.w}`;
    card.style.gridRow = `${r.y + 1} / span ${r.h}`;
    card.classList.toggle("is-narrow", r.w <= 3);
    card.classList.toggle("is-short", r.h <= 2);
    card.classList.toggle("is-tiny", r.h <= 1);
  }

  private mountModule(inst: ModuleInstance, sig: string, layoutLocked: boolean): MountedModule {
    const def = this.registry.get(inst.type)!;
    const name = instanceName(def, inst.config);
    const body = h("div", { className: `oh-card-body oh-p-${def.pattern ?? "utility"}` });
    const canMove = this.isEditing && !inst.locked && !layoutLocked;
    const card = h("article", {
      className: `oh-card${inst.hidden ? " is-hidden" : ""}${inst.locked ? " is-locked" : ""}${CHROMELESS.has(inst.type) && !this.isEditing ? " is-chromeless" : ""}`,
      "data-mod-id": inst.id, "data-mod-type": inst.type, "data-pattern": def.pattern ?? "utility",
      tabIndex: this.isEditing ? 0 : undefined,
      "aria-label": this.isEditing ? t("home.edit.cardLabel", { name }) : name,
    },
      h("header", { className: "oh-card-head", hidden: !this.isEditing && !!inst.config.hideTitle },
        this.isEditing ? h("span", { className: `oh-handle${canMove ? "" : " is-disabled"}`, title: canMove ? t("home.edit.drag") : t("home.edit.locked"), "aria-hidden": "true" }, icon(canMove ? "drag" : "privacy", { size: 20 })) : null,
        h("h2", { className: "oh-card-title" }, h("span", {}, name)),
        this.isEditing ? null : this.rangeChip(inst, def)),
      body);
    applyLook(card, inst.config);
    const m: MountedModule = { inst, sig, card, dispose: null };
    if (this.isEditing) card.querySelector(".oh-card-head")?.append(this.buildEditControls(m, def, name));
    if (canMove) {
      this.attachDragAndResize(m, def);
      card.addEventListener("keydown", (e) => this.handleCardKeydown(e, m.inst, def));
    }
    this.modStats.set(inst.id, { type: inst.type, deps: def.dataDependencies, mountedAt: Date.now(), refreshes: 0, lastAt: 0, lastMs: 0 });
    const unfit = fitBody(body, { title: name, mode: () => overflowOf(inst.config) });
    try {
      const d = def.render({
        container: body, instance: inst, deps: this.deps, isEditing: this.isEditing,
        onConfigChange: (patch) => this.updateModuleConfig(inst.id, patch),
        touch: (ms) => { const s = this.modStats.get(inst.id); if (s) { s.refreshes++; s.lastAt = Date.now(); s.lastMs = ms; } },
      });
      m.dispose = () => { unfit(); if (typeof d === "function") d(); };
    } catch (err) {
      unfit();
      console.error(`[Obsidian] module "${inst.type}" failed`, err);
      replace(body, h("div", { className: "oh-empty is-error", role: "alert" }, icon("warning", { size: 28 }), h("p", {}, t("home.state.error")), h("code", {}, err instanceof Error ? err.message : ""),
        h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => { this.dropModule(inst.id); this.renderGrid(); } }, t("home.state.retry"))));
    }
    return m;
  }

  /** Shows which period a ranking/statistic covers and lets the user change it in place (no settings workspace needed). */
  private rangeChip(inst: ModuleInstance, def: ModuleDefinition): HTMLElement | null {
    const field = def.configSchema.find((f) => f.key === "range" && f.type === "select" && f.options);
    if (!field?.options) return null;
    const current = String(inst.config.range ?? def.defaultConfig.range ?? field.options[0].value);
    const label = (v: string) => { const o = field.options!.find((x) => x.value === v); return o ? t(o.label) : v; };
    const btn = h("button", { className: "oh-range", type: "button", "aria-haspopup": "menu", "aria-label": `${t("cfg.range")}: ${label(current)}`, title: t("cfg.range"),
      onClick: () => openPopoverMenu(btn, [{ label: t("cfg.range"), header: true, onSelect: () => undefined }, ...field.options!.map((o) => ({ label: t(o.label), active: o.value === current, onSelect: () => this.updateModuleConfig(inst.id, { range: o.value }) }))], "right") },
      h("span", {}, label(current)), icon("chevronRight", { size: 16 }));
    return btn;
  }

  private toolBtn(label: string, ic: Parameters<typeof icon>[0], onClick: () => void, extra = ""): HTMLButtonElement {
    return h("button", { className: `oh-icon-btn is-small${extra}`, type: "button", title: label, "aria-label": label, onClick: (e: Event) => { e.stopPropagation(); onClick(); } }, icon(ic, { size: 16 }));
  }

  private buildEditControls(m: MountedModule, def: ModuleDefinition, name: string): HTMLElement {
    const inst = m.inst;
    return h("div", { className: "oh-card-tools" },
      this.toolBtn(`${t("home.edit.configure")}: ${name}`, "settings", () => this.openModuleSettings(m.inst, def)),
      this.toolBtn(`${t("home.edit.duplicate")}: ${name}`, "copy", () => this.duplicateModule(m.inst)),
      this.toolBtn(`${inst.locked ? t("home.edit.unlock") : t("home.edit.lock")}: ${name}`, "privacy", () => this.toggleModuleFlag(inst.id, "locked"), inst.locked ? " is-on" : ""),
      this.toolBtn(`${t("home.edit.remove")}: ${name}`, "delete", () => this.removeModule(inst.id), " is-danger"));
  }

  private attachDragAndResize(m: MountedModule, def: ModuleDefinition): void {
    const card = m.card;
    const handle = card.querySelector<HTMLElement>(".oh-handle");
    const head = card.querySelector<HTMLElement>(".oh-card-head");
    const resizeHandle = h("div", { className: "oh-resize", title: t("home.edit.resize"), "aria-hidden": "true" }, h("i", {}));
    card.append(resizeHandle);
    const gridEl = this.gridEl;
    if (!gridEl) return;
    const metrics = () => {
      const gw = gridEl.clientWidth || 1000;
      const gap = this.gap();
      const colW = (gw - gap * (this.activeCols - 1)) / this.activeCols;
      return { cw: colW + gap, rh: ROW_HEIGHT + gap };
    };

    const startGesture = (e: PointerEvent, mode: "move" | "resize") => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest("button")) return;
      e.preventDefault();
      e.stopPropagation();
      const { cw, rh } = metrics();
      const inst = m.inst;
      const sx = e.clientX, sy = e.clientY, top = gridEl.getBoundingClientRect().top;
      const others = projectLayoutForColumns(this.getActiveLayout().modules, this.activeCols, this.getActiveLayout().columns);
      const ox = inst.x, oy = inst.y, ow = inst.w, oh = inst.h;
      let cur = { x: ox, y: oy, w: ow, h: oh };
      const ghost = h("div", { className: "oh-drop", "aria-hidden": "true" });
      ghost.style.gridColumn = `${ox + 1} / span ${ow}`;
      ghost.style.gridRow = `${oy + 1} / span ${oh}`;
      gridEl.append(ghost);
      card.classList.add(mode === "move" ? "is-dragging" : "is-resizing");
      document.documentElement.setAttribute("data-oh-gesture", "1"); // background refreshes wait until the gesture ends
      const target = e.currentTarget as HTMLElement;
      try { target.setPointerCapture(e.pointerId); } catch { /* not capturable */ }

      const onMove = (ev: PointerEvent) => {
        // the page may scroll under a gesture: the grid's own movement counts too
        const dx = ev.clientX - sx, dy = ev.clientY - sy - (gridEl.getBoundingClientRect().top - top);
        if (mode === "move") {
          card.style.transform = `translate(${dx}px, ${dy}px)`;
          cur = { x: Math.max(0, Math.min(this.activeCols - ow, ox + Math.round(dx / cw))), y: Math.max(0, oy + Math.round(dy / rh)), w: ow, h: oh };
        } else {
          const c = clampModuleBounds({ ...inst, w: ow + Math.round(dx / cw), h: oh + Math.round(dy / rh) }, def, this.activeCols);
          cur = { x: ox, y: oy, w: c.w, h: c.h };
          card.style.gridColumn = `${ox + 1} / span ${cur.w}`;
          card.style.gridRow = `${oy + 1} / span ${cur.h}`;
        }
        ghost.style.gridColumn = `${cur.x + 1} / span ${cur.w}`;
        ghost.style.gridRow = `${cur.y + 1} / span ${cur.h}`;
        ghost.classList.toggle("is-invalid", !placementFree(others, inst.id, cur));
      };
      const finish = (apply: boolean) => {
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        target.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onEsc, true);
        try { target.releasePointerCapture(e.pointerId); } catch { /* released */ }
        ghost.remove();
        document.documentElement.removeAttribute("data-oh-gesture");
        document.dispatchEvent(new Event("oh-gesture-end"));
        card.classList.remove("is-dragging", "is-resizing");
        card.style.transform = "";
        if (apply && (cur.x !== ox || cur.y !== oy || cur.w !== ow || cur.h !== oh)) { this.pendingFocus = inst.id; this.commitModuleRect(inst.id, this.toLayoutRect(cur, this.getActiveLayout().columns)); }
        else { card.style.gridColumn = `${ox + 1} / span ${ow}`; card.style.gridRow = `${oy + 1} / span ${oh}`; }
      };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);
      const onEsc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); finish(false); } };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
      target.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onEsc, true);
    };

    for (const el of [handle, head]) el?.addEventListener("pointerdown", (e) => startGesture(e as PointerEvent, "move"));
    resizeHandle.addEventListener("pointerdown", (e) => startGesture(e, "resize"));
  }

  private handleCardKeydown(e: KeyboardEvent, inst: ModuleInstance, def: ModuleDefinition): void {
    if (!this.isEditing || inst.locked || e.target !== e.currentTarget) return;
    const resize = e.shiftKey;
    let { x, y, w, h: height } = inst;
    if (e.key === "ArrowRight") resize ? w++ : x++;
    else if (e.key === "ArrowLeft") resize ? w-- : x--;
    else if (e.key === "ArrowDown") resize ? height++ : y++;
    else if (e.key === "ArrowUp") resize ? height-- : y--;
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); this.removeModule(inst.id); return; }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); this.redo(); return; }
    else return;
    e.preventDefault();
    const c = clampModuleBounds({ ...inst, x, y, w, h: height }, def, this.activeCols);
    this.pendingFocus = inst.id;
    this.commitModuleRect(inst.id, this.toLayoutRect({ x: c.x, y: c.y, w: c.w, h: c.h }, this.getActiveLayout().columns));
    this.announce(t("home.edit.moved", { name: moduleName(def), x: c.x + 1, y: c.y + 1, w: c.w, h: c.h }));
  }

  private commitModuleRect(id: string, rect: { x: number; y: number; w: number; h: number }): void {
    const layout = this.getActiveLayout();
    const updated = layout.modules.map((m) => (m.id === id ? { ...m, ...rect } : m));
    // nothing else ever moves; a taken place is simply refused
    const moved = updated.find((m) => m.id === id);
    if (!moved || !placementFree(updated, id, moved)) { this.renderGrid(); return; }
    layout.modules = updated;
    this.saveLayout(layout, true);
  }

  /** A place seen in a narrower window, back in the layout's own columns. */
  private toLayoutRect(r: GridRect, columns: number): GridRect {
    if (this.activeCols >= columns) return r;
    const k = columns / this.activeCols, x = Math.round(r.x * k), w = Math.max(1, Math.min(columns - x, Math.round((r.x + r.w) * k) - x));
    return { ...r, x, w };
  }

  private tidyLayout(): void {
    const layout = this.getActiveLayout();
    layout.modules = compactLayout(layout.modules, layout.columns);
    this.saveLayout(layout, true);
  }

  private updateModuleConfig(id: string, patch: Record<string, unknown>): void {
    const layout = this.getActiveLayout();
    layout.modules = layout.modules.map((m) => (m.id === id ? { ...m, config: { ...m.config, ...patch } } : m));
    this.saveLayout(layout, true);
  }

  private duplicateModule(inst: ModuleInstance): void {
    const layout = this.getActiveLayout();
    const pos = findNextOpenSlot(layout.modules, inst.w, inst.h, layout.columns);
    layout.modules.push({ ...structuredClone(inst), id: `${inst.type}-${Date.now().toString(36)}`, x: pos.x, y: pos.y, locked: false });
    this.saveLayout(layout, true);
  }

  private toggleModuleFlag(id: string, flag: "locked" | "hidden"): void {
    const layout = this.getActiveLayout();
    layout.modules = layout.modules.map((m) => (m.id === id ? { ...m, [flag]: !m[flag] } : m));
    this.pendingFocus = id;
    this.saveLayout(layout, true);
  }

  private removeModule(id: string): void {
    const layout = this.getActiveLayout();
    layout.modules = layout.modules.filter((m) => m.id !== id);
    this.saveLayout(layout, true);
    this.announce(t("home.edit.removed"));
  }

  moduleTypes(): string[] { return [...this.registry.types()]; }

  addModule(type: string, config: Draft = {}, size?: Size): void {
    const def = this.registry.get(type);
    if (!def) return;
    const layout = this.getActiveLayout(), { w, h: hh } = size ?? def.defaultSize;
    const pos = findNextOpenSlot(layout.modules, w, hh, layout.columns);
    const inst = this.registry.createInstance(type, pos, config);
    if (!inst) return;
    layout.modules.push({ ...inst, w, h: hh });
    this.saveLayout(layout, true);
    this.announce(t("home.library.added", { name: moduleName(def) }));
  }

  openModulePicker(): void {
    openModuleLibrary({ registry: this.registry, deps: this.deps, installed: () => this.installedCounts(), onAdd: (type, config, size) => {
      if (!this.isEditing) this.setEditMode(true);
      this.addModule(type, config, size);
    } });
  }

  private openModuleSettings(inst: ModuleInstance, def: ModuleDefinition): void {
    const draft: Draft = { ...structuredClone(def.defaultConfig), ...structuredClone(inst.config) }, size: Size = { w: inst.w, h: inst.h };
    const view = livePreview(def, draft, size, this.deps);
    openHomeDialog({
      title: t("home.settings.title", { name: instanceName(def, inst.config) }), wide: true, className: "oh-configure", onClose: view.dispose,
      build: (body) => replace(body, configForm(def, draft, size, this.deps, view.refresh), view.el),
      footer: (close) => [
        h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: close }, t("cancel")),
        h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => { this.applyModule(inst.id, draft, size, def); close(); } }, t("home.settings.save")),
      ],
    });
  }

  private applyModule(id: string, config: Draft, size: Size, def: ModuleDefinition): void {
    const layout = this.getActiveLayout();
    let moved = false;
    layout.modules = layout.modules.map((m) => {
      if (m.id !== id) return m;
      const c = clampModuleBounds({ ...m, x: Math.min(m.x, Math.max(0, layout.columns - size.w)), ...size }, def, layout.columns);
      moved = c.w !== m.w || c.h !== m.h;
      return { ...m, x: c.x, w: c.w, h: c.h, config };
    });
    if (moved) {
      layout.modules = settleModule(layout.modules, id);
    }
    this.saveLayout(layout, true);
  }

  /** The current arrangement under a name of its own. */
  private saveLayoutAs(): void {
    const cur = this.getActiveLayout();
    this.askName(t("home.layout.saveAs"), cur.id.startsWith("preset-") ? "" : `${cur.name} 2`, (name) => {
      this.undoStack.clear();
      this.saveLayout({ ...cur, id: `layout-${Date.now().toString(36)}`, name, presetId: cur.presetId }, false);
      this.announce(t("home.layout.saved", { name }));
    });
  }

  private deleteLayout(): void {
    const cur = this.getActiveLayout();
    if (cur.id.startsWith("preset-")) return;
    openHomeDialog({
      title: t("home.layout.deleteTitle", { name: cur.name }), build: (body) => body.append(h("p", {}, t("home.layout.deleteBody"))),
      footer: (close) => [h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: close }, t("cancel")), h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => {
        const { [cur.id]: _gone, ...rest } = this.deps.store.get().dashboardLayouts ?? {};
        this.undoStack.clear();
        this.deps.store.update({ dashboardLayouts: rest, activeLayoutId: "preset-minimal" });
        close();
      } }, t("home.edit.remove"))],
    });
  }

  private askName(title: string, value: string, done: (name: string) => void): void {
    const input = h("input", { className: "oh-input", type: "text", maxlength: "60", value, "aria-label": t("home.layout.name"), "data-autofocus": "true" });
    const submit = (close: () => void) => { const name = input.value.trim(); if (!name) { input.focus(); return; } close(); done(name); };
    openHomeDialog({
      title, build: (body, close) => { input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(close); }); body.append(h("label", { className: "oh-field" }, h("span", {}, t("home.layout.name")), input)); },
      footer: (close) => [h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: close }, t("cancel")), h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => submit(close) }, t("home.settings.save"))],
    });
  }

  importLayoutJSON(jsonText: string): { ok: boolean; error?: string } {
    try {
      const parsed = JSON.parse(jsonText);
      const res = validateAndMigrateLayout(parsed, this.registry.types());
      if (!res.ok) return { ok: false, error: res.error };
      this.saveLayout(res.layout, true);
      return { ok: true };
    } catch {
      return { ok: false, error: "Invalid JSON" };
    }
  }

  dispose(): void {
    this.unmount();
    this.scope.dispose();
  }
}
