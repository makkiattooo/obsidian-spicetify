/**
 * Obsidian Command Palette (Ctrl+K).
 * Fuzzy search across categorized commands, presets, dock layouts, shuffle
 * modes, settings categories, and local listening history (clearly badged).
 */
import { clear, h } from "../core/dom.ts";
import { fuzzyScore } from "../core/keys.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { BUILTIN_PRESETS, ENUMS } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  icon: IconName;
  shortcut?: string;
  badge?: string;
  run: () => void;
}

export interface PaletteDeps {
  store: ConfigStore;
  platform: SpotifyPlatform;
  history: HistoryService;
  openSettings: (category?: string) => void;
  openAnalytics: () => void;
  openHistory: () => void;
  openCinematic: () => void;
  toggleCenter: () => void;
  toggleFocus: () => void;
  openPlaylistIntel: () => void;
  openShufflePreview: () => void;
}

export class CommandPalette {
  private backdrop: HTMLElement | null = null;
  private prevFocus: HTMLElement | null = null;
  private recentIds: string[] = [];

  private deps: PaletteDeps;
  constructor(deps: PaletteDeps) {
    this.deps = deps;
  }

  get isOpen(): boolean {
    return !!this.backdrop;
  }

  toggle(): void {
    if (this.backdrop) this.close();
    else this.open();
  }

  private buildCommands(): PaletteCommand[] {
    const { store, platform } = this.deps;
    const cfg = store.get();
    const sc = cfg.shortcuts;
    const cmds: PaletteCommand[] = [
      // Intelligence & Tools
      { id: "open-settings", label: t("palette_cmd_settings"), category: t("palette_cat_intelligence"), icon: "settings", shortcut: sc.settings, run: () => this.deps.openSettings() },
      { id: "open-analytics", label: t("palette_cmd_analytics"), category: t("palette_cat_intelligence"), icon: "stats", shortcut: sc.analytics, run: () => this.deps.openAnalytics() },
      { id: "open-history", label: t("palette_cmd_history"), category: t("palette_cat_intelligence"), icon: "history", shortcut: sc.history, run: () => this.deps.openHistory() },
      { id: "open-cinematic", label: t("palette_cmd_cinematic"), category: t("palette_cat_intelligence"), icon: "cinematic", shortcut: sc.cinematic, run: () => this.deps.openCinematic() },
      { id: "toggle-center", label: t("palette_cmd_center"), category: t("palette_cat_intelligence"), icon: "center", shortcut: sc.center, run: () => this.deps.toggleCenter() },
      { id: "toggle-focus", label: t("palette_cmd_focus"), category: t("palette_cat_intelligence"), icon: "focus", shortcut: sc.focus, run: () => this.deps.toggleFocus() },
      { id: "shuffle-preview", label: t("palette_cmd_shuffle_preview"), category: t("palette_cat_intelligence"), icon: "smartShuffle", shortcut: sc.shuffle, run: () => this.deps.openShufflePreview() },
      { id: "playlist-intel", label: t("palette_cmd_playlist_intel"), category: t("palette_cat_intelligence"), icon: "insights", run: () => this.deps.openPlaylistIntel() },
      { id: "open-sleep", label: t("palette_cmd_sleep"), category: t("palette_cat_intelligence"), icon: "timer", run: () => this.deps.openSettings("sleep") },
      { id: "open-privacy", label: t("palette_cmd_privacy"), category: t("palette_cat_intelligence"), icon: "privacy", run: () => this.deps.openSettings("privacy") },
      { id: "open-diag", label: t("palette_cmd_diagnostics"), category: t("palette_cat_intelligence"), icon: "diagnostics", run: () => this.deps.openSettings("diagnostics") },
      // Navigation
      { id: "nav-home", label: t("palette_cmd_home"), category: t("palette_cat_nav"), icon: "home", run: () => platform.navigate("/") },
      { id: "nav-search", label: t("palette_cmd_search"), category: t("palette_cat_nav"), icon: "search", run: () => platform.navigate("/search") },
      { id: "nav-library", label: t("palette_cmd_library"), category: t("palette_cat_nav"), icon: "library", run: () => platform.navigate("/collection/tracks") },
      { id: "nav-queue", label: t("palette_cmd_queue"), category: t("palette_cat_nav"), icon: "queue", run: () => platform.navigate("/queue") },
      // Playback
      { id: "pb-toggle", label: t("palette_cmd_playpause"), category: t("palette_cat_playback"), icon: "play", run: () => platform.togglePlay() },
      { id: "pb-next", label: t("palette_cmd_next"), category: t("palette_cat_playback"), icon: "next", run: () => platform.next() },
      { id: "pb-prev", label: t("palette_cmd_prev"), category: t("palette_cat_playback"), icon: "prev", run: () => platform.prev() },
      { id: "pb-mute", label: t("palette_cmd_mute"), category: t("palette_cat_playback"), icon: "mute", run: () => platform.toggleMute() },
      // Performance
      { id: "perf-cycle", label: t("palette_cmd_perf_toggle"), category: t("palette_cat_appearance"), icon: "performance", run: () => {
        const modes = ENUMS.performanceMode;
        const next = modes[(modes.indexOf(store.get().performanceMode) + 1) % modes.length];
        store.update({ performanceMode: next });
        platform.notify(`${t("s_perfMode")}: ${t(`opt_perf_${next}`)}`);
      } },
    ];

    for (const name of [...Object.keys(BUILTIN_PRESETS), ...Object.keys(cfg.customPresets)]) {
      cmds.push({
        id: `preset-${name}`,
        label: t("palette_cmd_preset", { name: BUILTIN_PRESETS[name] ? t(`preset_${name}`) : name }),
        category: t("palette_cat_appearance"),
        icon: "presets",
        run: () => store.update({ preset: name, appearanceMode: "manual" }),
      });
    }
    for (const layout of ENUMS.dockLayout) {
      cmds.push({
        id: `dock-${layout}`,
        label: t("palette_cmd_dock", { name: t(`dock_layout_${layout}`) }),
        category: t("palette_cat_appearance"),
        icon: "dock",
        run: () => store.update({ dockEnabled: true, dockLayout: layout }),
      });
    }
    for (const mode of ENUMS.shuffleMode) {
      cmds.push({
        id: `shuffle-${mode}`,
        label: t("palette_cmd_shuffle", { name: t(`shuffle_mode_${mode}`) }),
        category: t("palette_cat_playback"),
        icon: "smartShuffle",
        run: () => store.update({ shuffleMode: mode }),
      });
    }
    return cmds;
  }

  async open(): Promise<void> {
    if (this.backdrop || typeof document === "undefined") return;
    this.prevFocus = document.activeElement as HTMLElement | null;
    const baseCommands = this.buildCommands();
    let historyCommands: PaletteCommand[] = [];

    const input = h("input", { type: "search", class: "ob-palette-input", placeholder: t("palette_placeholder"), "aria-label": t("nav_palette") });
    const list = h("div", { class: "ob-palette-list", role: "listbox" });
    let filtered: PaletteCommand[] = [];
    let selected = 0;

    const execute = (cmd: PaletteCommand) => {
      this.recentIds = [cmd.id, ...this.recentIds.filter((x) => x !== cmd.id)].slice(0, 5);
      this.close();
      cmd.run();
    };

    const render = () => {
      clear(list);
      const qStr = input.value.trim();
      const all = qStr ? [...baseCommands, ...historyCommands] : baseCommands;
      if (!qStr) {
        const recents = this.recentIds.map((id) => baseCommands.find((c) => c.id === id)).filter((c): c is PaletteCommand => !!c);
        const rest = baseCommands.filter((c) => !this.recentIds.includes(c.id));
        filtered = [...recents, ...rest].slice(0, 40);
      } else {
        filtered = all
          .map((c) => ({ c, s: Math.max(fuzzyScore(qStr, c.label), fuzzyScore(qStr, c.category) * 0.7) }))
          .filter((x) => x.s >= 0)
          .sort((a, b) => b.s - a.s)
          .slice(0, 35)
          .map((x) => x.c);
      }
      selected = Math.min(selected, Math.max(0, filtered.length - 1));
      if (!filtered.length) {
        list.append(h("div", { class: "ob-empty" }, t("palette_empty")));
        return;
      }
      let lastCat = "";
      filtered.forEach((cmd, idx) => {
        const cat = !qStr && this.recentIds.includes(cmd.id) ? t("palette_cat_recent") : cmd.category;
        if (cat !== lastCat) {
          lastCat = cat;
          list.append(h("div", { class: "ob-palette-cat" }, cat));
        }
        const item = h("button", {
          type: "button",
          role: "option",
          class: `ob-palette-item${idx === selected ? " is-selected" : ""}`,
          "aria-selected": String(idx === selected),
          onClick: () => execute(cmd),
        },
          icon(cmd.icon, { size: 16 }),
          h("span", { class: "ob-palette-item-lbl" }, cmd.label),
          cmd.badge ? h("span", { class: "ob-badge" }, cmd.badge) : null,
          cmd.shortcut ? h("span", { class: "ob-kbd" }, cmd.shortcut) : null,
        );
        list.append(item);
      });
    };

    input.addEventListener("input", () => {
      selected = 0;
      render();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selected = (selected + 1) % Math.max(1, filtered.length);
        render();
        list.querySelector(".is-selected")?.scrollIntoView?.({ block: "nearest" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        selected = (selected - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length);
        render();
        list.querySelector(".is-selected")?.scrollIntoView?.({ block: "nearest" });
      } else if (e.key === "Enter" && filtered[selected]) {
        e.preventDefault();
        execute(filtered[selected]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      }
    });

    const dialog = h("div", { class: "ob-palette", role: "dialog", "aria-modal": "true", "aria-label": t("nav_palette") },
      h("div", { class: "ob-palette-input-row" }, icon("search", { size: 20 }), input, h("span", { class: "ob-kbd" }, "ESC")),
      list,
    );
    this.backdrop = h("div", { class: "ob-palette-backdrop" }, dialog);
    this.backdrop.addEventListener("click", (e) => {
      if (e.target === this.backdrop) this.close();
    });
    document.body.append(this.backdrop);
    render();
    input.focus();

    // Load recent unique local history items lazily for unified search (never blocks opening)
    if (this.deps.history.db.supported) {
      const recent = await this.deps.history.db.query({ limit: 80 }).catch(() => []);
      const seen = new Set<string>();
      historyCommands = [];
      for (const ev of recent) {
        if (seen.has(ev.uri)) continue;
        seen.add(ev.uri);
        historyCommands.push({
          id: `hist-${ev.uri}`,
          label: `${ev.title} — ${ev.artists.map((a) => a.name).join(", ")}`,
          category: t("palette_cat_history"),
          icon: "history",
          badge: t("local_data_badge"),
          run: () => {
            if (ev.uri.startsWith("spotify:track:")) this.deps.platform.playInContext(ev.contextUri || ev.albumUri || ev.uri, ev.uri);
            else this.deps.openHistory();
          },
        });
      }
      if (this.backdrop && input.value.trim()) render();
    }
  }

  close(): void {
    this.backdrop?.remove();
    this.backdrop = null;
    this.prevFocus?.focus?.();
    this.prevFocus = null;
  }

  dispose(): void {
    this.close();
  }
}
