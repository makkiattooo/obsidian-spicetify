/**
 * Listening History service: connects SpotifyPlatform + ListenTracker + HistoryDB,
 * persists pending session across crashes/restarts, enforces retention, and
 * maintains a cached TrackSignals map for Shuffle and Track Insights.
 */
import { Emitter, Scope } from "../core/lifecycle.ts";
import type { SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { HistoryDB } from "./db.ts";
import { ListenTracker, type ListenEvent, type PendingSession, type TrackInfo } from "./tracker.ts";
import { trackSignals } from "../analytics/aggregate.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

const PENDING_KEY = "obsidian:history:pending";

export class HistoryService {
  readonly db: HistoryDB;
  readonly tracker: ListenTracker;
  readonly events = new Emitter<{ recorded: ListenEvent; changed: void }>();
  private signalsCache: Map<string, TrackSignals & { firstPlayed: number }> | null = null;
  private scope = new Scope("history-service");

  private platform: SpotifyPlatform;
  private store: ConfigStore;
  constructor(platform: SpotifyPlatform, store: ConfigStore, db?: HistoryDB) {
    this.platform = platform;
    this.store = store;
    this.db = db ?? new HistoryDB();
    this.tracker = new ListenTracker((ev) => this.onEvent(ev));
  }

  init(): void {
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
      this.tracker.start(info, this.platform.progress(), !snap.isPaused, Date.now());
      this.savePending();
    };

    this.scope.add(this.platform.events.on("song", syncTrack));
    this.scope.add(this.platform.events.on("playpause", (snap) => {
      if (!this.store.get().historyEnabled) return;
      if (!this.tracker.pending && snap.track) syncTrack(snap);
      else this.tracker.playState(!snap.isPaused, this.platform.progress(), Date.now());
      this.savePending();
    }));
    this.scope.add(this.platform.events.on("progress", (ms) => {
      if (!this.store.get().historyEnabled) return;
      this.tracker.progress(ms, Date.now());
    }));

    // Observe initial track if already playing
    const initial = this.platform.snapshot();
    if (initial.track && this.store.get().historyEnabled) syncTrack(initial);

    // Retention pruning on startup (non-blocking)
    const ret = this.store.get().historyRetentionDays;
    if (ret > 0 && this.db.supported) {
      this.db.deleteBefore(Date.now() - ret * 86_400_000).catch(() => {});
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
    const all = await this.db.query();
    this.signalsCache = trackSignals(all);
    return this.signalsCache;
  }

  invalidateSignals(): void {
    this.signalsCache = null;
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
