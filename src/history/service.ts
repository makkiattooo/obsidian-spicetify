/**
 * Listening History service: connects SpotifyPlatform + ListenTracker + HistoryDB,
 * persists pending session across crashes/restarts, enforces retention, maintains
 * cached TrackSignals and memoized FullAnalytics queries.
 */
import { Emitter, Scope } from "../core/lifecycle.ts";
import type { SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { HistoryDB, type StorageStats } from "./db.ts";
import {
  hashAccountId,
  ListenTracker,
  type ListenEvent,
  type PendingSession,
  type TrackInfo,
} from "./tracker.ts";
import {
  computeAnalytics,
  previousWindow,
  resolveTimeRange,
  filterKey,
  matchesFilter,
  type AnalyticsFilter,
  type FullAnalytics,
  type TimeRangePreset,
} from "./analytics.ts";
import { trackSignals } from "./utils.ts";
import { AnalyticsWorker } from "./workerClient.ts";
import { applyEventToEntities, rankEntities, type EntityAgg, type EntityKind } from "./aggregates.ts";
import { computeStreaks } from "./analytics.ts";
import { isQualifiedPlay, toDayKey } from "./tracker.ts";
import type { RankedItem } from "./analytics.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

const PENDING_KEY = "obsidian:history:pending";
const SESSION_KEY = "obsidian:history:session"; // id and end of the last listen, so a restart continues the sitting
const mono = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export interface EntityStats { listens: number; qualifiedPlays: number; totalMs: number; firstTs: number | null; lastTs: number | null }
export interface SessionStats { startTs: number; tracks: number; listenedMs: number; live: boolean }

export class HistoryService {
  readonly db: HistoryDB;
  readonly tracker: ListenTracker;
  readonly events = new Emitter<{ recorded: ListenEvent; changed: void; live: void }>();
  /** Persisted events per resolved window (survives live ticks; dropped when the DB changes or the day rolls over). */
  private baseCache = new Map<string, Promise<{ events: ListenEvent[]; prev?: ListenEvent[]; tracks?: Set<string>; artists?: Set<string> }>>();
  /** Finished events whose IndexedDB write has not completed yet: bridges the gap so listening time never dips. */
  private inflight = new Map<string, ListenEvent>();
  private earliestTs: number | null | undefined;
  /** Last computed result per window: lets expensive windows skip live-only recomputation (adaptive throttle). */
  private lastByBase = new Map<string, { at: number; ms: number; data: FullAnalytics; inflightSig: string }>();
  /** The last 90 days by id, shared by the per-artist and per-hour lookups. A new listen is added to it, so a track change never re-reads the history. */
  private recent: { at: number; events: Promise<Map<string, ListenEvent>> } | null = null;
  private lastLiveEmit = 0;
  readonly worker = new AnalyticsWorker();
  /** Cancels the previous in-flight worker computation of the same window when a newer one is requested. */
  private inFlightWorker = new Map<string, () => void>();
  readonly stats = { dbQueries: 0, cacheHits: 0, cacheMisses: 0, computeMs: 0, computes: 0, liveEmits: 0, workerRuns: 0, workerFallbacks: 0, deviceSwitches: 0 };
  private signalsCache: Map<string, TrackSignals & { firstPlayed: number }> | null = null;
  private analyticsCache = new Map<string, { ts: number; data: FullAnalytics }>();
  private accountHash = "default";
  private scope = new Scope("history-service");

  private platform: SpotifyPlatform;
  private store: ConfigStore;

  constructor(platform: SpotifyPlatform, store: ConfigStore, db?: HistoryDB) {
    this.platform = platform;
    this.store = store;
    this.db = db ?? new HistoryDB();
    this.tracker = new ListenTracker((ev) => this.onEvent(ev));
  }

  get currentAccountHash(): string {
    return this.accountHash;
  }

  init(): void {
    // Derive non-PII account hash for multi-account separation
    const rawUser = this.platform.accountIdentifier?.() ?? "";
    this.accountHash = hashAccountId(rawUser);
    this.tracker.setAccountHash(this.accountHash);

    // Recover any interrupted session from before Spotify closed/crashed
    try {
      const raw = globalThis.localStorage?.getItem(PENDING_KEY);
      if (raw) {
        const p = JSON.parse(raw) as PendingSession;
        if (p?.info?.uri) {
          this.tracker.restore(p);
          this.tracker.finish("interrupted", Date.now());
        }
        globalThis.localStorage?.removeItem(PENDING_KEY);
      }
    } catch {
      /* ignore corrupt pending session */
    }
    try {
      const last = JSON.parse(globalThis.localStorage?.getItem(SESSION_KEY) || "null");
      if (Array.isArray(last)) this.tracker.resume(String(last[0]), Number(last[1]));
    } catch {
      /* ignore */
    }

    const syncTrack = (snap: PlayerSnapshot) => {
      if (!this.store.get().historyEnabled) return;
      if (!snap.track) {
        this.tracker.finish("stopped", Date.now());
        return;
      }
      const info: TrackInfo = {
        uri: snap.track.uri,
        trackId: snap.track.id,
        title: snap.track.title,
        artists: snap.track.artists,
        album: snap.track.album,
        albumUri: snap.track.albumUri,
        contextUri: snap.contextUri,
        durationMs: snap.track.durationMs || this.platform.duration(),
        kind: snap.track.isEpisode ? "episode" : snap.track.isLocal ? "local" : "music",
      };
      const dev = this.platform.connectDevice?.() ?? null;
      deviceKey = dev?.id ?? null;
      if (dev) { info.device = dev.local ? "local" : "remote"; info.deviceName = dev.name; }
      this.tracker.start(info, this.platform.progress(), !snap.isPaused, Date.now(), mono());
      this.savePending();
    };

    // Connect: when playback moves to another device mid-track, close the listen on the old device (reason
    // "devicechange") and open a new one on the new device. Clocks are split at the switch, so the same seconds
    // are never counted twice and seconds played elsewhere are not attributed to this device.
    let deviceKey: string | null = null;
    const checkDevice = (progressMs: number) => {
      const dev = this.platform.connectDevice?.() ?? null;
      if (!dev || dev.id === deviceKey) return;
      deviceKey = dev.id;
      const p = this.tracker.pending;
      if (!p) return;
      const info = { ...p.info, device: dev.local ? "local" as const : "remote" as const, deviceName: dev.name };
      const playing = p.playing;
      this.tracker.finish("devicechange", Date.now());
      this.tracker.start(info, progressMs, playing, Date.now(), mono());
      this.stats.deviceSwitches++;
      this.savePending();
    };

    this.scope.add(this.platform.events.on("song", syncTrack));
    this.scope.add(
      this.platform.events.on("playpause", (snap) => {
        if (!this.store.get().historyEnabled) return;
        if (!this.tracker.pending && snap.track) syncTrack(snap);
        else this.tracker.playState(!snap.isPaused, this.platform.progress(), Date.now(), mono());
        this.savePending();
      }),
    );
    this.scope.add(
      this.platform.events.on("progress", (ms) => {
        if (!this.store.get().historyEnabled) return;
        checkDevice(ms);
        this.tracker.progress(ms, Date.now(), mono());
        this.emitLive();
      }),
    );

    // Observe initial track if already playing
    const initial = this.platform.snapshot();
    if (initial.track && this.store.get().historyEnabled) syncTrack(initial);

    // Non-blocking startup maintenance: rebuild aggregates if migrated from v1, and prune retention
    if (this.db.supported) {
      this.db
        .getMeta<{ aggregatesDirty?: boolean }>("schema")
        .then((meta) => {
          if (meta?.aggregatesDirty) return this.db.rebuildAggregates().then(() => {});
        })
        .catch(() => {});

      const ret = this.store.get().historyRetentionDays;
      if (ret > 0) {
        this.db.deleteBefore(Date.now() - ret * 86_400_000).catch(() => {});
      }
    }
  }

  /** At most one "live" notification per second while a track is actually playing. */
  private emitLive(): void {
    const p = this.tracker.pending;
    if (!p?.playing) return;
    const now = Date.now();
    if (now - this.lastLiveEmit < 1000) return;
    this.lastLiveEmit = now;
    this.stats.liveEmits++;
    this.events.emit("live", undefined);
  }

  /** Current in-progress listen (not yet persisted), for "currently listening" indicators. */
  liveSession(): { uri: string; title: string; listenedMs: number; playing: boolean } | null {
    const p = this.tracker.pending;
    return p ? { uri: p.info.uri, title: p.info.title, listenedMs: Math.round(p.listenedMs), playing: p.playing } : null;
  }

  private savePending(): void {
    try {
      const p = this.tracker.pending;
      if (p) globalThis.localStorage?.setItem(PENDING_KEY, JSON.stringify(p));
      else globalThis.localStorage?.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
  }

  private onEvent(ev: ListenEvent): void {
    try { globalThis.localStorage?.setItem(SESSION_KEY, JSON.stringify([ev.sessionId, ev.endTs])); } catch { /* storage unavailable */ }
    this.savePending();
    this.analyticsCache.clear();
    this.baseCache.clear();
    this.lastByBase.clear();
    this.recent?.events.then((m) => m.set(ev.id, ev), () => undefined);
    this.inflight.set(ev.id, ev);
    this.worker.invalidate();
    if (this.signalsCache) {
      const s = this.signalsCache.get(ev.uri) ?? { plays: 0, completed: 0, skips: 0, listenedMs: 0, lastPlayed: null, firstPlayed: ev.endTs };
      s.plays++;
      if (ev.completed) s.completed++;
      if (ev.skipped) s.skips++;
      s.listenedMs += ev.listenedMs;
      s.lastPlayed = Math.max(s.lastPlayed ?? 0, ev.endTs);
      this.signalsCache.set(ev.uri, s);
    }
    if (this.db.supported) {
      this.db
        .put([ev])
        .catch((e) => console.warn("[Obsidian] history put failed", e))
        .finally(() => {
          this.dayRows = null;
          this.baseCache.clear();
          this.lastByBase.clear();
          this.worker.invalidate();
          this.analyticsCache.clear();
          this.inflight.delete(ev.id);
        });
    } else this.inflight.delete(ev.id);
    this.dayRows = null;
    this.events.emit("recorded", ev);
    this.events.emit("changed", undefined);
  }

  async getSignals(): Promise<Map<string, TrackSignals & { firstPlayed: number }>> {
    if (this.signalsCache) return this.signalsCache;
    if (!this.db.supported) return new Map();
    const all = await this.db.query({ accountHash: this.accountHash });
    this.signalsCache = trackSignals(all);
    return this.signalsCache;
  }

  /**
   * Analytics = persisted events (cached per window) + finished-but-unwritten events + the live in-progress session.
   * Events are merged by id, so the same listen can never be counted twice (live → finished → persisted).
   * The computed result is memoised per second of live listening, so a 1 Hz UI tick costs one pass at most.
   */
  /** Analytics of a period. The streak always covers the whole history, whatever the period, so every view shows the same number. */
  async getAnalytics(
    preset: TimeRangePreset = "30d",
    opts: { custom?: { from: number; to: number }; sortBy?: "listenedMs" | "qualifiedPlays"; includeComparison?: boolean; filter?: AnalyticsFilter } = {},
  ): Promise<FullAnalytics> {
    const [data, hs] = await Promise.all([this.computeAnalytics(preset, opts), this.getHeaderStats().catch(() => null)]);
    if (hs) {
      data.records.currentStreak = hs.currentStreak;
      data.records.allTimeBest = hs.longestStreak;
    }
    return data;
  }

  private async computeAnalytics(
    preset: TimeRangePreset = "30d",
    opts: { custom?: { from: number; to: number }; sortBy?: "listenedMs" | "qualifiedPlays"; includeComparison?: boolean; filter?: AnalyticsFilter } = {},
  ): Promise<FullAnalytics> {
    const nowMs = Date.now();
    if (this.earliestTs === undefined && this.db.supported) this.earliestTs = await this.db.earliest();
    const win = resolveTimeRange(preset, nowMs, opts.custom, this.earliestTs ?? null);
    const withPrev = opts.includeComparison !== false;
    const baseKey = `${preset}:${win.from}:${win.to}:${withPrev}`, fk = filterKey(opts.filter);
    const live = this.store.get().historyEnabled ? this.tracker.preview(nowMs) : null;
    const liveSig = live ? `${live.id}:${Math.floor(live.listenedMs / 1000)}` : "-";
    const inflightSig = [...this.inflight.keys()].join(",");
    const cacheKey = `${baseKey}:${fk}:${opts.sortBy ?? "listenedMs"}:${liveSig}:${inflightSig}`;
    const hit = this.analyticsCache.get(cacheKey);
    if (hit) {
      this.stats.cacheHits++;
      return hit.data;
    }
    // Adaptive throttle: when a recomputation is expensive (huge histories), a live-only change reuses the last result
    // for ~20x its own compute time (max 30 s) instead of re-running a multi-hundred-millisecond pass every second.
    const memo = this.lastByBase.get(`${baseKey}:${fk}:${opts.sortBy ?? "listenedMs"}`);
    if (memo && memo.inflightSig === inflightSig && memo.ms > 40 && nowMs - memo.at < Math.min(30_000, memo.ms * 20)) {
      this.stats.cacheHits++;
      return memo.data;
    }
    this.stats.cacheMisses++;

    // Large windows are computed in the Web Worker (it reads IndexedDB itself and caches the window): the main thread
    // only posts a small request and receives the finished result. A newer request cancels the older one.
    if (this.worker.available() && this.db.supported && (await this.estimateEvents(toDayKey(win.from), toDayKey(win.to))) > HistoryService.FAST_PATH_EVENTS) {
      const wKey = `${baseKey}:${fk}:${opts.sortBy ?? "listenedMs"}`;
      this.inFlightWorker.get(wKey)?.();
      const extra = [...this.inflight.values(), ...(live ? [live] : [])].filter((e) => (e.accountHash ?? this.accountHash) === this.accountHash);
      const job = this.worker.run({ dbName: this.db.name, account: this.accountHash, preset, custom: opts.custom, sortBy: opts.sortBy, withPrev, extra, nowMs, filter: opts.filter, earliest: this.earliestTs ?? null });
      this.inFlightWorker.set(wKey, job.cancel);
      try {
        const data = await job.promise;
        this.stats.workerRuns++;
        this.analyticsCache.set(cacheKey, { ts: nowMs, data });
        this.lastByBase.set(wKey, { at: nowMs, ms: this.worker.stats.lastMs, data, inflightSig });
        return data;
      } catch (err) {
        if (err instanceof Error && /cancelled|disposed/.test(err.message)) throw err;
        this.stats.workerFallbacks++; // worker unusable: continue on the bounded main-thread path below
      } finally {
        if (this.inFlightWorker.get(wKey) === job.cancel) this.inFlightWorker.delete(wKey);
      }
    }

    // Concurrent refreshes of the same window share ONE database read (request de-duplication).
    let basePromise = this.baseCache.get(baseKey);
    if (!basePromise) {
      basePromise = (async () => {
        this.stats.dbQueries++;
        const events = this.db.supported ? await this.db.query({ from: win.from, to: win.to, accountHash: this.accountHash }) : [];
        let previousEvents: ListenEvent[] | undefined;
        if (withPrev) {
          const prev = previousWindow(win, nowMs);
          if (prev && this.db.supported) {
            this.stats.dbQueries++;
            previousEvents = await this.db.query({ from: prev.from, to: prev.to, accountHash: this.accountHash });
          }
        }
        const day = toDayKey(win.from), known = this.db.supported && this.earliestTs && this.earliestTs < win.from;
        const [tracks, artists] = known ? await Promise.all([this.db.entityIdsBefore(this.accountHash, "track", day), this.db.entityIdsBefore(this.accountHash, "artist", day)]) : [new Set<string>(), new Set<string>()];
        return { events, prev: previousEvents, tracks, artists };
      })();
      this.baseCache.set(baseKey, basePromise);
      basePromise.catch(() => this.baseCache.delete(baseKey));
      if (this.baseCache.size > 24) this.baseCache.delete(this.baseCache.keys().next().value as string);
    }
    const base = await basePromise;

    const merged = new Map<string, ListenEvent>();
    for (const e of base.events) merged.set(e.id, e);
    const extra = [...this.inflight.values(), ...(live ? [live] : [])];
    for (const e of extra) if (e.endTs >= win.from && e.startTs <= win.to && (e.accountHash ?? this.accountHash) === this.accountHash) merged.set(e.id, e);

    const t0 = mono();
    const data = computeAnalytics([...merged.values()], win, { previousEvents: base.prev, sortBy: opts.sortBy, filter: opts.filter, nowMs, earliest: this.earliestTs, priorTrackUris: base.tracks, priorArtistNames: base.artists });
    this.stats.computeMs = Math.round((mono() - t0) * 10) / 10;
    this.stats.computes++;
    this.lastByBase.set(`${baseKey}:${fk}:${opts.sortBy ?? "listenedMs"}`, { at: nowMs, ms: mono() - t0, data, inflightSig });
    if (this.lastByBase.size > 32) this.lastByBase.delete(this.lastByBase.keys().next().value as string);
    // only the newest live signature per base is useful: drop older ones to keep the cache bounded
    for (const k of this.analyticsCache.keys()) if (k.startsWith(`${baseKey}:${fk}:${opts.sortBy ?? "listenedMs"}:`) ) this.analyticsCache.delete(k);
    this.analyticsCache.set(cacheKey, { ts: nowMs, data });
    if (this.analyticsCache.size > 64) this.analyticsCache.delete(this.analyticsCache.keys().next().value as string);
    return data;
  }

  /**
   * Tracks this user plays most around a given local hour (±1 h, circular), from the last 90 days of local history.
   * Purely a ranking of real qualified plays: nothing is guessed and nothing leaves the machine.
   */
  private recentEvents(): Promise<Map<string, ListenEvent>> {
    if (!this.recent || Date.now() - this.recent.at > 60 * 60_000) {
      this.stats.dbQueries++;
      const events = this.db.query({ from: Date.now() - 90 * 86_400_000, accountHash: this.accountHash }).then((l) => new Map(l.map((e) => [e.id, e])));
      const mine = (this.recent = { at: Date.now(), events });
      events.catch(() => { if (this.recent === mine) this.recent = null; });
    }
    return this.recent.events;
  }

  async tracksAroundHour(hour: number, limit = 5): Promise<{ uri: string; title: string; artist: string; count: number }[]> {
    if (!this.db.supported) return [];
    const near = (h: number) => { const d = Math.abs(h - hour); return Math.min(d, 24 - d) <= 1; };
    const m = new Map<string, { uri: string; title: string; artist: string; count: number }>();
    for (const e of (await this.recentEvents()).values()) {
      if (!e.qualified || e.kind !== "music" || !near(new Date(e.endTs).getHours())) continue;
      const cur = m.get(e.uri) ?? { uri: e.uri, title: e.title, artist: e.artists[0]?.name ?? "", count: 0 };
      cur.count++;
      m.set(e.uri, cur);
    }
    return [...m.values()].filter((x) => x.count >= 2).sort((a, b) => b.count - a.count).slice(0, limit);
  }

  private liveFor(uri?: string): ListenEvent[] {
    const live = this.store.get().historyEnabled ? this.tracker.preview(Date.now()) : null;
    return [...this.inflight.values(), ...(live ? [live] : [])].filter((e) => (e.accountHash ?? this.accountHash) === this.accountHash && (!uri || e.uri === uri));
  }

  /** One track's recorded listens (index lookup by URI + the live session). null = history unavailable (not "zero"). */
  async getTrackStats(uri: string): Promise<EntityStats | null> {
    if (!this.store.get().historyEnabled || !this.db.supported || !uri) return null;
    this.stats.dbQueries++;
    const byId = new Map<string, ListenEvent>();
    for (const e of await this.db.queryByUri(uri, this.accountHash)) byId.set(e.id, e);
    for (const e of this.liveFor(uri)) byId.set(e.id, e);
    const evs = [...byId.values()];
    return {
      listens: evs.length,
      qualifiedPlays: evs.filter((e) => e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs)).length,
      totalMs: evs.reduce((n, e) => n + e.listenedMs, 0),
      firstTs: evs.length ? Math.min(...evs.map((e) => e.endTs)) : null,
      lastTs: evs.length ? Math.max(...evs.map((e) => e.endTs)) : null,
    };
  }

  /** One artist's totals from the incremental entity rows (kind/id index) plus the live session, and the rank in a period. */
  async getArtistStats(name: string, period: TimeRangePreset = "30d"): Promise<(EntityStats & { rank: number | null; ofArtists: number; periodMs: number }) | null> {
    if (!this.store.get().historyEnabled || !this.db.supported || !name) return null;
    const id = name.toLowerCase();
    this.stats.dbQueries++;
    const rows = await this.db.queryEntityById(this.accountHash, "artist", id);
    const live = this.liveFor().filter((e) => e.artists.some((a) => a.name.toLowerCase() === id));
    const liveRows = new Map<string, EntityAgg>();
    for (const e of live) applyEventToEntities(liveRows, e, this.accountHash, e.dayKey || toDayKey(e.endTs));
    const all = [...rows, ...[...liveRows.values()].filter((r) => r.kind === "artist" && r.id === id)];
    const ranking = await this.getRankings(period, "artist", "listenedMs", 500);
    const at = ranking.findIndex((r) => r.id === id);
    return {
      listens: all.reduce((n, r) => n + r.events, 0),
      qualifiedPlays: all.reduce((n, r) => n + r.qualifiedPlays, 0),
      totalMs: all.reduce((n, r) => n + r.listenedMs, 0),
      firstTs: all.length ? Math.min(...all.map((r) => r.firstPlayed)) : null,
      lastTs: all.length ? Math.max(...all.map((r) => r.lastPlayed)) : null,
      rank: at >= 0 ? at + 1 : null,
      ofArtists: ranking.length,
      periodMs: at >= 0 ? ranking[at].listenedMs : 0,
    };
  }

  /** Distinct recently played tracks by an artist (last 90 days; cached 10 min, plus the live session). */
  async getRecentByArtist(name: string, limit = 5): Promise<{ uri: string; title: string; lastTs: number; plays: number }[]> {
    if (!this.store.get().historyEnabled || !this.db.supported || !name) return [];
    const id = name.toLowerCase();
    const m = new Map<string, { uri: string; title: string; lastTs: number; plays: number }>();
    for (const e of new Map([...(await this.recentEvents()), ...this.liveFor().map((e) => [e.id, e] as const)]).values()) {
      if (!e.artists.some((a) => a.name.toLowerCase() === id)) continue;
      const cur = m.get(e.uri) ?? { uri: e.uri, title: e.title, lastTs: 0, plays: 0 };
      cur.lastTs = Math.max(cur.lastTs, e.endTs); cur.plays++;
      m.set(e.uri, cur);
    }
    return [...m.values()].sort((a, b) => b.lastTs - a.lastTs).slice(0, limit);
  }

  /** Current (or latest) listening session of today, from the shared analytics snapshot. null = unavailable. */
  async getSessionStats(): Promise<SessionStats | null> {
    if (!this.store.get().historyEnabled || !this.db.supported) return null;
    const a = await this.getAnalytics("today", { includeComparison: false });
    const pending = this.tracker.pending;
    const s = pending ? a.sessions.find((x) => x.sessionId === pending.sessionId) : [...a.sessions].sort((x, y) => y.endTs - x.endTs)[0];
    return s ? { startTs: s.startTs, tracks: s.trackCount, listenedMs: s.listenedMs, live: !!pending } : null;
  }

  /** Windows with at most this many events (estimated from the daily aggregates) are computed exactly from raw events. */
  static FAST_PATH_EVENTS = 5000;

  /**
   * Streaks and last activity from daily aggregates only: O(days), never touches raw events.
   * `live` makes today count while a track is playing, even before it is persisted.
   */
  /** Daily totals shared by all streak readers until the history changes. */
  private dayRows: ReturnType<HistoryDB["queryDailyAggregates"]> | null = null;

  async getHeaderStats(): Promise<{ currentStreak: number; longestStreak: number; lastActiveTs: number | null; hasHistory: boolean }> {
    const nowMs = Date.now();
    this.dayRows ??= this.db.supported ? this.db.queryDailyAggregates(undefined, undefined, this.accountHash) : Promise.resolve([]);
    const pending = this.dayRows;
    const rows = await pending.catch((err) => { if (this.dayRows === pending) this.dayRows = null; throw err; });
    const days = rows.filter((r) => r.totalEvents > 0).map((r) => r.dayKey);
    const live = this.tracker.pending;
    if (live) days.push(toDayKey(nowMs));
    const uniq = [...new Set(days)].sort();
    const st = computeStreaks(uniq, toDayKey(nowMs));
    const last = uniq.length ? uniq[uniq.length - 1] : null;
    const lastActiveTs = live ? nowMs : last ? new Date(`${last}T23:59:59`).getTime() : null;
    return { currentStreak: st.current, longestStreak: st.longest?.days ?? 0, lastActiveTs, hasHistory: uniq.length > 0 };
  }

  /** The listens of a period, newest first, with the same rules as the analytics (live and unwritten ones included). */
  async getEvents(preset: TimeRangePreset, opts: { custom?: { from: number; to: number }; filter?: AnalyticsFilter } = {}): Promise<ListenEvent[]> {
    if (this.earliestTs === undefined && this.db.supported) this.earliestTs = await this.db.earliest();
    const win = resolveTimeRange(preset, Date.now(), opts.custom, this.earliestTs ?? null);
    const byId = new Map<string, ListenEvent>();
    if (this.db.supported) for (const e of await this.db.query({ from: win.from, to: win.to, accountHash: this.accountHash })) byId.set(e.id, e);
    for (const e of this.liveFor()) if (e.endTs >= win.from && e.startTs <= win.to) byId.set(e.id, e);
    return [...byId.values()].filter((e) => matchesFilter(e, opts.filter)).sort((a, b) => b.endTs - a.endTs);
  }

  /** Estimated event count of a window from daily aggregates (cheap): picks the exact or the aggregate path. */
  private async estimateEvents(fromDay: string, toDay: string): Promise<number> {
    if (!this.db.supported) return 0;
    const rows = await this.db.queryDailyAggregates(fromDay, toDay, this.accountHash);
    return rows.reduce((n, r) => n + r.totalEvents, 0);
  }

  /**
   * Top artists/tracks/albums for a window. Small windows use the exact computation (same numbers as everywhere else);
   * large windows read the incremental per-day entity rows (O(window days x entities), not O(events)) and add the
   * live/in-flight events on top, so the ranking still advances while a track plays.
   */
  async getRankings(preset: TimeRangePreset, kind: EntityKind, sortBy: "listenedMs" | "qualifiedPlays" = "listenedMs", limit = 50): Promise<RankedItem[]> {
    const nowMs = Date.now();
    if (this.earliestTs === undefined && this.db.supported) this.earliestTs = await this.db.earliest();
    const win = resolveTimeRange(preset, nowMs, undefined, this.earliestTs ?? null);
    const fromDay = toDayKey(win.from), toDay = toDayKey(win.to);
    const est = await this.estimateEvents(fromDay, toDay);
    if (est <= HistoryService.FAST_PATH_EVENTS) {
      const a = await this.getAnalytics(preset, { sortBy, includeComparison: false });
      return (kind === "track" ? a.topTracks : kind === "artist" ? a.topArtists : a.topAlbums).slice(0, limit);
    }
    const live = this.store.get().historyEnabled ? this.tracker.preview(nowMs) : null;
    const extra = [...this.inflight.values(), ...(live ? [live] : [])];
    const liveRows: EntityAgg[] = [];
    if (extra.length) {
      const m = new Map<string, EntityAgg>();
      for (const e of extra) if (e.endTs >= win.from && e.startTs <= win.to && (e.accountHash ?? this.accountHash) === this.accountHash) applyEventToEntities(m, e, this.accountHash, e.dayKey || toDayKey(e.endTs));
      liveRows.push(...[...m.values()].filter((r) => r.kind === kind));
    }
    // Large windows: the row read + merge runs in the worker so the UI thread never deserialises tens of thousands of rows.
    if (this.worker.available() && est > HistoryService.FAST_PATH_EVENTS * 4) {
      try {
        this.stats.workerRuns++;
        return await this.worker.rankings({ dbName: this.db.name, account: this.accountHash, kind, fromDay, toDay, sortBy, limit, extraRows: liveRows }).promise;
      } catch (err) {
        if (err instanceof Error && /cancelled|disposed/.test(err.message)) throw err;
        this.stats.workerFallbacks++;
      }
    }
    this.stats.dbQueries++;
    const rows = await this.db.queryEntities(this.accountHash, fromDay, toDay, kind);
    return rankEntities([...rows, ...liveRows], kind, sortBy, limit);
  }

  async importEvents(
    events: ListenEvent[],
    opts?: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal },
  ): Promise<{ imported: number; skippedDuplicates: number }> {
    if (!this.db.supported || !events.length) return { imported: 0, skippedDuplicates: 0 };
    const existingIds = await this.db.existing(events.map((e) => e.id));
    const fresh = events
      .filter((e) => !existingIds.has(e.id))
      .map((e) => ({ ...e, accountHash: this.accountHash }));
    const imported = await this.db.put(fresh, opts);
    this.invalidateSignals();
    return { imported, skippedDuplicates: events.length - fresh.length };
  }

  async storageStats(): Promise<StorageStats> {
    if (!this.db.supported) {
      return { eventCount: 0, dailyAggregateCount: 0, estimatedBytes: 0, quotaBytes: null, usageBytes: null };
    }
    return this.db.storageStats();
  }

  async rebuildAggregates(): Promise<number> {
    if (!this.db.supported) return 0;
    const n = await this.db.rebuildAggregates();
    this.invalidateSignals();
    return n;
  }

  /** Deletes stored listens and tells every open view about it. */
  async deleteHistory(source: ListenEvent["source"] | "all"): Promise<void> {
    if (this.db.supported) await this.db.deleteSource(source);
    this.invalidateSignals();
  }

  invalidateSignals(): void {
    this.signalsCache = null;
    this.dayRows = null;
    this.analyticsCache.clear();
    this.baseCache.clear();
    this.lastByBase.clear();
    this.recent = null;
    this.earliestTs = undefined;
    this.worker.invalidate();
    this.events.emit("changed", undefined);
  }

  dispose(): void {
    this.tracker.finish("stopped", Date.now());
    this.worker.dispose();
    try {
      globalThis.localStorage?.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
    this.scope.dispose();
  }
}
