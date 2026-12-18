/**
 * Window Chrome, Global Navigation & Authoritative Workspace Lifecycle Controller.
 * Guarantees:
 *  - Every custom workspace closes IMMEDIATELY when clicking Home (even if already
 *    on '/'), Back, Forward, Search, Library items, or on Spotify route changes.
 *  - Topbar controls are explicitly excluded from -webkit-app-region: drag and
 *    clear native Windows window controls.
 */
import { h } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { LayoutEngine } from "../layout/engine.ts";

export type WorkspaceId = "settings" | "history" | "insights";

export interface ChromeActions {
  openWorkspace: (id: WorkspaceId, opts?: { category?: string }) => void;
  closeWorkspace: () => void;
  activeWorkspace: () => WorkspaceId | null;
  openPalette: () => void;
  openCinematic: () => void;
  openShufflePreview: () => void;
}

export class ChromeController {
  private scope = new Scope("chrome");
  private platform: SpotifyPlatform;
  private layout: LayoutEngine;
  private actions: ChromeActions;
  private barEl: HTMLElement | null = null;
  private libBarEl: HTMLElement | null = null;

  constructor(platform: SpotifyPlatform, layout: LayoutEngine, actions: ChromeActions) {
    this.platform = platform;
    this.layout = layout;
    this.actions = actions;
  }

  init(): void {
    this.mountControls();

    // 1. Close workspace on any Spotify History route change
    this.scope.add(this.platform.events.on("route", () => {
      if (this.actions.activeWorkspace()) this.actions.closeWorkspace();
    }));

    // 2. Close workspace on browser popstate (native Back/Forward)
    if (typeof window !== "undefined") {
      this.scope.on(window, "popstate", () => {
        if (this.actions.activeWorkspace()) this.actions.closeWorkspace();
      });
    }

    // 3. Close workspace immediately when user focuses or types in Search bar
    const dismissOnSearch = (e: Event) => {
      if (!this.actions.activeWorkspace()) return;
      const target = e.target as HTMLElement | null;
      if (target?.matches?.('[data-testid="search-input"], form[role="search"] input, .Root__globalNav input')) {
        this.actions.closeWorkspace();
      }
    };
    this.scope.on(document, "input", dismissOnSearch, true);
    this.scope.on(document, "focusin", dismissOnSearch, true);

    // 4. Close workspace immediately on pointerdown/click on ANY native nav or library target
    //    (fires even when already on '/' Home or clicking the currently open playlist)
    const dismissOnNav = (e: Event) => {
      if (!this.actions.activeWorkspace()) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(".ob-workspace") || target.closest(".ob-chrome-actions") || target.closest(".ob-backdrop") || target.closest(".ob-menu") || target.closest(".ob-lib-shortcuts")) return;
      const inNav = !!target.closest(".Root__globalNav") && !!target.closest("button, a, [role='button'], input");
      const inLib = !!target.closest(".Root__nav-bar") && !!target.closest("a, button, [role='listitem'], [role='button'], .main-yourLibraryX-listItem");
      if (inNav || inLib) {
        this.actions.closeWorkspace();
      }
    };
    this.scope.on(document, "pointerdown", dismissOnNav, true);
    this.scope.on(document, "click", dismissOnNav, true);

    // Fullscreen class sync for Windows titlebar clearance
    const syncFs = () => document.documentElement.classList.toggle("ob-fullscreen", !!document.fullscreenElement);
    this.scope.on(document, "fullscreenchange", syncFs);
    syncFs();

    // Bounded startup mount check
    if (!this.barEl || !this.libBarEl) {
      let tries = 0;
      const stop = this.scope.interval(() => {
        this.mountControls();
        tries++;
        if ((this.barEl && this.libBarEl) || tries >= 25) stop();
      }, 350);
    }
  }

  mountControls(): void {
    if (typeof document === "undefined") return;
    if (!this.barEl || !this.barEl.isConnected) {
      const target = q("topbarRight");
      if (target) {
        this.barEl?.remove();
        const mk = (ic: Parameters<typeof icon>[0], label: string, fn: () => void, cls = "") =>
          h("button", { type: "button", class: `ob-chrome-btn ${cls}`.trim(), title: label, "aria-label": label, onClick: fn }, icon(ic, { size: 20 }));

        this.barEl = h(
          "div",
          { class: "ob-chrome-actions", role: "toolbar", "aria-label": t("app_name") },
          mk("leftClose", t("layout_left_collapse"), () => this.layout.cycleLeft()),
          mk("rightClose", t("layout_right_collapse"), () => this.layout.toggleRight()),
          mk("palette", t("nav_palette"), () => this.actions.openPalette()),
          mk("cinematic", t("nav_cinematic"), () => this.actions.openCinematic()),
          mk("settings", t("nav_settings"), () => (this.actions.activeWorkspace() === "settings" ? this.actions.closeWorkspace() : this.actions.openWorkspace("settings")), "ob-settings-trigger"),
        );
        target.prepend(this.barEl);
      }
    }

    if (!this.libBarEl || !this.libBarEl.isConnected) {
      const lib = q("leftSidebar");
      const container = lib?.querySelector(".main-yourLibraryX-libraryContainer") ?? lib;
      if (container) {
        this.libBarEl?.remove();
        const chip = (ic: Parameters<typeof icon>[0], label: string, fn: () => void) =>
          h("button", { type: "button", class: "ob-lib-chip is-icon", title: label, "aria-label": label, onClick: fn }, icon(ic, { size: 20 }));
        this.libBarEl = h(
          "div",
          { class: "ob-lib-shortcuts", role: "navigation", "aria-label": t("app_name") },
          chip("homePage", t("home.mode.obsidian"), () => { this.actions.closeWorkspace(); this.platform.navigate("/"); }),
          chip("insights", t("insights.title"), () => this.actions.openWorkspace("insights")),
          chip("history", t("nav_history"), () => this.actions.openWorkspace("history")),
          chip("smartShuffle", t("dock_smart_shuffle"), () => this.actions.openShufflePreview()),
          chip("settings", t("nav_settings"), () => this.actions.openWorkspace("settings")),
        );
        container.prepend(this.libBarEl);
      }
    }
  }

  refreshLabels(): void {
    this.barEl?.remove();
    this.barEl = null;
    this.libBarEl?.remove();
    this.libBarEl = null;
    this.mountControls();
  }

  dispose(): void {
    this.barEl?.remove();
    this.libBarEl?.remove();
    this.barEl = null;
    this.libBarEl = null;
    this.scope.dispose();
  }
}
