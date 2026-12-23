/**
 * Obsidian sections of the Now Playing panel (track stats, artist stats, recent tracks by the artist, session, activity).
 * Uses the shared HistoryService (no tracker of its own): persisted listens + the live session, refreshed on "changed" and,
 * at most every 5 s, on "live". Missing data is shown as missing ("—" / an explanatory line), never as zero.
 */
import { h, replace } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { fmtDuration } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { EntityStats, HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { Track } from "../platform/track.ts";
import type { ConfigStore } from "../state/store.ts";
import type { NpSection, NpSectionId } from "../state/config.ts";

export class NowPlayingInsights {
  readonly el: HTMLElement;
  private scope = new Scope("np-insights");
  private bodies = new Map<NpSectionId, HTMLElement>();
  private seq = 0;
  private last = 0;
  private disposed = false;
  private deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore };
  private track: Track;
  readonly stats = { loads: 0 };

  constructor(deps: { platform: SpotifyPlatform; history: HistoryService; store: ConfigStore }, track: Track) {
    this.deps = deps;
    this.track = track;
    this.el = h("div", { class: "ob-npx", "aria-label": t("np.title") });
    this.render();
  }

  start(): void {
    void this.load();
    this.scope.add(this.deps.history.events.on("changed", () => void this.load()));
    this.scope.add(this.deps.history.events.on("live", () => { if (Date.now() - this.last > 10_000 && !document.hidden && this.el.isConnected) void this.load(); }));
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => { if (keys.includes("nowPlayingSections") && !this.disposed) { this.render(); void this.load(); } }));
  }

  private sections(): NpSection[] { return this.deps.store.get().nowPlayingSections.filter((s) => s.enabled); }

  private titleOf(id: NpSectionId): string { return t(`np.s.${id}`); }

  private render(): void {
    this.bodies.clear();
    const secs = this.sections();
    replace(this.el, ...secs.map((s) => {
      const body = h("div", { class: "ob-npx-body" });
      this.bodies.set(s.id, body);
      const sec = h("section", { class: `ob-npx-sec${s.collapsed ? " is-collapsed" : ""}` });
      const head = h("button", { type: "button", class: "ob-npx-head", "aria-expanded": String(!s.collapsed), onClick: () => {
        const collapsed = !sec.classList.contains("is-collapsed");
        sec.classList.toggle("is-collapsed", collapsed);
        head.setAttribute("aria-expanded", String(!collapsed));
        this.deps.store.update({ nowPlayingSections: this.deps.store.get().nowPlayingSections.map((x) => (x.id === s.id ? { ...x, collapsed } : x)) });
      } }, h("span", {}, this.titleOf(s.id)), icon("chevronRight", { size: 16 }));
      sec.append(head, body);
      return sec;
    }));
    this.el.hidden = secs.length === 0;
  }

  private row(label: string, value: string): HTMLElement {
    return h("div", { class: "ob-npx-row" }, h("span", {}, label), h("strong", {}, value));
  }

  private note(text: string): HTMLElement { return h("p", { class: "ob-npx-note" }, text); }

  private dateFmt = () => new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" });

  private entityRows(s: EntityStats): HTMLElement[] {
    const f = this.dateFmt();
    return [
      this.row(t("np.plays"), new Intl.NumberFormat(locale()).format(s.qualifiedPlays)),
      this.row(t("np.time"), fmtDuration(s.totalMs)),
      this.row(t("np.first"), s.firstTs ? f.format(new Date(s.firstTs)) : "—"),
      this.row(t("np.last"), s.lastTs ? f.format(new Date(s.lastTs)) : "—"),
    ];
  }

  async load(): Promise<void> {
    if (this.disposed) return;
    const my = ++this.seq;
    this.last = Date.now();
    this.stats.loads++;
    const H = this.deps.history;
    const histOn = this.deps.store.get().historyEnabled;
    const artist = this.track.artists[0]?.name ?? "";
    const set = (id: NpSectionId, nodes: HTMLElement[]) => { if (my === this.seq && !this.disposed) { const b = this.bodies.get(id); if (b) replace(b, ...nodes); } };
    if (!histOn) {
      for (const id of this.bodies.keys()) set(id, [this.note(t("np.historyOff"))]);
      return;
    }
    const jobs: Promise<void>[] = [];
    if (this.bodies.has("track")) jobs.push(H.getTrackStats(this.track.uri).then((s) => set("track", !s ? [this.note(t("np.unavailable"))] : s.listens === 0 ? [this.note(t("np.notPlayed"))] : this.entityRows(s))).catch(() => set("track", [this.note(t("np.unavailable"))])));
    if (this.bodies.has("artist")) jobs.push(H.getArtistStats(artist).then((s) => {
      if (!s) return set("artist", [this.note(t("np.unavailable"))]);
      if (s.listens === 0) return set("artist", [this.note(t("np.artistNone", { artist }))]);
      const rank = s.rank !== null ? t("np.rank", { rank: s.rank, total: s.ofArtists }) : t("np.rankNone");
      set("artist", [h("p", { class: "ob-npx-sub" }, artist), ...this.entityRows(s), this.row(t("np.rankLabel"), rank), this.row(t("np.rankTime"), fmtDuration(s.periodMs))]);
    }).catch(() => set("artist", [this.note(t("np.unavailable"))])));
    if (this.bodies.has("artistTracks")) jobs.push(H.getRecentByArtist(artist, 5).then((list) => {
      if (!list.length) return set("artistTracks", [this.note(t("np.noRecent"))]);
      set("artistTracks", list.map((x) => h("button", { type: "button", class: "ob-npx-track", onClick: () => this.deps.platform.play(x.uri) },
        h("span", { class: "ob-npx-track-title" }, x.title), h("span", { class: "ob-npx-track-meta" }, `${new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(new Date(x.lastTs))} · ${tp("home.unit.plays", x.plays)}`))));
    }).catch(() => set("artistTracks", [this.note(t("np.unavailable"))])));
    if (this.bodies.has("session")) jobs.push(H.getSessionStats().then((s) => set("session", !s ? [this.note(t("np.noSession"))] : [
      this.row(t("np.sessionStart"), new Intl.DateTimeFormat(locale(), { timeStyle: "short" }).format(new Date(s.startTs))),
      this.row(t("np.sessionTracks"), tp("home.unit.tracks", s.tracks)), this.row(t("np.time"), fmtDuration(s.listenedMs)),
    ])).catch(() => set("session", [this.note(t("np.unavailable"))])));
    if (this.bodies.has("activity")) jobs.push(Promise.all([H.getAnalytics("today", { includeComparison: false }), H.getAnalytics("7d", { includeComparison: false })]).then(([d, w]) => set("activity", [
      this.row(t("np.today"), `${fmtDuration(d.overview.totalListenedMs)} · ${tp("home.unit.plays", d.overview.qualifiedPlays)}`),
      this.row(t("np.week"), `${fmtDuration(w.overview.totalListenedMs)} · ${tp("home.unit.plays", w.overview.qualifiedPlays)}`),
    ])).catch(() => set("activity", [this.note(t("np.unavailable"))])));
    await Promise.all(jobs);
  }

  dispose(): void {
    this.disposed = true;
    this.scope.dispose();
    this.el.remove();
  }
}
