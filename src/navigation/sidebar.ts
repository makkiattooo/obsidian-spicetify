/**
 * Obsidian section of the library sidebar: a small, collapsible block with real navigation (active states),
 * live listening statistics and a Home customization shortcut. It is prepended INSIDE the native library container,
 * never replaces or covers the native list, and reduces to icons when Spotify collapses the library to its rail.
 * Statistics come from the shared analytics service (persisted history + live session), refreshed at most every 10 s.
 */
import { h, setText } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { fmtDuration } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SidebarSection } from "../state/config.ts";
import type { WorkspaceId } from "./chrome.ts";

export interface SidebarActions {
  openWorkspace: (id: WorkspaceId) => void;
  closeWorkspace: () => void;
  activeWorkspace: () => WorkspaceId | null;
  openShufflePreview: () => void;
  customizeHome: () => void;
}

type ItemKey = "home" | "insights" | "history" | "shuffle" | "settings";

export class ObsidianSidebar {
  private scope = new Scope("obsidian-sidebar");
  private el: HTMLElement | null = null;
  private items = new Map<ItemKey, HTMLButtonElement>();
  private valEls: { time?: HTMLElement; plays?: HTMLElement; streak?: HTMLElement } = {};
  private lastStats = 0;
  private seq = 0;
  readonly stats = { renders: 0, statRefreshes: 0 };
  private deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore; actions: SidebarActions };

  constructor(deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore; actions: SidebarActions }) {
    this.deps = deps;
  }

  init(): void {
    this.mount();
    // The library container mounts late and Spotify may re-create it: bounded retry, then route events re-check.
    let tries = 0;
    const stop = this.scope.interval(() => { this.mount(); if (this.el?.isConnected || ++tries > 40) stop(); }, 500);
    this.scope.add(this.deps.platform.events.on("route", () => { this.mount(); this.paintActive(); }));
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => { if (keys.includes("sidebarSection") || keys.includes("language")) this.rebuild(); }));
    this.scope.add(this.deps.history.events.on("changed", () => void this.refreshStats()));
    this.scope.add(this.deps.history.events.on("live", () => { if (Date.now() - this.lastStats > 10_000) void this.refreshStats(); }));
  }

  private cfg(): SidebarSection { return this.deps.store.get().sidebarSection; }

  /** Called by the app whenever a workspace opens/closes so the active state follows. */
  notifyWorkspace(): void { this.paintActive(); }

  private isHome(): boolean {
    const p = this.deps.platform.route();
    return p === "" || p === "/" || /^\/intl-[^/]+\/?$/.test(p);
  }

  private paintActive(): void {
    const ws = this.deps.actions.activeWorkspace();
    const active: ItemKey | null = ws === "insights" ? "insights" : ws === "history" ? "history" : ws === "settings" ? "settings" : this.isHome() ? "home" : null;
    for (const [k, b] of this.items) {
      const on = k === active;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
  }

  private mount(): void {
    if (typeof document === "undefined") return;
    const c = this.cfg();
    if (!c.enabled) { this.el?.remove(); this.el = null; return; }
    if (this.el?.isConnected) return;
    const lib = q("leftSidebar");
    const container = this.deps.store.get().libraryOwn ? lib : lib?.querySelector(".main-yourLibraryX-libraryContainer") ?? lib;
    if (!container) return;
    this.el?.remove();
    this.el = this.build();
    container.prepend(this.el);
    this.paintActive();
    void this.refreshStats();
  }

  private rebuild(): void {
    this.el?.remove();
    this.el = null;
    this.mount();
  }

  private build(): HTMLElement {
    this.stats.renders++;
    const c = this.cfg();
    this.items.clear();
    this.valEls = {};
    const item = (key: ItemKey, ic: IconName, label: string, fn: () => void) => {
      const b = h("button", { type: "button", class: "ob-sb-item", title: label, "aria-label": label, onClick: fn }, icon(ic, { size: 20 }), h("span", { class: "ob-sb-label" }, label));
      this.items.set(key, b);
      return b;
    };
    const A = this.deps.actions;
    const nav = h("nav", { class: "ob-sb-nav", "aria-label": t("app_name") },
      c.home ? item("home", "homePage", t("sb.home"), () => { A.closeWorkspace(); this.deps.platform.navigate("/"); }) : null,
      c.insights ? item("insights", "insights", t("sb.insights"), () => (A.activeWorkspace() === "insights" ? A.closeWorkspace() : A.openWorkspace("insights"))) : null,
      c.history ? item("history", "history", t("sb.history"), () => (A.activeWorkspace() === "history" ? A.closeWorkspace() : A.openWorkspace("history"))) : null,
      c.shuffle ? item("shuffle", "smartShuffle", t("sb.shuffle"), () => A.openShufflePreview()) : null,
      c.settings ? item("settings", "settings", t("sb.settings"), () => (A.activeWorkspace() === "settings" ? A.closeWorkspace() : A.openWorkspace("settings"))) : null,
    );

    const stat = (cls: "time" | "plays" | "streak", label: string) => {
      const v = h("strong", { class: "ob-sb-val" }, "—");
      this.valEls[cls] = v;
      return h("div", { class: "ob-sb-stat" }, h("span", { class: "ob-sb-stat-label" }, label), v);
    };
    const statsBody = h("div", { class: "ob-sb-stat-grid" }, stat("time", t("sb.time")), stat("plays", t("sb.plays")), c.streak ? stat("streak", t("sb.streak")) : null);
    const statsToggle = h("button", { type: "button", class: "ob-sb-stats-head", "aria-expanded": String(!c.statsCollapsed), title: t("sb.today"), onClick: () => this.deps.store.update({ sidebarSection: { ...this.cfg(), statsCollapsed: !this.cfg().statsCollapsed } }) },
      h("span", { class: "ob-sb-label" }, t("sb.today")), icon("chevronRight", { size: 16 }));
    const stats = c.stats ? h("div", { class: `ob-sb-stats${c.statsCollapsed ? " is-collapsed" : ""}` }, statsToggle, statsBody) : null;

    const customize = c.customize ? h("button", { type: "button", class: "ob-sb-item is-sub", title: t("sb.customize"), "aria-label": t("sb.customize"), onClick: () => A.customizeHome() }, icon("edit", { size: 20 }), h("span", { class: "ob-sb-label" }, t("sb.customize"))) : null;

    const head = h("button", { type: "button", class: "ob-sb-head", "aria-expanded": String(!c.collapsed), title: c.collapsed ? t("sb.expand") : t("sb.collapse"), onClick: () => this.deps.store.update({ sidebarSection: { ...this.cfg(), collapsed: !this.cfg().collapsed } }) },
      icon("homePage", { size: 20 }), h("span", { class: "ob-sb-title ob-sb-label" }, t("app_name")), icon("chevronRight", { size: 16 }));
    return h("section", { class: `ob-sb${c.collapsed ? " is-collapsed" : ""}`, "aria-label": t("app_name") }, head, h("div", { class: "ob-sb-body" }, nav, stats, customize));
  }

  /** Reads today's numbers from the shared analytics snapshot. "—" means unavailable, never an invented zero. */
  async refreshStats(): Promise<void> {
    const c = this.cfg();
    if (!this.el || !c.stats || c.collapsed) return;
    this.lastStats = Date.now();
    const my = ++this.seq;
    const { time, plays, streak } = this.valEls;
    if (!this.deps.store.get().historyEnabled) {
      if (time) setText(time, "—"); if (plays) setText(plays, "—"); if (streak) setText(streak, "—");
      this.el.setAttribute("data-history", "off");
      return;
    }
    this.el.removeAttribute("data-history");
    try {
      const a = await this.deps.history.getAnalytics("today", { includeComparison: false });
      if (my !== this.seq || !this.el) return;
      this.stats.statRefreshes++;
      if (time) setText(time, fmtDuration(a.overview.totalListenedMs));
      if (plays) setText(plays, new Intl.NumberFormat(locale()).format(a.overview.qualifiedPlays));
      if (streak && c.streak) {
        const hs = await this.deps.history.getHeaderStats();
        if (my === this.seq) setText(streak, hs.hasHistory ? tp("home.unit.days", hs.currentStreak) : "—");
      }
    } catch { /* keep the previous values */ }
  }

  dispose(): void {
    this.scope.dispose();
    this.el?.remove();
    this.el = null;
  }
}
