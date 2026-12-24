/**
 * Home header controller: greeting, date/time line and contextual message.
 * Updates its own three elements in place (no dashboard re-render). All data comes from the shared local services;
 * nothing leaves the machine.
 */
import { h, setText } from "../core/dom.ts";
import { homePaused } from "../dashboard/modules/shared.ts";
import type { Scope } from "../core/lifecycle.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { ContextClock, VariantPicker, atmosphereOf, buildContextMessage, buildGreeting, seasonOf, type ContextInput } from "./context.ts";

export class HomeHeader {
  readonly titleEl = h("h1", { className: "oh-home-title" });
  readonly summaryEl = h("p", { className: "oh-home-summary" });
  /** One picker + name cache per session: re-rendering Home never changes the chosen greeting variant. */
  private static sessionPicker = new VariantPicker(Math.random().toString(36).slice(2));
  private static nameCache = "";
  private get picker(): VariantPicker { return HomeHeader.sessionPicker; }
  private get spotifyName(): string { return HomeHeader.nameCache; }
  private set spotifyName(v: string) { HomeHeader.nameCache = v; }
  private slow: { streak: number | null; longest: number | null; daysInactive: number | null; topArtist: string | null } = { streak: null, longest: null, daysInactive: null, topArtist: null };
  private todayMs: number | null = null;
  private seq = 0;
  private lastData = 0;
  private clock: ContextClock | null = null;
  private disposed = false;
  readonly stats = { refreshes: 0, dataLoads: 0 };

  private deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore };
  private root: HTMLElement;
  private scope: Scope;
  private now: () => number;

  constructor(deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore }, root: HTMLElement, scope: Scope, now: () => number = Date.now) {
    this.deps = deps;
    this.root = root;
    this.scope = scope;
    this.now = now;
  }

  start(): void {
    this.refresh();
    void this.deps.platform.userName().then((n) => { if (!this.disposed && n) { this.spotifyName = n; this.refresh(); } });
    void this.loadSlow().then(() => this.refreshMessage());
    const bump = () => { if (!homePaused()) this.refreshMessage(); };
    if (typeof document !== "undefined") this.scope.on(document, "oh-resume", () => this.refreshMessage());
    this.scope.add(this.deps.platform.events.on("song", bump)); // "changed" follows once the finished listen is stored
    this.scope.add(this.deps.platform.events.on("playpause", bump));
    this.scope.add(this.deps.history.events.on("changed", () => { void this.loadSlow().then(bump); }));
    this.scope.add(this.deps.history.events.on("live", () => {
      if (this.now() - this.lastData < 15_000 || (typeof document !== "undefined" && document.hidden)) return;
      bump();
    }));
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => {
      if (keys.some((k) => ["homePersonalization", "dashboardHeader", "language"].includes(k))) this.refresh();
    }));
    this.clock = new ContextClock({ onChange: () => { void this.loadSlow().then(() => this.refresh()); }, clock: this.now });
    this.clock.start();
  }

  private prefs() { return this.deps.store.get().homePersonalization; }
  private tz(): string { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ""; } }

  /** Greeting + atmosphere (synchronous), then the contextual message. Date and clock live in optional modules, not here. */
  refresh(): void {
    if (this.disposed) return;
    this.stats.refreshes++;
    const d = new Date(this.now());
    const p = this.prefs();
    const hd = this.deps.store.get().dashboardHeader;
    this.titleEl.hidden = hd.hidden || !hd.showGreeting;
    this.summaryEl.hidden = hd.hidden || !hd.showMessage;
    setText(this.titleEl, buildGreeting({ now: d, prefs: hd.showName ? p : { ...p, displayName: "" }, spotifyName: hd.showName ? this.spotifyName : "", picker: this.picker }));
    this.root.setAttribute("data-atmosphere", p.atmosphere ? atmosphereOf(d.getHours()) : "off");
    const season = p.atmosphere && p.seasonal ? seasonOf(d, this.tz()) : null;
    if (season) this.root.setAttribute("data-season", season.season); else this.root.removeAttribute("data-season");
    this.refreshMessage();
  }

  private input(): ContextInput {
    const snap = this.deps.platform.snapshot(), { showStreak, showName } = this.deps.store.get().dashboardHeader;
    return {
      now: new Date(this.now()),
      timeZone: this.tz(),
      name: !showName ? "" : (this.prefs().displayName.trim() || this.spotifyName).trim(),
      hasTrack: !!snap.track,
      playing: snap.track ? !snap.isPaused : null,
      trackTitle: snap.track?.title ?? "",
      todayMs: this.todayMs,
      streak: showStreak ? this.slow.streak : null,
      longestStreak: showStreak ? this.slow.longest : null,
      topArtistWeek: this.slow.topArtist,
      daysInactive: this.slow.daysInactive,
    };
  }

  private async refreshToday(): Promise<void> {
    if (!this.deps.store.get().historyEnabled) { this.todayMs = null; return; }
    try {
      const a = await this.deps.history.getAnalytics("today", { includeComparison: false });
      this.todayMs = a.overview.totalListenedMs;
    } catch { this.todayMs = null; }
  }

  /** Streak, inactivity and weekly favourite: only recomputed when history actually changed (cached by the service). */
  private async loadSlow(): Promise<void> {
    if (!this.deps.store.get().historyEnabled) { this.slow = { streak: null, longest: null, daysInactive: null, topArtist: null }; return; }
    const my = ++this.seq;
    try {
      this.stats.dataLoads++;
      const [hs, week] = await Promise.all([
        this.deps.history.getHeaderStats(),
        this.deps.history.getRankings("7d", "artist", "listenedMs", 1),
      ]);
      if (my !== this.seq || this.disposed) return;
      this.slow = {
        streak: hs.hasHistory ? hs.currentStreak : null,
        longest: hs.hasHistory ? hs.longestStreak : null,
        daysInactive: hs.lastActiveTs !== null ? Math.max(0, Math.floor((this.now() - hs.lastActiveTs) / 86_400_000)) : null,
        topArtist: week[0]?.name ?? null,
      };
    } catch { /* keep previous values */ }
  }

  private refreshMessage(): void {
    if (this.disposed) return;
    this.lastData = this.now();
    void this.refreshToday().then(() => {
      if (this.disposed) return;
      const m = buildContextMessage(this.input(), this.prefs());
      setText(this.summaryEl, m?.text ?? "");
    });
  }

  dispose(): void {
    this.disposed = true;
    this.clock?.dispose();
    this.clock = null;
  }
}
