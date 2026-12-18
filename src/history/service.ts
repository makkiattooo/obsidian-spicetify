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
  type FullAnalytics,
  type TimeRangePreset,
} from "./analytics.ts";
import { trackSignals } from "./utils.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

const PENDING_KEY = "obsidian:history:pending";
const mono = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export class HistoryService {
  readonly db: HistoryDB;
  readonly tracker: ListenTracker;
  readonly events = new Emitter<{ recorded: ListenEvent; changed: void }>();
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
      this.tracker.start(info, this.platform.progress(), !snap.isPaused, Date.now(), mono());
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
        this.tracker.progress(ms, Date.now(), mono());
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
    this.savePending();
    this.analyticsCache.clear();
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
      this.db.put([ev]).catch((e) => console.warn("[Obsidian] history put failed", e));
    }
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

  async getAnalytics(
    preset: TimeRangePreset = "30d",
    opts: { custom?: { from: number; to: number }; sortBy?: "listenedMs" | "qualifiedPlays"; includeComparison?: boolean } = {},
  ): Promise<FullAnalytics> {
    const cacheKey = `${preset}:${opts.custom?.from ?? ""}:${opts.custom?.to ?? ""}:${opts.sortBy ?? "listenedMs"}:${opts.includeComparison ?? true}`;
    const hit = this.analyticsCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < 30_000) return hit.data;

    const earliest = this.db.supported ? await this.db.earliest() : null;
    const win = resolveTimeRange(preset, Date.now(), opts.custom, earliest);
    const events = this.db.supported ? await this.db.query({ from: win.from, to: win.to, accountHash: this.accountHash }) : [];

    let previousEvents: ListenEvent[] | undefined;
    if (opts.includeComparison !== false) {
      const prev = previousWindow(win);
      if (prev && this.db.supported) {
        previousEvents = await this.db.query({ from: prev.from, to: prev.to, accountHash: this.accountHash });
      }
    }

    const data = computeAnalytics(events, win, {
      previousEvents,
      sortBy: opts.sortBy,
    });
    this.analyticsCache.set(cacheKey, { ts: Date.now(), data });
    return data;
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

  invalidateSignals(): void {
    this.signalsCache = null;
    this.analyticsCache.clear();
    this.events.emit("changed", undefined);
  }

  dispose(): void {
    this.tracker.finish("stopped", Date.now());
    try {
      globalThis.localStorage?.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
    this.scope.dispose();
  }
}
