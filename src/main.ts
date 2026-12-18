/**
 * Obsidian 5.0.0 — Main Application Orchestrator.
 * Handles delayed Spicetify initialization, fault-isolated module startup,
 * duplicate-init cleanup, global shortcuts, workspace routing, and disposal.
 */
import { Scope } from "./core/lifecycle.ts";
import { matches } from "./core/keys.ts";
import { detectLocale, setLocale } from "./i18n/index.ts";
import { q } from "./platform/selectors.ts";
import { SpotifyPlatform } from "./platform/spotify.ts";
import { RELEASE_NAME, VERSION } from "./state/config.ts";
import { ConfigStore, defaultKV, loadConfig, type KV } from "./state/store.ts";
import { ThemeEngine } from "./design-system/theme.ts";
import { Profiler } from "./performance/profiler.ts";
import { HistoryService } from "./history/service.ts";
import { HistoryDB } from "./history/db.ts";
import { SleepTimer } from "./playback/sleepTimer.ts";
import { FocusMode } from "./playback/focusMode.ts";
import { ChromeController, type WorkspaceId } from "./navigation/chrome.ts";
import { PlaybackDock } from "./playback/dock.ts";
import { PlaybackCenter, type CenterTab } from "./queue/center.ts";
import { CinematicView } from "./cinematic/cinematic.ts";
import { CommandPalette } from "./navigation/palette.ts";
import { mountSettingsWorkspace } from "./settings/workspace.ts";
import { mountAnalyticsWorkspace } from "./analytics/workspace.ts";
import { mountHistoryWorkspace } from "./history/workspace.ts";
import { openPlaylistIntelligenceModal, openShufflePreviewModal } from "./playlists/panel.ts";
import { buildSanitizedReport } from "./diagnostics/view.ts";

export class ObsidianApp {
  readonly scope = new Scope("obsidian-app");
  readonly store: ConfigStore;
  readonly platform: SpotifyPlatform;
  readonly theme: ThemeEngine;
  readonly profiler: Profiler;
  readonly history: HistoryService;
  readonly timer: SleepTimer;
  readonly focus: FocusMode;
  readonly chrome: ChromeController;
  readonly dock: PlaybackDock;
  readonly center: PlaybackCenter;
  readonly cinematic: CinematicView;
  readonly palette: CommandPalette;

  private activeWs: WorkspaceId | null = null;
  private wsEl: HTMLElement | null = null;

  constructor(opts: { kv?: KV; platform?: SpotifyPlatform; db?: HistoryDB } = {}) {
    const kv = opts.kv ?? defaultKV();
    const loaded = loadConfig(kv);
    this.store = new ConfigStore(loaded.config, kv);
    this.platform = opts.platform ?? new SpotifyPlatform();
    this.theme = new ThemeEngine();
    this.profiler = new Profiler();
    this.history = new HistoryService(this.platform, this.store, opts.db);
    this.timer = new SleepTimer(this.platform);
    this.focus = new FocusMode();
    this.cinematic = new CinematicView(this.platform, this.store);

    this.chrome = new ChromeController(this.platform, {
      openWorkspace: (id, o) => this.openWorkspace(id, o?.category),
      closeWorkspace: () => this.closeWorkspace(),
      activeWorkspace: () => this.activeWs,
      openPalette: () => this.palette.open(),
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
      toggleFocus: () => this.focus.toggle(),
    });

    this.center = new PlaybackCenter(this.platform, this.store, this.history, {
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    });

    this.dock = new PlaybackDock(this.platform, this.store, this.timer, {
      openCinematic: () => this.cinematic.open(),
      toggleCenter: (tab) => this.center.openTab(tab),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
      openSleepSettings: () => this.openWorkspace("settings", "sleep"),
    });

    this.palette = new CommandPalette({
      store: this.store,
      platform: this.platform,
      history: this.history,
      openSettings: (cat) => this.openWorkspace("settings", cat),
      openAnalytics: () => this.openWorkspace("analytics"),
      openHistory: () => this.openWorkspace("history"),
      openCinematic: () => this.cinematic.open(),
      toggleCenter: () => this.center.openTab(),
      toggleFocus: () => this.focus.toggle(),
      openPlaylistIntel: () => openPlaylistIntelligenceModal(this.platform, this.store, this.history),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    });
  }

  private bootModule(name: string, fn: () => void): void {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      fn();
      this.profiler.recordModule(name, "ok", (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
    } catch (err) {
      this.profiler.recordModule(name, "failed", (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0, err);
    }
  }

  start(): void {
    const cfg = this.store.get();
    setLocale(detectLocale(cfg.language, this.platform.spotifyLocale(), typeof navigator !== "undefined" ? navigator.language : null));
    this.profiler.setEnabled(cfg.profiling);

    // Follow system color scheme when appearanceMode === "system"
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      this.theme.setSystemLight(mq.matches);
      const onMq = (e: MediaQueryListEvent) => {
        this.theme.setSystemLight(e.matches);
        if (this.store.get().appearanceMode === "system") this.theme.apply(this.store.get());
      };
      mq.addEventListener?.("change", onMq);
      this.scope.add(() => mq.removeEventListener?.("change", onMq));
    }

    this.bootModule("theme", () => this.theme.applyNow(cfg));
    this.bootModule("platform", () => this.platform.connect());
    this.bootModule("history", () => this.history.init());
    this.bootModule("chrome", () => this.chrome.init());
    this.bootModule("dock", () => this.dock.init());
    this.bootModule("center", () => this.center.init());

    // Reactive config updates
    this.scope.add(this.store.events.on("change", ({ next, keys }) => {
      if (keys.includes("language")) {
        setLocale(detectLocale(next.language, this.platform.spotifyLocale(), typeof navigator !== "undefined" ? navigator.language : null));
        this.chrome.refreshLabels();
        if (this.activeWs) {
          const cur = this.activeWs;
          this.closeWorkspace();
          this.openWorkspace(cur);
        }
      }
      if (keys.includes("profiling")) this.profiler.setEnabled(next.profiling);
      this.profiler.measure("theme.apply", () => this.theme.apply(next));
    }));

    // Dynamic artwork color extraction on track change
    const syncColor = (img?: string) => {
      if (!img) return;
      this.theme.extractArtworkColor(img, this.store.get(), () => this.theme.apply(this.store.get()));
    };
    this.scope.add(this.platform.events.on("song", (s) => syncColor(s.track?.image)));
    syncColor(this.platform.snapshot().track?.image);

    // Day/night schedule check (once per minute, only does work if daynight is active)
    this.scope.interval(() => {
      if (this.store.get().appearanceMode === "daynight") this.theme.apply(this.store.get());
    }, 60_000);

    // Global keyboard shortcuts
    this.scope.on(document, "keydown", (e) => {
      if (e.key === "Escape") {
        if (this.palette.isOpen) return this.palette.close();
        if (this.cinematic.isOpen) return this.cinematic.close();
        if (this.activeWs) return this.closeWorkspace();
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      const sc = this.store.get().shortcuts;
      if (matches(e, sc.palette)) { e.preventDefault(); this.palette.toggle(); }
      else if (matches(e, sc.settings)) { e.preventDefault(); this.toggleWorkspace("settings"); }
      else if (matches(e, sc.cinematic)) { e.preventDefault(); this.cinematic.toggle(); }
      else if (matches(e, sc.analytics)) { e.preventDefault(); this.toggleWorkspace("analytics"); }
      else if (matches(e, sc.history)) { e.preventDefault(); this.toggleWorkspace("history"); }
      else if (matches(e, sc.center)) { e.preventDefault(); this.center.openTab(); }
      else if (matches(e, sc.focus)) { e.preventDefault(); this.focus.toggle(); }
      else if (matches(e, sc.shuffle)) { e.preventDefault(); openShufflePreviewModal(this.platform, this.store, this.history); }
    });

    if (typeof window !== "undefined") {
      this.scope.on(window, "beforeunload", () => this.dispose());
    }
  }

  toggleWorkspace(id: WorkspaceId): void {
    if (this.activeWs === id) this.closeWorkspace();
    else this.openWorkspace(id);
  }

  openWorkspace(id: WorkspaceId, category?: string): void {
    this.closeWorkspace();
    const host = q("mainView") ?? document.body;
    this.activeWs = id;
    this.profiler.measure(`open.${id}`, () => {
      if (id === "settings") {
        this.wsEl = mountSettingsWorkspace(host, {
          store: this.store,
          platform: this.platform,
          history: this.history,
          theme: this.theme,
          profiler: this.profiler,
          timer: this.timer,
          initialCategory: category,
          onClose: () => this.closeWorkspace(),
          openAnalytics: () => this.openWorkspace("analytics"),
          openHistory: () => this.openWorkspace("history"),
          openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        });
      } else if (id === "analytics") {
        this.wsEl = mountAnalyticsWorkspace(host, {
          history: this.history,
          store: this.store,
          platform: this.platform,
          onClose: () => this.closeWorkspace(),
        });
      } else {
        this.wsEl = mountHistoryWorkspace(host, {
          history: this.history,
          platform: this.platform,
          onClose: () => this.closeWorkspace(),
        });
      }
    });
  }

  closeWorkspace(): void {
    this.wsEl?.remove();
    this.wsEl = null;
    this.activeWs = null;
  }

  openCenterTab(tab?: CenterTab): void {
    this.center.openTab(tab);
  }

  async diagnostics(): Promise<Record<string, unknown>> {
    return buildSanitizedReport({ cfg: this.store.get(), platform: this.platform, history: this.history, theme: this.theme, profiler: this.profiler });
  }

  dispose(): void {
    this.closeWorkspace();
    this.palette.dispose();
    this.cinematic.dispose();
    this.center.dispose();
    this.dock.dispose();
    this.chrome.dispose();
    this.focus.dispose();
    this.timer.dispose();
    this.history.dispose();
    this.platform.disconnect();
    this.profiler.dispose();
    this.store.flush();
    this.scope.dispose();
  }
}

/** Browser/Spicetify bootstrap: waits cleanly for Spicetify without tight polling. */
function bootstrap(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  // Prevent duplicate initialization on theme reload
  const prev = (window as any).__OBSIDIAN__;
  if (prev?.dispose) {
    try {
      prev.dispose();
    } catch {
      /* ignore */
    }
  }
  let tries = 0;
  const startNow = () => {
    const app = new ObsidianApp();
    app.start();
    (window as any).__OBSIDIAN__ = {
      version: VERSION,
      releaseName: RELEASE_NAME,
      openSettings: (cat?: string) => app.openWorkspace("settings", cat),
      openAnalytics: () => app.openWorkspace("analytics"),
      openHistory: () => app.openWorkspace("history"),
      openCinematic: () => app.cinematic.open(),
      openPalette: () => app.palette.open(),
      diagnostics: () => app.diagnostics(),
      dispose: () => app.dispose(),
    };
  };
  const wait = () => {
    if (SpotifyPlatform.isReady() || tries >= 40) return startNow();
    tries++;
    setTimeout(wait, 150);
  };
  wait();
}

// Auto-boot only in browser/Electron runtime (not when imported by Node tests)
if (typeof window !== "undefined" && typeof (globalThis as any).process === "undefined") {
  bootstrap();
}
