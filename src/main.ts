/**
 * Obsidian — Main Application Orchestrator.
 * Connects ThemeEngine, LayoutEngine, ChromeController, PlaybackDock,
 * PlaybackCenter, CinematicView, CommandPalette, HistoryService, and Settings.
 */
import { Scope } from "./core/lifecycle.ts";
import { matches } from "./core/keys.ts";
import { counters } from "./core/lifecycle.ts";
import { detectLocale, locale, setLocale } from "./i18n/index.ts";
import { q } from "./platform/selectors.ts";
import { SpotifyPlatform } from "./platform/spotify.ts";
import { RELEASE_NAME, VERSION } from "./state/config.ts";
import { ConfigStore, defaultKV, loadConfig, type KV } from "./state/store.ts";
import { ThemeEngine } from "./design-system/theme.ts";
import { LayoutEngine } from "./layout/engine.ts";
import { Profiler } from "./performance/profiler.ts";
import { HistoryService } from "./history/service.ts";
import { HistoryDB } from "./history/db.ts";
import { SleepTimer } from "./playback/sleepTimer.ts";
import { FocusMode } from "./playback/focusMode.ts";
import { ChromeController, type WorkspaceId } from "./navigation/chrome.ts";
import { LibraryTabs } from "./navigation/libTabs.ts";
import { TitlebarGuard } from "./navigation/titlebar.ts";
import { ToastDock } from "./navigation/toasts.ts";
import { ObsidianSidebar } from "./navigation/sidebar.ts";
import { MiniPlayer } from "./miniplayer/mini.ts";
import { PlaybackDock } from "./playback/dock.ts";
import { PlaybackCenter, type CenterTab } from "./queue/center.ts";
import { CinematicView } from "./cinematic/cinematic.ts";
import { CommandPalette } from "./navigation/palette.ts";
import { mountSettingsWorkspace } from "./settings/workspace.ts";
import { mountHistoryWorkspace } from "./history/workspace.ts";
import { mountInsightsWorkspace } from "./insights/workspace.ts";
import { ObsidianHome } from "./dashboard/home.ts";
import { openPlaylistIntelligenceModal, openShufflePreviewModal } from "./playlists/panel.ts";
import { buildSanitizedReport } from "./diagnostics/view.ts";

export class ObsidianApp {
  readonly scope = new Scope("obsidian-app");
  readonly store: ConfigStore;
  readonly platform: SpotifyPlatform;
  readonly theme: ThemeEngine;
  readonly layout: LayoutEngine;
  readonly profiler: Profiler;
  readonly history: HistoryService;
  readonly timer: SleepTimer;
  readonly focus: FocusMode;
  readonly chrome: ChromeController;
  readonly titlebar = new TitlebarGuard();
  readonly toasts = new ToastDock();
  readonly sidebar: ObsidianSidebar;
  mini!: MiniPlayer;
  readonly libTabs = new LibraryTabs();
  readonly dock: PlaybackDock;
  readonly center: PlaybackCenter;
  readonly cinematic: CinematicView;
  readonly palette: CommandPalette;
  readonly home: ObsidianHome;

  private activeWs: WorkspaceId | null = null;
  private wsEl: HTMLElement | null = null;

  constructor(opts: { kv?: KV; platform?: SpotifyPlatform; db?: HistoryDB } = {}) {
    const kv = opts.kv ?? defaultKV();
    const loaded = loadConfig(kv);
    this.store = new ConfigStore(loaded.config, kv);
    this.platform = opts.platform ?? new SpotifyPlatform();
    this.theme = new ThemeEngine();
    this.layout = new LayoutEngine(this.store);
    this.profiler = new Profiler();
    this.history = new HistoryService(this.platform, this.store, opts.db);
    this.timer = new SleepTimer(this.platform);
    this.focus = new FocusMode(this.store, this.platform);
    this.cinematic = new CinematicView(this.platform, this.store);

    this.sidebar = new ObsidianSidebar({
      platform: this.platform, history: this.history, store: this.store,
      actions: {
        openWorkspace: (id) => this.openWorkspace(id),
        closeWorkspace: () => this.closeWorkspace(),
        activeWorkspace: () => this.activeWs,
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        customizeHome: () => { this.closeWorkspace(); this.platform.navigate("/"); setTimeout(() => this.home.setEditMode(true), 250); },
      },
    });
    this.chrome = new ChromeController(this.platform, this.layout, {
      openWorkspace: (id, o) => this.openWorkspace(id, o?.category),
      closeWorkspace: () => this.closeWorkspace(),
      activeWorkspace: () => this.activeWs,
      openPalette: () => this.palette.open(),
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    });

    this.center = new PlaybackCenter(this.platform, this.store, this.history, this.layout, {
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    });

    this.mini = new MiniPlayer(this.platform);
    this.dock = new PlaybackDock(this.platform, this.store, this.timer, {
      toggleMini: () => { void this.mini.toggle(); },
      openCinematic: () => this.cinematic.open(),
      toggleCenter: (tab) => this.center.openTab(tab),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
      openSleepSettings: () => this.openWorkspace("settings", "sleep"),
      toggleFocus: () => this.focus.toggle(),
    });

    this.palette = new CommandPalette({
      store: this.store,
      platform: this.platform,
      history: this.history,
      layout: this.layout,
      openSettings: (cat) => this.openWorkspace("settings", cat),
      openHistory: () => this.openWorkspace("history"),
      openCinematic: () => this.cinematic.open(),
      toggleCenter: () => this.center.openTab(),
      toggleFocus: () => this.focus.toggle(),
      openPlaylistIntel: () => openPlaylistIntelligenceModal(this.platform, this.store, this.history),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    });

    this.home = new ObsidianHome({
      platform: this.platform,
      store: this.store,
      history: this.history,
      timer: this.timer,
      focus: this.focus,
      openInsights: () => this.openWorkspace("insights"),
      openCinematic: () => this.cinematic.open(),
      openSettings: (cat) => this.openWorkspace("settings", cat),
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
    this.bootModule("layout", () => this.layout.init());
    this.bootModule("platform", () => this.platform.connect());
    // Route kind as a root attribute lets CSS scope page styles without expensive :has() selectors on a live list.
    const setRoute = (p: string) => document.documentElement.setAttribute("data-ob-route", p.split("/").filter(Boolean).find((x) => !/^intl-/.test(x)) ?? "home");
    setRoute(this.platform.route());
    this.scope.add(this.platform.events.on("route", setRoute));
    this.bootModule("history", () => this.history.init());
    this.bootModule("chrome", () => this.chrome.init());
    this.bootModule("titlebar", () => this.titlebar.init());
    this.bootModule("toasts", () => this.toasts.init());
    this.bootModule("sidebar", () => this.sidebar.init());
    this.bootModule("libtabs", () => this.libTabs.init());
    this.bootModule("dock", () => this.dock.init());
    this.bootModule("center", () => this.center.init());
    this.bootModule("home", () => this.home.init());

    this.scope.add(this.store.events.on("change", ({ next, keys }) => {
      if (keys.includes("language")) this.applyLocale(next.language);
      if (keys.includes("profiling")) this.profiler.setEnabled(next.profiling);
      this.profiler.measure("theme.apply", () => this.theme.apply(next));
    }));

    this.watchSpotifyLocale();

    const syncColor = (img?: string) => {
      if (!img) return;
      this.theme.extractArtworkColor(img, this.store.get(), () => this.theme.apply(this.store.get()));
    };
    this.scope.add(this.platform.events.on("song", (s) => syncColor(s.track?.image)));
    syncColor(this.platform.snapshot().track?.image);

    this.scope.interval(() => {
      if (this.store.get().appearanceMode === "daynight") this.theme.apply(this.store.get());
    }, 60_000);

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
      else if (matches(e, sc.history)) { e.preventDefault(); this.toggleWorkspace("history"); }
      else if (matches(e, sc.insights)) { e.preventDefault(); this.toggleWorkspace("insights"); }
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
    this.sidebar.notifyWorkspace();
    this.profiler.measure(`open.${id}`, () => {
      if (id === "settings") {
        this.wsEl = mountSettingsWorkspace(host, {
          store: this.store,
          platform: this.platform,
          history: this.history,
          theme: this.theme,
          profiler: this.profiler,
          timer: this.timer,
          layout: this.layout,
          initialCategory: category,
          onClose: () => this.closeWorkspace(),
          openHistory: () => this.openWorkspace("history"),
          openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        });
      } else if (id === "insights") {
        this.wsEl = mountInsightsWorkspace(host, {
          history: this.history,
          platform: this.platform,
          store: this.store,
          onClose: () => this.closeWorkspace(),
          openSettings: (cat) => this.openWorkspace("settings", cat),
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
    this.sidebar.notifyWorkspace();
  }

  openCenterTab(tab?: CenterTab): void {
    this.center.openTab(tab);
  }

  async diagnostics(): Promise<Record<string, unknown>> {
    const report = await buildSanitizedReport({ cfg: this.store.get(), platform: this.platform, history: this.history, theme: this.theme, profiler: this.profiler });
    const g = this.layout.geometry;
    return {
      ...report,
      titlebar: this.titlebar.report(),
      layout: { ...this.layout.measure(), expected: { left: g.leftWidth, main: g.mainWidth, right: g.rightWidth } },
      queue: (() => {
        const m = this.platform.queue().model;
        return { current: m.current ? { uri: m.current.uri, uid: m.current.uid ?? null } : null, next: m.next ? { uri: m.next.uri, uid: m.next.uid ?? null, section: m.nextSection } : null, counts: { queued: m.queued.length, context: m.context.length, autoplay: m.autoplay.length }, droppedCurrent: m.droppedCurrent };
      })(),
    };
  }

  /** Re-resolves the active language (Automatic follows Spotify) and refreshes every localized surface when it changed. */
  private applyLocale(language: string): void {
    const before = locale();
    const nav = typeof navigator !== "undefined" ? navigator.language : null;
    setLocale(detectLocale(language, this.platform.spotifyLocale(), nav));
    if (locale() === before) return;
    this.chrome.refreshLabels();
    this.home.syncRoute();
    if (this.activeWs) {
      const cur = this.activeWs;
      this.closeWorkspace();
      this.openWorkspace(cur);
    }
  }

  /**
   * Spotify sets <html lang> and its translation tables after boot; resolving the language only once at start
   * therefore left Automatic mode on English next to a Polish Spotify. Re-check on lang mutations and a bounded retry window.
   */
  private watchSpotifyLocale(): void {
    const check = () => { if (this.store.get().language === "auto") this.applyLocale("auto"); };
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      const mo = new MutationObserver(check);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      this.scope.add(() => mo.disconnect());
    }
    let tries = 0;
    const stop = this.scope.interval(() => { check(); if (++tries >= 30) stop(); }, 1000);
  }

  dispose(): void {
    this.closeWorkspace();
    this.home.dispose();
    this.palette.dispose();
    this.cinematic.dispose();
    this.center.dispose();
    this.mini.dispose();
    this.dock.dispose();
    this.libTabs.dispose();
    this.titlebar.dispose();
    this.toasts.dispose();
    this.sidebar.dispose();
    this.chrome.dispose();
    this.layout.dispose();
    this.focus.dispose();
    this.timer.dispose();
    this.history.dispose();
    this.platform.disconnect();
    this.profiler.dispose();
    this.store.flush();
    this.scope.dispose();
  }
}

function bootstrap(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const prev = (window as any).__OBSIDIAN__;
  if (prev?.dispose) {
    try { prev.dispose(); } catch { /* ignore */ }
  }
  let tries = 0;
  const startNow = () => {
    const app = new ObsidianApp();
    app.start();
    (window as any).__OBSIDIAN__ = {
      version: VERSION,
      releaseName: RELEASE_NAME,
      openSettings: (cat?: string) => app.openWorkspace("settings", cat),
      openHistory: () => app.openWorkspace("history"),
      openInsights: () => app.openWorkspace("insights"),
      setHomeMode: (mode: "obsidian" | "native" | "hybrid") => app.home.setHomeMode(mode),
      toggleEditLayout: () => app.home.toggleEditMode(),
      openCinematic: () => app.cinematic.open(),
      toggleMini: () => app.mini.toggle(),
      toggleFocus: () => app.focus.toggle(),
      setPreset: (name: string) => app.store.update({ preset: name } as any),
      getPreset: () => app.store.get().preset,
      openPalette: () => app.palette.open(),
      swapSidebars: () => app.layout.swapSidebars(),
      resetLayout: () => app.layout.resetLayout(),
      diagnostics: () => app.diagnostics(),
      bench: (n = 10000) => import("./history/bench.ts").then((m) => { const w = window as unknown as { __obBench?: { log: string[]; result?: unknown; error?: string } }; w.__obBench = { log: [] }; return m.runBench(n, (x) => w.__obBench!.log.push(x)).then((r) => { w.__obBench!.result = r; return r; }, (e) => { w.__obBench!.error = String(e); throw e; }); }),
      inspector: async () => ({ ...app.home.inspector(), todayListenedMs: (await app.history.getAnalytics("today", { includeComparison: false })).overview.totalListenedMs, live: app.history.liveSession(), counters: { ...counters } }),
      hitTest: () => app.titlebar.audit(false),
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

if (typeof window !== "undefined" && typeof (globalThis as any).process === "undefined") {
  bootstrap();
}
