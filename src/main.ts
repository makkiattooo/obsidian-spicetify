/**
 * Obsidian — Main Application Orchestrator.
 * Connects ThemeEngine, LayoutEngine, ChromeController, PlaybackDock,
 * PlaybackCenter, CinematicView, CommandPalette, HistoryService, and Settings.
 */
import { nextFrame } from "./core/dom.ts";
import { checkForUpdates, stylesheetVersion, updatePending } from "./core/updater.ts";
import { Scope } from "./core/lifecycle.ts";
import { ActionRegistry, KeyService, type ActionContext } from "./core/actions.ts";
import { registerCatalog } from "./core/catalog.ts";
import { Tooltips, closeLayers, setShortcutSource, topLayer } from "./components/layer.ts";
import { confirmDialog } from "./components/ui.ts";
import { ClientServices } from "./platform/client.ts";
import { VideoService } from "./playback/video.ts";
import { openDevicePanel } from "./playback/devices.ts";
import { Topbar } from "./navigation/topbar.ts";
import { openAccountMenu, openFriends, openNotifications, type PeopleDeps } from "./navigation/account.ts";
import { pickPlaylist } from "./pages/actions.ts";
import { artistItem } from "./components/trackExtras.ts";
import { openPopoverMenu, setMenuKeys } from "./components/ui.ts";
import { chordOf } from "./core/actions.ts";
import { TRACK_ROW } from "./core/catalog.ts";
import { openDetails } from "./playback/details.ts";
import { mountDownloads } from "./downloads/view.ts";
import { openProfiles } from "./settings/studio.ts";
import { counters } from "./core/lifecycle.ts";
import { detectLocale, locale, setLocale, t } from "./i18n/index.ts";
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
import { WindowControls } from "./navigation/windowControls.ts";
import { ToastDock } from "./navigation/toasts.ts";
import { ObsidianSidebar } from "./navigation/sidebar.ts";
import { MiniPlayer } from "./miniplayer/mini.ts";
import { PlaybackDock } from "./playback/dock.ts";
import { PlaybackCenter, type CenterTab } from "./queue/center.ts";
import { CinematicView } from "./cinematic/cinematic.ts";
import { CommandPalette } from "./navigation/palette.ts";
import { SETTINGS_GROUPS, mountSettingsWorkspace } from "./settings/workspace.ts";
import { mountInsightsWorkspace } from "./insights/workspace.ts";
import { ObsidianHome } from "./dashboard/home.ts";
import { SearchBox } from "./navigation/searchBox.ts";
import { LibraryPanel } from "./library/panel.ts";
import { PageHost } from "./pages/view.ts";
import { openPlaylistIntelligenceModal, openShufflePreviewModal } from "./playlists/panel.ts";
import { buildSanitizedReport } from "./diagnostics/view.ts";

/** Settings that never change a CSS variable or attribute: saving them must not touch the theme. */
const NOT_VISUAL = new Set<string>(["pins", "dashboardLayouts", "activeLayoutId", "dashboardHeader", "homePersonalization", "homeUiRev", "sidebarSection", "audioProfiles", "keys", "macros", "palettePreview", "topbar", "uiProfiles", "video", "historyEnabled", "historyRetentionDays", "shuffleMode", "shuffleWeights", "profiling", "insightsDefaultPeriod", "timeDisplay", "artworkClickAction", "language"]);

export type LifecycleState = "idle" | "preparing" | "initializing" | "ready" | "disposing" | "failed";

export interface ObsidianAppOptions {
  kv?: KV;
  platform?: SpotifyPlatform;
  db?: HistoryDB;
  /** Require --ob-css-ready: 1 before mounting custom UI (default: true in browser, false in Node tests). */
  requireCss?: boolean;
  /** Max wait in ms for CSS readiness before transitioning to 'failed' (default: 10000). */
  cssTimeoutMs?: number;
}

function isCssReady(): boolean {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return true;
  try {
    return getComputedStyle(document.documentElement).getPropertyValue("--ob-css-ready").trim() === "1";
  } catch {
    return false;
  }
}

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
  readonly windowControls: WindowControls;
  readonly toasts = new ToastDock();
  readonly actions = new ActionRegistry();
  readonly video = new VideoService(() => this.platform?.devices ?? null);
  readonly tips = new Tooltips();
  readonly keys: KeyService;
  readonly client: ClientServices;
  readonly topbar: Topbar;
  readonly sidebar: ObsidianSidebar;
  mini!: MiniPlayer;
  readonly libTabs = new LibraryTabs();
  readonly dock: PlaybackDock;
  readonly center: PlaybackCenter;
  readonly cinematic: CinematicView;
  readonly palette: CommandPalette;
  readonly home: ObsidianHome;
  readonly pages: PageHost;
  private library: LibraryPanel | null = null;
  private searchBox: SearchBox | null = null;
  private readonly searchDeps: ConstructorParameters<typeof SearchBox>[0];

  private wsDispose: (() => void) | null = null;
  private activeWs: WorkspaceId | null = null;
  private wsEl: HTMLElement | null = null;
  private _state: LifecycleState = "idle";
  private readonly stateListeners = new Set<(next: LifecycleState, prev: LifecycleState) => void>();
  private readonly requireCss: boolean;
  private readonly cssTimeoutMs: number;

  get state(): LifecycleState { return this._state; }

  onStateChange(fn: (next: LifecycleState, prev: LifecycleState) => void): () => void {
    this.stateListeners.add(fn);
    return () => { this.stateListeners.delete(fn); };
  }

  private setState(next: LifecycleState): void {
    if (this._state === next) return;
    const prev = this._state;
    this._state = next;
    if (typeof document !== "undefined") {
      if (next === "idle") document.documentElement.removeAttribute("data-ob-state");
      else document.documentElement.setAttribute("data-ob-state", next);
    }
    for (const fn of this.stateListeners) {
      try { fn(next, prev); } catch { /* ignore */ }
    }
  }

  constructor(opts: ObsidianAppOptions = {}) {
    const isBrowser = typeof window !== "undefined" && typeof (globalThis as any).process === "undefined";
    this.requireCss = opts.requireCss ?? isBrowser;
    this.cssTimeoutMs = opts.cssTimeoutMs ?? 10_000;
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
    this.cinematic = new CinematicView(this.platform, this.store, this.video);
    this.client = new ClientServices(this.platform);
    this.keys = new KeyService({ registry: this.actions, keys: () => this.store.get().keys, contexts: () => this.contexts(), blocked: () => !!topLayer() || (!!document.querySelector('[aria-modal="true"]') && !this.palette.isOpen && !this.cinematic.isOpen), pending: () => undefined });
    this.windowControls = new WindowControls(this.store, () => this.titlebar.measureCaption());
    this.titlebar.caption = () => this.windowControls.width;
    this.topbar = new Topbar({ store: this.store, registry: this.actions, keys: this.keys, client: this.client, customize: () => this.openWorkspace("settings", "topbar"), notify: (m, e) => this.platform.notify(m, e) });

    this.sidebar = new ObsidianSidebar({
      platform: this.platform, history: this.history, store: this.store,
      actions: {
        openWorkspace: (id) => this.openWorkspace(id),
        closeWorkspace: () => this.closeWorkspace(),
        activeWorkspace: () => this.activeWs,
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        customizeHome: () => { this.closeWorkspace(); this.home.openEditor(); },
      },
    });
    this.chrome = new ChromeController(this.platform, this.layout, {
      openWorkspace: (id, o) => this.openWorkspace(id, o?.category),
      closeWorkspace: () => this.closeWorkspace(),
      activeWorkspace: () => this.activeWs,
      openPalette: () => this.palette.open(),
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
      ownBar: () => this.store.get().topbar.own,
    });

    this.center = new PlaybackCenter(this.platform, this.store, this.history, this.layout, {
      openCinematic: () => this.cinematic.open(),
      openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
    }, this.video, this.client);

    this.mini = new MiniPlayer(this.platform);
    this.dock = new PlaybackDock(this.platform, this.store, this.timer, { registry: this.actions, keys: this.keys, video: this.video, openSleepSettings: () => this.openWorkspace("settings", "sleep"), customize: () => this.openWorkspace("settings", "dock") });
    this.palette = new CommandPalette({ store: this.store, client: this.client, platform: this.platform, history: this.history, registry: this.actions, keys: this.keys, settings: () => SETTINGS_GROUPS.map((g) => ({ cat: g, label: this.groupName(g) })), openSettings: (cat) => this.openWorkspace("settings", cat) });

    this.searchDeps = {
      platform: this.platform, store: this.store, client: this.client,
      actions: () => [
        { label: t("page.liked"), icon: "favorite", run: () => this.platform.navigate("/collection/tracks") },
        { label: t("sb.insights"), icon: "insights", run: () => this.openWorkspace("insights") },
        { label: t("nav_history"), icon: "history", run: () => this.openWorkspace("history") },
        { label: t("nav_settings"), icon: "settings", run: () => this.openWorkspace("settings") },
        { label: t("nav_cinematic"), icon: "cinematic", run: () => this.cinematic.open() },
        { label: t("nav_palette"), icon: "palette", run: () => this.palette.open() },
      ],
    };
    this.pages = new PageHost({ platform: this.platform, store: this.store, history: this.history, client: this.client, openSettings: (cat) => this.openWorkspace("settings", cat), openInsights: () => this.openWorkspace("insights") });

    this.home = new ObsidianHome({
      platform: this.platform,
      store: this.store,
      history: this.history,
      timer: this.timer,
      focus: this.focus,
      openInsights: () => this.openWorkspace("insights"),
      openCinematic: () => this.cinematic.open(),
      openSettings: (cat) => this.openWorkspace("settings", cat),
      video: this.video, client: this.client, openDownloads: () => this.openWorkspace("downloads"),
    });
    this.wireActions();
  }

  /** Tells the theme where the user is, for the rules that depend on it. */
  private themeContext(): void {
    const r = this.platform.route().split("/").filter(Boolean).find((x) => !/^intl-/.test(x)) ?? "home", s = this.platform.snapshot();
    this.theme.setContext({ view: this.cinematic.isOpen ? "cinematic" : this.focus.isActive ? "focus" : this.activeWs ?? (r === "collection" ? "playlist" : r), playing: !!s.track && !s.isPaused }, this.store.get());
  }

  private groupName(g: string): string { return t(`set.grp.${g}`); }

  /** Where the user is, for shortcuts that only work there. */
  private contexts(): ReadonlySet<ActionContext> {
    const on = new Set<ActionContext>(["app"]), at = document.activeElement, route = this.platform.route();
    if (this.cinematic.isOpen) on.add("cinematic");
    if (this.video.get().surface) on.add("video");
    if (at?.closest(".ob-lib")) on.add("library");
    if (at?.closest(".ob-dock")) on.add("player");
    if (this.activeWs) { if (this.activeWs === "insights") on.add("insights"); }
    else if (route === "/") on.add("home");
    else if (route.startsWith("/search")) on.add("search");
    else if (/^\/(playlist|album|artist|collection)\//.test(route)) on.add("page");
    if (at?.closest(TRACK_ROW)) on.add("track");
    return on;
  }

  private wireActions(): void {
    const anchor = (from?: HTMLElement) => (from?.isConnected ? from : document.querySelector<HTMLElement>('.ob-top [data-item="more"]') ?? document.body);
    const people: PeopleDeps = { platform: this.platform, store: this.store, client: this.client, registry: this.actions, keys: this.keys, onSeen: () => this.topbar.setNews(false) };
    const track = () => this.platform.snapshot().track;
    setShortcutSource((ref) => this.keys.hint(ref));
    setMenuKeys({ hint: (ref) => this.keys.hint(ref), matches: (ref, e) => { const c = chordOf(e); return !!c && this.keys.bindings().some((b) => b.ref === ref && b.seq === c); } });
    registerCatalog(this.actions, {
      platform: this.platform, store: this.store, video: this.video, layout: this.layout, timer: this.timer, focus: this.focus,
      workspace: (id, cat) => (cat ? this.openWorkspace(id, cat) : this.toggleWorkspace(id)), workspaceOpen: () => this.activeWs,
      palette: () => this.palette.toggle(), cinematic: { toggle: () => this.cinematic.toggle(), isOpen: () => this.cinematic.isOpen },
      center: (tab) => this.center.openTab(tab), mini: () => { void this.mini.toggle(); }, devices: (f) => openDevicePanel(anchor(f), this.platform.devices),
      shufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history), playlistIntel: () => openPlaylistIntelligenceModal(this.platform, this.store, this.history),
      addToPlaylist: (f) => { const x = track(); if (x) pickPlaylist(anchor(f), { platform: this.platform, store: this.store }, [x.uri]); },
      artist: (f) => {
        const item = artistItem(this.platform, track()?.artists ?? []);
        if (!item) return;
        if (!item.children) { item.onSelect?.(); return; }
        const at = anchor(f);
        void Promise.resolve(typeof item.children === "function" ? item.children() : item.children).then((list) => openPopoverMenu(at, list, "left", true));
      },
      details: (f) => { const x = track(); if (x) openDetails(anchor(f), { platform: this.platform, store: this.store, history: this.history, client: this.client, video: this.video }, x); },
      home: { edit: () => { this.closeWorkspace(); this.home.openEditor(); }, preset: (id) => this.home.applyPreset(id as never), layout: (id) => { this.store.update({ activeLayoutId: id }); }, add: (type) => this.home.addModule(type), types: () => this.home.moduleTypes() },
      open: {
        account: (f) => void openAccountMenu(anchor(f), people), notifications: (f) => openNotifications(anchor(f), people), friends: (f) => openFriends(anchor(f), people),
        downloads: () => this.toggleWorkspace("downloads"), studio: () => this.openWorkspace("settings", "studio"), spotify: () => this.openWorkspace("settings", "spAudio"),
        profiles: (f) => openProfiles(anchor(f), { get: () => this.store.get(), save: (p) => this.store.update(p), registry: this.actions, notify: (m, bad) => this.platform.notify(m, bad) }, () => this.openWorkspace("settings", "profiles")),
      },
      downloadCurrent: () => { const u = track()?.albumUri; if (u) void this.client[this.client.offline(u) === "no" ? "download" : "undownload"](u); }, canDownloadCurrent: () => { const u = track()?.albumUri; return !!u && this.client.canDownload(u); },
      privateSession: { get: () => this.client.privateSession(), toggle: () => void this.client.setPrivate(!this.client.privateSession()) },
      logout: () => void confirmDialog(t("acc.logout"), t("acc.logoutAsk"), true).then((ok) => { if (ok) this.client.logout(); }),
      settingsSections: () => SETTINGS_GROUPS.map((g) => ({ value: g, label: this.groupName(g) })),
      focusSearch: () => { document.querySelector<HTMLElement>(".ob-search-in")?.focus(); },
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
    if (this._state === "preparing" || this._state === "initializing" || this._state === "ready") return;
    if (this.scope.isDisposed) return;

    this.setState("preparing");

    if (this.requireCss && !isCssReady()) {
      this.waitForCssReady(
        () => this.beginInitializing(),
        () => {
          this.profiler.recordModule("css-readiness", "failed", this.cssTimeoutMs, new Error("Obsidian CSS did not become ready before timeout"));
          this.setState("failed");
        },
      );
      return;
    }

    this.beginInitializing();
  }

  private waitForCssReady(onReady: () => void, onTimeout: () => void): void {
    let settled = false;
    let cancelFrame = () => {};
    let mo: MutationObserver | null = null;
    let timerId = this.scope.timeout(() => {
      if (settled || this.scope.isDisposed) return;
      settled = true;
      timerId = 0;
      cleanup();
      onTimeout();
    }, this.cssTimeoutMs);

    const cleanup = () => {
      cancelFrame();
      mo?.disconnect();
      mo = null;
      if (timerId) {
        clearTimeout(timerId);
        timerId = 0;
      }
    };

    const check = () => {
      if (settled || this.scope.isDisposed) return;
      if (isCssReady()) {
        settled = true;
        cleanup();
        onReady();
        return;
      }
      cancelFrame();
      cancelFrame = nextFrame(check);
    };

    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      mo = new MutationObserver(check);
      if (document.head) mo.observe(document.head, { childList: true });
      if (document.body) mo.observe(document.body, { childList: true });
    }
    this.scope.add(() => {
      settled = true;
      cleanup();
    });
    check();
  }

  private beginInitializing(): void {
    if (this.scope.isDisposed || this._state === "disposing") return;
    this.setState("initializing");

    const cfg = this.store.get();
    setLocale(detectLocale(cfg.language, this.platform.spotifyLocale(), typeof navigator !== "undefined" ? navigator.language : null));
    this.profiler.setEnabled(cfg.profiling);

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      this.theme.setSystemLight(mq.matches);
      const onMq = (e: MediaQueryListEvent) => {
        this.theme.setSystemLight(e.matches);
        if (this.store.get().appearanceMode === "system" || this.store.get().themeRules.some((r) => r.on && r.when === "system")) this.theme.apply(this.store.get());
      };
      mq.addEventListener?.("change", onMq);
      this.scope.add(() => mq.removeEventListener?.("change", onMq));
    }

    // Phase 1 (sync): essential theme, layout, platform, navigation & playback dock
    this.bootModule("theme", () => this.theme.applyNow(cfg));
    this.bootModule("layout", () => this.layout.init());
    this.bootModule("platform", () => this.platform.connect());
    // Route kind as a root attribute lets CSS scope page styles without expensive :has() selectors on a live list.
    const setRoute = (p: string) => document.documentElement.setAttribute("data-ob-route", p.split("/").filter(Boolean).find((x) => !/^intl-/.test(x)) ?? "home");
    setRoute(this.platform.route());
    this.scope.add(this.platform.events.on("route", setRoute));
    this.bootModule("chrome", () => this.chrome.init());
    this.bootModule("video", () => { this.video.init(); this.scope.add(this.video.events.on("failed", () => this.platform.notify(t("video.failed"), true)));
      this.scope.add(this.video.events.on("remote", () => this.platform.notify(t("video.remote"))));
      this.scope.add(this.video.events.on("shown", () => { if (this.store.get().video.openCinematic && !this.cinematic.isOpen) this.cinematic.open(); }));
    });
    this.bootModule("dock", () => this.dock.init());
    this.bootModule("keys", () => this.keys.init());

    // Phase 2 (cooperative, cancellable slices): split non-critical modules across frames
    // so initial paint & Marketplace theme switching never block the main thread in one long task.
    const slices: Array<() => void> = [
      () => {
        this.bootModule("history", () => this.history.init());
        this.bootModule("pages", () => this.pages.init());
        this.bootModule("client", () => this.client.init());
        this.bootModule("topbar", () => this.topbar.init());
        this.bootModule("tips", () => this.tips.init());
        this.bootModule("titlebar", () => this.titlebar.init());
        this.bootModule("windowControls", () => this.windowControls.init());
        this.bootModule("toasts", () => this.toasts.init());
      },
      () => {
        this.bootModule("sidebar", () => this.sidebar.init());
        this.bootModule("searchbox", () => { this.searchBox = new SearchBox(this.searchDeps); this.searchBox.init(); });
        this.bootModule("library", () => { this.library = new LibraryPanel({ platform: this.platform, store: this.store, client: this.client, history: this.history, rail: () => this.layout.railNow() }); this.library.init(); });
        this.bootModule("libtabs", () => this.libTabs.init());
      },
      () => {
        this.bootModule("center", () => this.center.init());
      },
      () => {
        this.bootModule("home", () => this.home.init());
      },
    ];

    if (typeof requestAnimationFrame === "function") {
      let idx = 0;
      let cancel = () => {};
      const runNext = (framed: boolean) => {
        if (this.scope.isDisposed || this._state === "disposing") return;
        const fn = slices[idx++];
        if (fn) {
          fn();
          if (idx < slices.length) {
            if (framed) cancel = nextFrame(runNext);
            else runNext(false); // nobody is watching and timers are slowed to one a second: finish now
          } else if (!this.scope.isDisposed && this._state === "initializing") {
            this.setState("ready");
          }
        }
      };
      cancel = nextFrame(runNext);
      this.scope.add(() => cancel());
    } else {
      for (const fn of slices) {
        if (this.scope.isDisposed) return;
        fn();
      }
      if (!this.scope.isDisposed && this._state === "initializing") {
        this.setState("ready");
      }
    }

    this.watchMarketplaceTeardown();

    // once per start, late enough not to slow it down; a failed check stays silent (Diagnostics shows the reason)
    this.scope.timeout(() => {
      this.confirmUpdate();
      void checkForUpdates().then((r) => {
        if (r.status === "error" || !r.latest || this.scope.isDisposed || !updatePending(r.latest.version, VERSION, stylesheetVersion())) return;
        this.topbar.setUpdate(r.latest); this.platform.notify(t("update_available", { v: r.latest.version }));
      });
    }, 10_000);

    this.scope.add(this.store.events.on("change", ({ next, keys }) => {
      if (keys.includes("keys")) this.keys.refresh();
      if (keys.includes("topbar")) this.chrome.refreshLabels();
      if (keys.includes("language")) this.applyLocale(next.language);
      if (keys.includes("profiling")) this.profiler.setEnabled(next.profiling);
      if (keys.some((k) => !NOT_VISUAL.has(k))) this.profiler.measure("theme.apply", () => this.theme.apply(next));
      if (keys.some((k) => ["preset", "dynamicAccent", "ambientArtwork", "cine", "performanceMode", "themeRules", "themeExtras"].includes(k))) syncColor(this.platform.snapshot().track?.image);
    }));

    this.watchSpotifyLocale();

    // A picture that cannot be loaded leaves its plain surface, not the browser's broken icon, and is asked for again when the network is back.
    const picture = (e: Event) => { const i = e.target as HTMLImageElement; if (i?.tagName === "IMG" && i.closest("[class^='ob-'], [class^='oh-']")) i.classList.toggle("ob-broken", e.type === "error"); };
    this.scope.on(document, "error", picture, true);
    this.scope.on(document, "load", picture, true);

    let offline = false;
    this.scope.add(this.platform.events.on("online", (up) => {
      if (up === !offline) return;
      offline = !up;
      if (up) for (const i of document.querySelectorAll<HTMLImageElement>("img.ob-broken")) i.src = i.src;
      this.platform.notify(t(up ? "sync_online" : "sync_offline"), !up);
    }));
    const syncColor = (img?: string) => {
      if (!img && !this.theme.hasDynamicColor) return;
      this.theme.extractArtworkColor(img ?? "", this.store.get(), () => this.theme.apply(this.store.get()));
    };
    this.scope.add(this.platform.events.on("song", (s) => syncColor(s.track?.image)));
    this.scope.add(this.platform.events.on("playpause", () => this.themeContext()));
    this.scope.add(this.platform.events.on("route", () => this.themeContext()));
    if (typeof MutationObserver !== "undefined") { const mo = new MutationObserver(() => this.themeContext()); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }); this.scope.add(() => mo.disconnect()); }
    this.themeContext();
    // right after a start Spotify names the track a second or two late, and not always with an event
    let looks = 0, wait: ReturnType<typeof setTimeout> | undefined;
    const first = () => { const img = this.platform.snapshot().track?.image; if (img) syncColor(img); else if (++looks < 60) wait = setTimeout(first, 500); };
    this.scope.add(() => clearTimeout(wait));
    first();

    this.scope.interval(() => {
      if (this.store.get().appearanceMode === "daynight" || this.store.get().themeRules.some((r) => r.on && r.when === "hours")) this.theme.apply(this.store.get());
    }, 60_000);

    this.scope.on(document, "keydown", (e) => {
      if (e.key === "Escape") {
        if (this.palette.isOpen) return this.palette.close();
        if (this.cinematic.isOpen) return; // it has its own steps: editor, quick settings, then the view
        if (this.activeWs) return this.closeWorkspace();
      }
    });

    if (typeof window !== "undefined") {
      this.scope.on(window, "beforeunload", () => this.dispose());
    }
  }

  /**
   * When running inside Spicetify Marketplace, watch for Marketplace removing or replacing
   * style.marketplaceCSS.marketplaceUserCSS (theme switch or uninstall) and cleanly dispose Obsidian.
   */
  /** Says that an update took effect only once both the running code and the stylesheet are the new version. */
  private confirmUpdate(): void {
    const css = stylesheetVersion();
    if (css !== null && css !== VERSION) return;
    try {
      const before = localStorage.getItem("obsidian:installed-version");
      if (before && before !== VERSION) this.platform.notify(t("update_done", { v: VERSION }));
      localStorage.setItem("obsidian:installed-version", VERSION);
    } catch { /* storage unavailable: nothing to confirm */ }
  }

  private watchMarketplaceTeardown(): void {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const mpStyle = document.querySelector("style.marketplaceCSS.marketplaceUserCSS");
    if (!mpStyle || !document.body) return;
    const mo = new MutationObserver(() => {
      if (this.scope.isDisposed) return;
      const cur = document.querySelector("style.marketplaceCSS.marketplaceUserCSS");
      if (!cur || !isCssReady()) {
        mo.disconnect();
        this.dispose();
      }
    });
    mo.observe(document.body, { childList: true });
    this.scope.add(() => mo.disconnect());
  }

  toggleWorkspace(id: WorkspaceId): void {
    if (this.activeWs === id) this.closeWorkspace();
    else this.openWorkspace(id);
  }

  openWorkspace(id: WorkspaceId, category?: string): void {
    this.closeWorkspace();
    const host = q("mainView") ?? document.body;
    this.activeWs = id;
    this.home.setCovered(true);
    this.sidebar.notifyWorkspace();
    this.themeContext();
    let ws: { el: HTMLElement; dispose(): void } | null = null;
    this.profiler.measure(`open.${id}`, () => {
      if (id === "settings") {
        ws = mountSettingsWorkspace(host, {
          store: this.store,
          platform: this.platform,
          history: this.history,
          theme: this.theme,
          profiler: this.profiler,
          timer: this.timer,
          layout: this.layout,
          registry: this.actions,
          keys: this.keys,
          client: this.client,
          openDownloads: () => this.openWorkspace("downloads"),
          initialCategory: category,
          onClose: () => this.closeWorkspace(),
          openHistory: () => this.openWorkspace("history"),
          openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        });
      } else if (id === "downloads") {
        ws = mountDownloads(host, { platform: this.platform, store: this.store, client: this.client, onClose: () => this.closeWorkspace(), openSettings: (cat) => this.openWorkspace("settings", cat) });
      } else {
        ws = mountInsightsWorkspace(host, {
          history: this.history,
          platform: this.platform,
          store: this.store,
          onClose: () => this.closeWorkspace(),
          openSettings: (cat) => this.openWorkspace("settings", cat),
          initialTab: id === "history" ? "history" : undefined,
        });
      }
      if (ws) { this.wsEl = ws.el; this.wsDispose = ws.dispose; }
    });
  }

  closeWorkspace(): void {
    if (!this.activeWs) return;
    this.wsDispose?.();
    this.wsDispose = null;
    this.wsEl?.remove();
    this.wsEl = null;
    this.activeWs = null;
    this.home.setCovered(false);
    this.sidebar.notifyWorkspace();
    this.themeContext();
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
      windowControls: this.windowControls.report(),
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
    this.topbar.sync();
    this.dock.refreshLabels();
    this.center.refreshLabels();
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
    if (this._state === "disposing" || (this._state === "idle" && this.scope.isDisposed)) return;
    this.setState("disposing");
    // One broken module must never leave the rest of Obsidian behind in Spotify's DOM.
    const parts: [string, () => void][] = [
      ["layers", () => closeLayers()],
      ["workspace", () => this.closeWorkspace()],
      ...([
        ["pages", this.pages], ["library", this.library], ["searchbox", this.searchBox], ["home", this.home], ["palette", this.palette], ["cinematic", this.cinematic], ["center", this.center], ["keys", this.keys], ["tips", this.tips], ["topbar", this.topbar], ["video", this.video], ["client", this.client], ["mini", this.mini], ["dock", this.dock],
        ["libtabs", this.libTabs], ["windowControls", this.windowControls], ["titlebar", this.titlebar], ["toasts", this.toasts], ["sidebar", this.sidebar], ["chrome", this.chrome], ["layout", this.layout],
        ["focus", this.focus], ["timer", this.timer], ["history", this.history],
      ] as [string, { dispose(): void }][]).filter(([, m]) => m).map(([n, m]) => [n, () => m.dispose()] as [string, () => void]),
      ["platform", () => this.platform.disconnect()],
      ["theme", () => this.theme.dispose()],
      ["profiler", () => this.profiler.dispose()],
      ["store", () => this.store.flush()],
    ];
    for (const [name, fn] of parts) {
      try { fn(); } catch (err) { console.warn(`[Obsidian] ${name} did not dispose cleanly`, err); }
    }
    this.scope.dispose();
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      const attrs = [...(root.attributes ?? [])]
        .map((a) => (typeof a === "object" && a && "name" in a ? a.name : Array.isArray(a) ? a[0] : ""))
        .filter((n): n is string => typeof n === "string" && n.startsWith("data-ob-"));
      for (const a of attrs) root.removeAttribute(a);
      for (const a of ["data-ob-route", "data-ob-center-active", "data-ob-home-mode"]) root.removeAttribute(a);
    }
    this.setState("idle");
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
      state: () => app.state,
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
