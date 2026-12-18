/**
 * Obsidian Home — Interactive Modular Dashboard & Home Mode Controller.
 *
 * Modes:
 * - "obsidian": Full Obsidian Home dashboard overlay on the Home route.
 * - "native": Native Spotify Home (Obsidian dashboard unmounted).
 * - "hybrid": Obsidian dashboard rendered above native Spotify Home recommendations.
 */
import { h, replace } from "../core/dom.ts";
import { Scope, type Disposer } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import { downloadText } from "../history/utils.ts";
import {
  clampModuleBounds,
  compactLayout,
  findNextOpenSlot,
  projectLayoutForColumns,
  resolveCollisions,
  responsiveColumns,
  UndoRedoStack,
  validateAndMigrateLayout,
} from "./grid.ts";
import { BUILTIN_DASHBOARD_PRESETS, createPresetLayout } from "./presets.ts";
import { createDefaultRegistry } from "./modules/index.ts";
import type {
  DashboardLayout,
  DashboardPresetId,
  DashboardRuntimeDeps,
  HomeMode,
  ModuleCategory,
  ModuleDefinition,
  ModuleInstance,
} from "./types.ts";

const ROW_HEIGHT = 76;
const GRID_GAP = 12;

export class ObsidianHome {
  readonly registry = createDefaultRegistry();
  private scope = new Scope("obsidian-home");
  private mountScope: Scope | null = null;
  private rootEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private isEditing = false;
  private activeCols = 12;
  private undoStack = new UndoRedoStack<DashboardLayout>(40);
  private moduleDisposers: Disposer[] = [];
  private deps: DashboardRuntimeDeps;

  constructor(deps: DashboardRuntimeDeps) {
    this.deps = deps;
  }

  init(): void {
    this.scope.add(this.deps.platform.events.on("route", () => this.syncRoute()));
    this.scope.add(
      this.deps.store.events.on("change", ({ keys }) => {
        if (
          keys.some((k) =>
            ["homeMode", "activeLayoutId", "dashboardLayouts", "dashboardHeader", "dashboardDensity", "dashboardBorders", "gridGap", "language"].includes(k),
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
    if (layouts[activeId]) return structuredClone(layouts[activeId]);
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

  setEditMode(on: boolean): void {
    this.isEditing = on;
    if (this.rootEl) this.render();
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
    if (!this.isHomeRoute() || mode === "native") {
      this.unmount();
      return;
    }
    const host = q("mainView");
    if (!host) {
      this.unmount();
      return;
    }
    const target = mode === "hybrid" ? (host.querySelector<HTMLElement>(".main-view-container__scroll-node-child") ?? host) : host;
    if (!this.rootEl || this.rootEl.parentElement !== target) {
      this.mount(target, mode);
    } else {
      this.rootEl.classList.toggle("is-hybrid", mode === "hybrid");
      this.render();
    }
  }

  private mount(host: HTMLElement, mode: HomeMode): void {
    this.unmount();
    this.mountScope = new Scope("obsidian-home-mount");
    const root = h("section", {
      className: `ob-home${mode === "hybrid" ? " is-hybrid" : ""}`,
      "data-ob-home": "true",
      role: "region",
      "aria-label": "Obsidian Home Dashboard",
    });
    if (mode === "hybrid") {
      host.prepend(root);
    } else {
      host.append(root);
    }
    this.rootEl = root;

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width ?? host.clientWidth;
        const nextCols = responsiveColumns(w);
        if (nextCols !== this.activeCols) {
          this.activeCols = nextCols;
          this.renderGrid();
        }
      });
      ro.observe(root);
      this.mountScope.add(() => ro.disconnect());
    }
    this.activeCols = responsiveColumns(host.clientWidth || 1200);
    this.render();
  }

  private unmount(): void {
    for (const d of this.moduleDisposers.splice(0)) {
      try { d(); } catch { /* ignore */ }
    }
    this.mountScope?.dispose();
    this.mountScope = null;
    this.rootEl?.remove();
    this.rootEl = null;
    this.gridEl = null;
    this.isEditing = false;
  }

  private greeting(): string {
    const hr = new Date().getHours();
    if (hr < 12) return t("home.greeting.morning");
    if (hr < 18) return t("home.greeting.afternoon");
    return t("home.greeting.evening");
  }

  private render(): void {
    if (!this.rootEl) return;
    const cfg = this.deps.store.get();
    const hdr = cfg.dashboardHeader;
    const layout = this.getActiveLayout();

    const leftHdr: (HTMLElement | null)[] = [];
    if (hdr.showGreeting) leftHdr.push(h("span", { className: "ob-home-greet" }, this.greeting()));
    if (hdr.showTitle) leftHdr.push(h("h1", { className: "ob-home-title" }, hdr.titleText || "Obsidian Home"));
    if (hdr.showClock || hdr.showDate) {
      const now = new Date();
      const parts: string[] = [];
      if (hdr.showClock) parts.push(now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
      if (hdr.showDate) parts.push(now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }));
      leftHdr.push(h("span", { className: "ob-home-datetime" }, parts.join(" · ")));
    }

    const modeSelect = h(
      "select",
      {
        className: "ob-home-select",
        "aria-label": t("home.mode"),
        onChange: (e: Event) => this.setHomeMode((e.target as HTMLSelectElement).value as HomeMode),
      },
      h("option", { value: "obsidian", selected: cfg.homeMode === "obsidian" }, t("home.mode.obsidian")),
      h("option", { value: "hybrid", selected: cfg.homeMode === "hybrid" }, t("home.mode.hybrid")),
      h("option", { value: "native", selected: cfg.homeMode === "native" }, t("home.mode.native")),
    );

    const layoutSelect = hdr.showLayoutSelector
      ? h(
          "select",
          {
            className: "ob-home-select",
            "aria-label": t("home.layout"),
            onChange: (e: Event) => {
              const v = (e.target as HTMLSelectElement).value;
              if (v.startsWith("preset:")) this.applyPreset(v.slice(7) as DashboardPresetId);
              else this.deps.store.update({ activeLayoutId: v });
            },
          },
          ...BUILTIN_DASHBOARD_PRESETS.map((p) =>
            h("option", { value: `preset:${p}`, selected: layout.id === `preset-${p}` }, p.charAt(0).toUpperCase() + p.slice(1)),
          ),
          ...Object.values(cfg.dashboardLayouts ?? {})
            .filter((l) => !l.id.startsWith("preset-"))
            .map((l) => h("option", { value: l.id, selected: layout.id === l.id }, l.name)),
        )
      : null;

    const actions = h(
      "div",
      { className: "ob-home-actions" },
      modeSelect,
      layoutSelect,
      h(
        "button",
        { className: "ob-home-btn", type: "button", onClick: () => this.deps.openInsights() },
        icon("insights", { size: 16 }),
        h("span", {}, t("insights.title")),
      ),
      hdr.showAddButton
        ? h(
            "button",
            { className: "ob-home-btn", type: "button", onClick: () => this.openModulePicker() },
            icon("add", { size: 16 }),
            h("span", {}, t("home.addModule")),
          )
        : null,
      hdr.showEditButton
        ? h(
            "button",
            {
              className: `ob-home-btn${this.isEditing ? " is-active" : ""}`,
              type: "button",
              onClick: () => this.toggleEditMode(),
            },
            icon(this.isEditing ? "check" : "edit", { size: 16 }),
            h("span", {}, this.isEditing ? t("home.doneEditing") : t("home.editLayout")),
          )
        : null,
      this.isEditing
        ? h(
            "button",
            {
              className: "ob-home-btn",
              type: "button",
              disabled: !this.undoStack.canUndo,
              onClick: () => {
                const prev = this.undoStack.undo(this.getActiveLayout());
                if (prev) this.saveLayout(prev, false);
              },
            },
            icon("undo", { size: 16 }),
          )
        : null,
      this.isEditing
        ? h(
            "button",
            {
              className: "ob-home-btn",
              type: "button",
              onClick: () => downloadText(`obsidian-layout-${layout.id}.json`, JSON.stringify(layout, null, 2), "application/json"),
            },
            icon("export", { size: 16 }),
          )
        : null,
      this.isEditing && hdr.showResetButton
        ? h(
            "button",
            { className: "ob-home-btn", type: "button", onClick: () => this.resetActiveLayout() },
            icon("reset", { size: 16 }),
          )
        : null,
    );

    const headerEl = h("header", { className: "ob-home-header" }, h("div", { className: "ob-home-header-left" }, ...leftHdr), actions);
    const hintDismissed = (() => {
      try { return globalThis.localStorage?.getItem("obsidian:home:hint-dismissed") === "1"; } catch { return true; }
    })();
    const hintEl = !hintDismissed
      ? h(
          "div",
          { className: "ob-home-hint" },
          h("span", {}, "Obsidian Home is modular — click Edit Layout to drag, resize, or configure modules, or click Add Module to customize your dashboard."),
          h(
            "button",
            {
              className: "ob-card-tool",
              type: "button",
              "aria-label": "Dismiss hint",
              onClick: () => {
                try { globalThis.localStorage?.setItem("obsidian:home:hint-dismissed", "1"); } catch { /* ignore */ }
                hintEl?.remove();
              },
            },
            icon("close", { size: 16 }),
          ),
        )
      : null;

    const gridEl = h("div", {
      className: `ob-home-grid${this.isEditing ? " is-editing" : ""}`,
      "data-density": cfg.dashboardDensity ?? "comfortable",
      "data-borders": cfg.dashboardBorders ?? "subtle",
    });
    this.gridEl = gridEl;
    replace(this.rootEl, headerEl, hintEl, gridEl);
    this.renderGrid();
  }

  private renderGrid(): void {
    if (!this.gridEl) return;
    for (const d of this.moduleDisposers.splice(0)) {
      try { d(); } catch { /* ignore */ }
    }

    const layout = this.getActiveLayout();
    const cols = this.activeCols;
    const projected = projectLayoutForColumns(layout.modules, cols, layout.columns);
    this.gridEl.style.setProperty("--ob-grid-cols", String(cols));
    this.gridEl.style.setProperty("--ob-row-h", `${ROW_HEIGHT}px`);
    this.gridEl.style.setProperty("--ob-grid-gap", `${GRID_GAP}px`);

    const cards: HTMLElement[] = [];
    for (const inst of projected) {
      if (inst.hidden && !this.isEditing) continue;
      const def = this.registry.get(inst.type);
      if (!def) continue;

      const body = h("div", { className: "ob-card-body" });
      const card = h(
        "article",
        {
          className: `ob-card${inst.hidden ? " is-hidden" : ""}${inst.locked ? " is-locked" : ""}`,
          "data-mod-id": inst.id,
          "data-mod-type": inst.type,
          tabIndex: this.isEditing ? 0 : -1,
          style: `grid-column: ${inst.x + 1} / span ${inst.w}; grid-row: ${inst.y + 1} / span ${inst.h};`,
        },
        h(
          "div",
          { className: "ob-card-head" },
          h("span", { className: "ob-card-title" }, icon(def.icon, { size: 16 }), h("span", {}, def.name)),
          this.isEditing ? this.buildEditControls(inst, def) : null,
        ),
        body,
      );

      if (this.isEditing && !inst.locked && !layout.locked) {
        this.attachDragAndResize(card, inst, def);
        card.addEventListener("keydown", (e) => this.handleCardKeydown(e, inst, def));
      }

      try {
        const disp = def.render({
          container: body,
          instance: inst,
          deps: this.deps,
          isEditing: this.isEditing,
          onConfigChange: (patch) => this.updateModuleConfig(inst.id, patch),
        });
        if (typeof disp === "function") this.moduleDisposers.push(disp);
      } catch (err) {
        replace(body, h("div", { className: "ob-mod-empty" }, `Module error: ${err instanceof Error ? err.message : "unknown"}`));
      }

      cards.push(card);
    }

    if (!cards.length) {
      cards.push(
        h(
          "div",
          { className: "ob-home-empty" },
          h("p", {}, "Your dashboard has no visible modules."),
          h("button", { className: "ob-home-btn", type: "button", onClick: () => this.openModulePicker() }, icon("add", { size: 16 }), "Add Module"),
        ),
      );
    }

    replace(this.gridEl, ...cards);
  }

  private buildEditControls(inst: ModuleInstance, def: ModuleDefinition): HTMLElement {
    return h(
      "div",
      { className: "ob-card-tools" },
      def.configSchema.length
        ? h("button", { className: "ob-card-tool", type: "button", title: "Configure", onClick: (e: Event) => { e.stopPropagation(); this.openModuleSettings(inst, def); } }, icon("settings", { size: 16 }))
        : null,
      h("button", { className: "ob-card-tool", type: "button", title: "Duplicate", onClick: (e: Event) => { e.stopPropagation(); this.duplicateModule(inst); } }, icon("copy", { size: 16 })),
      h("button", { className: "ob-card-tool", type: "button", title: inst.locked ? "Unlock" : "Lock", onClick: (e: Event) => { e.stopPropagation(); this.toggleModuleFlag(inst.id, "locked"); } }, icon("privacy", { size: 16 })),
      h("button", { className: "ob-card-tool is-danger", type: "button", title: "Remove", onClick: (e: Event) => { e.stopPropagation(); this.removeModule(inst.id); } }, icon("delete", { size: 16 })),
    );
  }

  private attachDragAndResize(card: HTMLElement, inst: ModuleInstance, def: ModuleDefinition): void {
    const head = card.querySelector(".ob-card-head") as HTMLElement | null;
    const resizeHandle = h("div", { className: "ob-card-resize", title: "Drag to resize" });
    card.append(resizeHandle);

    const colWidth = () => {
      const gw = this.gridEl?.clientWidth || 1000;
      return (gw - GRID_GAP * (this.activeCols - 1)) / this.activeCols;
    };

    if (head) {
      head.addEventListener("pointerdown", (e: PointerEvent) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = inst.x;
        const origY = inst.y;
        const cw = colWidth() + GRID_GAP;
        const rh = ROW_HEIGHT + GRID_GAP;
        let curX = origX;
        let curY = origY;
        card.classList.add("is-dragging");

        const onMove = (ev: PointerEvent) => {
          const dx = Math.round((ev.clientX - startX) / cw);
          const dy = Math.round((ev.clientY - startY) / rh);
          curX = Math.max(0, Math.min(this.activeCols - inst.w, origX + dx));
          curY = Math.max(0, origY + dy);
          card.style.gridColumn = `${curX + 1} / span ${inst.w}`;
          card.style.gridRow = `${curY + 1} / span ${inst.h}`;
        };

        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          card.classList.remove("is-dragging");
          if (curX !== origX || curY !== origY) {
            this.commitModuleRect(inst.id, { x: curX, y: curY, w: inst.w, h: inst.h });
          }
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }

    resizeHandle.addEventListener("pointerdown", (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origW = inst.w;
      const origH = inst.h;
      const cw = colWidth() + GRID_GAP;
      const rh = ROW_HEIGHT + GRID_GAP;
      let curW = origW;
      let curH = origH;
      card.classList.add("is-resizing");

      const onMove = (ev: PointerEvent) => {
        const dw = Math.round((ev.clientX - startX) / cw);
        const dh = Math.round((ev.clientY - startY) / rh);
        const clamped = clampModuleBounds({ ...inst, w: origW + dw, h: origH + dh }, def, this.activeCols);
        curW = clamped.w;
        curH = clamped.h;
        card.style.gridColumn = `${inst.x + 1} / span ${curW}`;
        card.style.gridRow = `${inst.y + 1} / span ${curH}`;
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        card.classList.remove("is-resizing");
        if (curW !== origW || curH !== origH) {
          this.commitModuleRect(inst.id, { x: inst.x, y: inst.y, w: curW, h: curH });
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  private handleCardKeydown(e: KeyboardEvent, inst: ModuleInstance, def: ModuleDefinition): void {
    if (!this.isEditing || inst.locked) return;
    const step = e.shiftKey ? "resize" : "move";
    let { x, y, w, h: height } = inst;
    if (e.key === "ArrowRight") step === "resize" ? w++ : x++;
    else if (e.key === "ArrowLeft") step === "resize" ? w-- : x--;
    else if (e.key === "ArrowDown") step === "resize" ? height++ : y++;
    else if (e.key === "ArrowUp") step === "resize" ? height-- : y--;
    else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      this.removeModule(inst.id);
      return;
    } else return;

    e.preventDefault();
    const clamped = clampModuleBounds({ ...inst, x, y, w, h: height }, def, this.activeCols);
    this.commitModuleRect(inst.id, { x: clamped.x, y: clamped.y, w: clamped.w, h: clamped.h });
  }

  private commitModuleRect(id: string, rect: { x: number; y: number; w: number; h: number }): void {
    const layout = this.getActiveLayout();
    const updated = layout.modules.map((m) => (m.id === id ? { ...m, ...rect } : m));
    const resolved = resolveCollisions(updated, id, layout.columns);
    layout.modules = layout.autoCompact ? compactLayout(resolved, layout.columns) : resolved;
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
    const copy: ModuleInstance = {
      ...structuredClone(inst),
      id: `${inst.type}-${Date.now().toString(36)}`,
      x: pos.x,
      y: pos.y,
    };
    layout.modules.push(copy);
    this.saveLayout(layout, true);
  }

  private toggleModuleFlag(id: string, flag: "locked" | "hidden"): void {
    const layout = this.getActiveLayout();
    layout.modules = layout.modules.map((m) => (m.id === id ? { ...m, [flag]: !m[flag] } : m));
    this.saveLayout(layout, true);
  }

  private removeModule(id: string): void {
    const layout = this.getActiveLayout();
    layout.modules = layout.modules.filter((m) => m.id !== id);
    if (layout.autoCompact) layout.modules = compactLayout(layout.modules, layout.columns);
    this.saveLayout(layout, true);
  }

  addModule(type: string): void {
    const def = this.registry.get(type);
    if (!def) return;
    const layout = this.getActiveLayout();
    const pos = findNextOpenSlot(layout.modules, def.defaultSize.w, def.defaultSize.h, layout.columns);
    const inst = this.registry.createInstance(type, pos);
    if (!inst) return;
    layout.modules.push(inst);
    this.saveLayout(layout, true);
  }

  openModulePicker(): void {
    let activeCat: ModuleCategory | "all" = "all";
    let query = "";
    const overlay = h("div", { className: "ob-modal-backdrop", onClick: (e: Event) => { if (e.target === overlay) overlay.remove(); } });
    const listEl = h("div", { className: "ob-picker-grid" });

    const renderList = () => {
      const items = this.registry.search(query).filter((d) => activeCat === "all" || d.category === activeCat);
      replace(listEl, 
        ...items.map((d) =>
          h(
            "button",
            {
              className: "ob-picker-item",
              type: "button",
              onClick: () => {
                this.addModule(d.type);
                overlay.remove();
              },
            },
            h("div", { className: "ob-picker-head" }, icon(d.icon, { size: 16 }), h("span", { className: "ob-picker-name" }, d.name), h("span", { className: "ob-mod-badge" }, d.category)),
            h("div", { className: "ob-picker-desc" }, d.description),
          ),
        ),
      );
    };

    const cats: (ModuleCategory | "all")[] = ["all", "playback", "library", "discovery", "analytics", "utility"];
    const catBar = h(
      "div",
      { className: "ob-mod-chips" },
      ...cats.map((c) =>
        h(
          "button",
          {
            className: `ob-mod-chip${c === activeCat ? " is-active" : ""}`,
            type: "button",
            onClick: (e: Event) => {
              activeCat = c;
              catBar.querySelectorAll(".ob-mod-chip").forEach((b) => b.classList.remove("is-active"));
              (e.currentTarget as HTMLElement).classList.add("is-active");
              renderList();
            },
          },
          c.charAt(0).toUpperCase() + c.slice(1),
        ),
      ),
    );

    const searchInput = h("input", {
      className: "ob-input",
      type: "search",
      placeholder: t("home.searchModules"),
      onInput: (e: Event) => {
        query = (e.target as HTMLInputElement).value;
        renderList();
      },
    });

    const modal = h(
      "div",
      { className: "ob-modal ob-picker-modal" },
      h("div", { className: "ob-modal-head" }, h("h2", {}, t("home.addModule")), h("button", { className: "ob-card-tool", type: "button", onClick: () => overlay.remove() }, icon("close", { size: 16 }))),
      searchInput,
      catBar,
      listEl,
    );
    overlay.append(modal);
    document.body.append(overlay);
    renderList();
    searchInput.focus();
  }

  private openModuleSettings(inst: ModuleInstance, def: ModuleDefinition): void {
    const draft: Record<string, unknown> = { ...def.defaultConfig, ...inst.config };
    const overlay = h("div", { className: "ob-modal-backdrop", onClick: (e: Event) => { if (e.target === overlay) overlay.remove(); } });

    const fields = def.configSchema.map((f) => {
      if (f.type === "boolean") {
        const cb = h("input", { type: "checkbox", checked: !!draft[f.key], onChange: () => { draft[f.key] = cb.checked; } });
        return h("label", { className: "ob-field-row" }, h("span", {}, f.label), cb);
      }
      if (f.type === "select" && f.options) {
        const sel = h(
          "select",
          { className: "ob-home-select", onChange: () => { draft[f.key] = sel.value; } },
          ...f.options.map((o) => h("option", { value: o.value, selected: String(draft[f.key] ?? "") === o.value }, o.label)),
        );
        return h("label", { className: "ob-field-row" }, h("span", {}, f.label), sel);
      }
      if (f.type === "number") {
        const inp = h("input", {
          className: "ob-input",
          type: "number",
          min: f.min !== undefined ? String(f.min) : undefined,
          max: f.max !== undefined ? String(f.max) : undefined,
          value: String(draft[f.key] ?? ""),
          onInput: () => { draft[f.key] = Number(inp.value); },
        });
        return h("label", { className: "ob-field-row" }, h("span", {}, f.label), inp);
      }
      const inp = h("input", {
        className: "ob-input",
        type: "text",
        placeholder: f.placeholder ?? "",
        value: String(draft[f.key] ?? ""),
        onInput: () => { draft[f.key] = inp.value; },
      });
      return h("label", { className: "ob-field-col" }, h("span", {}, f.label), inp);
    });

    const modal = h(
      "div",
      { className: "ob-modal" },
      h("div", { className: "ob-modal-head" }, h("h2", {}, `${def.name} Settings`), h("button", { className: "ob-card-tool", type: "button", onClick: () => overlay.remove() }, icon("close", { size: 16 }))),
      h("div", { className: "ob-modal-body" }, ...fields),
      h(
        "div",
        { className: "ob-modal-foot" },
        h("button", { className: "ob-home-btn", type: "button", onClick: () => overlay.remove() }, "Cancel"),
        h(
          "button",
          {
            className: "ob-home-btn is-active",
            type: "button",
            onClick: () => {
              this.updateModuleConfig(inst.id, draft);
              overlay.remove();
            },
          },
          "Save",
        ),
      ),
    );
    overlay.append(modal);
    document.body.append(overlay);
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
