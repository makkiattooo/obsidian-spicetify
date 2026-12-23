/**
 * Listening-session state machine (pure, clock-injected).
 *
 * Listening time is accumulated strictly from observed playback progress deltas
 * that are consistent with monotonic elapsed time while playing.
 * - Paused time never counts.
 * - Seeked-over audio never counts.
 * - Stale/unobserved gaps (> MAX_OBSERVATION_GAP_MS) never accumulate unbounded time.
 * - System clock jumps (NTP/DST/manual) do not corrupt in-session duration because
 *   elapsed time is bounded by a monotonic clock when provided.
 *
 * Documented metric thresholds:
 * - MIN_RECORD_MS = 5,000 ms (events shorter than 5s are dropped unless classified as a skip)
 * - QUALIFIED_PLAY_MS = 30,000 ms (or >= 50% of track duration for tracks < 60s, min 10s)
 * - COMPLETED_RATIO = 0.80 (listenedMs >= 80% of durationMs, or reached within 8s of end with >= min(50%, 30s) listened)
 * - SKIP_THRESHOLD = !completed && endReason === "trackchange" && listenedMs < min(50% of durationMs, 30,000 ms)
 * - SESSION_GAP = 30 minutes between consecutive events
 */
export const HISTORY_SCHEMA = 2;

export const THRESHOLDS = {
  SESSION_GAP_MS: 30 * 60_000,
  MIN_RECORD_MS: 5_000,
  QUALIFIED_PLAY_MS: 30_000,
  QUALIFIED_SHORT_MIN_MS: 10_000,
  QUALIFIED_SHORT_RATIO: 0.5,
  COMPLETED_RATIO: 0.8,
  COMPLETED_END_MARGIN_MS: 8_000,
  SKIP_MAX_MS: 30_000,
  SKIP_MAX_RATIO: 0.5,
  MAX_OBSERVATION_GAP_MS: 15_000,
  MAX_TICK_DELTA_MS: 5_000,
  SEEK_TOLERANCE_MS: 2_500,
} as const;

export type EndReason = "trackchange" | "completed" | "interrupted" | "stopped" | "devicechange" | "unknown";

export interface ListenEvent {
  id: string;
  /** Where the music actually played: this desktop client or another Connect device (set when known). */
  device?: "local" | "remote";
  deviceName?: string;
  uri: string;
  trackId: string;
  title: string;
  artists: { name: string; uri: string }[];
  album: string;
  albumUri: string;
  contextUri: string;
  durationMs: number;
  sessionId: string;
  startTs: number;
  endTs: number;
  listenedMs: number;
  qualified?: boolean;
  completed: boolean;
  skipped: boolean;
  replay: boolean;
  seeks: number;
  pauses: number;
  endReason: EndReason;
  source: "observed" | "imported";
  kind: "music" | "episode" | "local";
  accountHash?: string;
  dayKey?: string;
  schema: number;
}

export interface TrackInfo {
  device?: "local" | "remote";
  deviceName?: string;
  uri: string;
  trackId: string;
  title: string;
  artists: { name: string; uri: string }[];
  album: string;
  albumUri: string;
  contextUri: string;
  durationMs: number;
  kind: ListenEvent["kind"];
}

export interface PendingSession {
  info: TrackInfo;
  sessionId: string;
  startTs: number;
  lastTs: number;
  listenedMs: number;
  lastProgress: number;
  lastWall: number;
  lastMono: number;
  maxProgress: number;
  playing: boolean;
  seeks: number;
  pauses: number;
  accountHash?: string;
}

/** Local calendar YYYY-MM-DD key (timezone & DST safe). */
export function toDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Non-cryptographic FNV-1a 64-bit-like hex hash for account separation (no raw PII stored). */
export function hashAccountId(raw: string): string {
  if (!raw) return "default";
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0"));
}

/** Evaluates whether a listen event qualifies as a counted play. */
export function isQualifiedPlay(listenedMs: number, durationMs: number): boolean {
  if (listenedMs >= THRESHOLDS.QUALIFIED_PLAY_MS) return true;
  if (durationMs > 0 && durationMs < THRESHOLDS.QUALIFIED_PLAY_MS * 2) {
    return listenedMs >= Math.max(THRESHOLDS.QUALIFIED_SHORT_MIN_MS, durationMs * THRESHOLDS.QUALIFIED_SHORT_RATIO);
  }
  return false;
}

export class ListenTracker {
  private cur: PendingSession | null = null;
  private lastUri = "";
  private lastEndTs = 0;
  private sessionId = "";
  private accountHash = "default";

  private emitEvent: (e: ListenEvent) => void;
  private newId: () => string;

  constructor(
    emitEvent: (e: ListenEvent) => void,
    newId: () => string = () => Math.random().toString(36).slice(2) + Date.now().toString(36),
  ) {
    this.emitEvent = emitEvent;
    this.newId = newId;
  }

  setAccountHash(hash: string): void {
    this.accountHash = hash || "default";
  }

  get pending(): PendingSession | null {
    return this.cur;
  }

  restore(p: PendingSession | null): void {
    this.cur = p;
    if (p) {
      this.sessionId = p.sessionId;
      if (p.accountHash) this.accountHash = p.accountHash;
    }
  }

  /** Continues the session of an earlier run: restarting Spotify within the session gap does not split one sitting in two. */
  resume(sessionId: string, endTs: number): void {
    if (this.cur || this.sessionId || !sessionId || !(endTs > 0)) return;
    this.sessionId = sessionId;
    this.lastEndTs = endTs;
  }

  /** New track began (or first observation on startup). */
  start(info: TrackInfo, progressMs: number, playing: boolean, now: number, monoNow: number = now): void {
    // Guard against duplicate start event delivery for the exact same track at the same moment
    if (this.cur && this.cur.info.uri === info.uri && Math.abs(now - this.cur.startTs) < 500 && Math.abs(progressMs - this.cur.lastProgress) < 500) {
      this.cur.playing = playing;
      return;
    }
    if (this.cur) {
      const naturalEnd = this.cur.info.durationMs > 0 && this.cur.maxProgress >= this.cur.info.durationMs - THRESHOLDS.COMPLETED_END_MARGIN_MS;
      this.finish(naturalEnd ? "completed" : "trackchange", now);
    }
    if (!this.sessionId || now - this.lastEndTs > THRESHOLDS.SESSION_GAP_MS) {
      this.sessionId = this.newId();
    }
    this.cur = {
      info,
      sessionId: this.sessionId,
      startTs: now,
      lastTs: now,
      listenedMs: 0,
      lastProgress: Math.max(0, progressMs),
      lastWall: now,
      lastMono: monoNow,
      maxProgress: Math.max(0, progressMs),
      playing,
      seeks: 0,
      pauses: 0,
      accountHash: this.accountHash,
    };
  }

  progress(progressMs: number, now: number, monoNow: number = now): void {
    const c = this.cur;
    if (!c) return;
    const elapsed = monoNow - c.lastMono;
    const delta = progressMs - c.lastProgress;

    // Detect sleep / resume / stale observation gap or negative monotonic glitch
    if (elapsed < 0 || elapsed > THRESHOLDS.MAX_OBSERVATION_GAP_MS) {
      c.lastProgress = Math.max(0, progressMs);
      c.lastWall = now;
      c.lastMono = monoNow;
      c.lastTs = now;
      if (progressMs > c.maxProgress) c.maxProgress = progressMs;
      return;
    }

    // Handle repeat-one loop (track progress wraps back near 0 after reaching near end)
    if (c.playing && c.info.durationMs > 15_000 && c.lastProgress > c.info.durationMs - 10_000 && progressMs < 5_000) {
      const info = c.info;
      const hash = c.accountHash;
      this.finish("completed", now);
      this.accountHash = hash || this.accountHash;
      this.start(info, progressMs, true, now, monoNow);
      return;
    }

    if (c.playing && delta > 0 && delta <= elapsed + 1500 && delta < THRESHOLDS.MAX_TICK_DELTA_MS) {
      c.listenedMs += delta;
    } else if (Math.abs(delta - (c.playing ? elapsed : 0)) > THRESHOLDS.SEEK_TOLERANCE_MS) {
      c.seeks++;
    }

    c.lastProgress = Math.max(0, progressMs);
    c.lastWall = now;
    c.lastMono = monoNow;
    c.lastTs = now;
    if (progressMs > c.maxProgress) c.maxProgress = progressMs;
  }

  playState(playing: boolean, progressMs: number, now: number, monoNow: number = now): void {
    const c = this.cur;
    if (!c) return;
    this.progress(progressMs, now, monoNow);
    if (c.playing && !playing) c.pauses++;
    c.playing = playing;
    c.lastWall = now;
    c.lastMono = monoNow;
  }

  /** Called when Spotify Connect active device changes. */
  deviceChanged(now: number, monoNow: number = now): void {
    const c = this.cur;
    if (!c) return;
    // Reset observation clocks so device handoff latency doesn't inflate listenedMs
    c.lastWall = now;
    c.lastMono = monoNow;
    c.lastTs = now;
  }

  /** Finalize current session. Returns the event if one was recorded. */
  finish(reason: EndReason, now: number): ListenEvent | null {
    const c = this.cur;
    this.cur = null;
    if (!c) return null;
    const ev = this.build(c, reason, now, true);
    if (ev) this.emitEvent(ev);
    return ev;
  }

  /**
   * The event the current session would produce if it ended now, WITHOUT ending it or touching any state.
   * Drives the live overlay (listening time advances during playback). Same id as the eventual persisted event, so
   * the overlay can never be counted twice. Returns null while below the recording threshold.
   */
  preview(now: number): ListenEvent | null {
    const c = this.cur;
    return c ? this.build(c, "interrupted", now, false) : null;
  }

  private build(c: PendingSession, reason: EndReason, now: number, commit: boolean): ListenEvent | null {
    const d = c.info.durationMs;
    const listenedMs = Math.round(Math.max(0, d > 0 ? Math.min(c.listenedMs, d * 1.5) : c.listenedMs));
    const completed =
      d > 0
        ? listenedMs >= d * THRESHOLDS.COMPLETED_RATIO ||
          (c.maxProgress >= d - THRESHOLDS.COMPLETED_END_MARGIN_MS && listenedMs >= Math.min(d * 0.5, THRESHOLDS.QUALIFIED_PLAY_MS))
        : false;
    const qualified = isQualifiedPlay(listenedMs, d);
    const skipped =
      !completed &&
      reason === "trackchange" &&
      listenedMs < (d > 0 ? Math.min(d * THRESHOLDS.SKIP_MAX_RATIO, THRESHOLDS.SKIP_MAX_MS) : THRESHOLDS.SKIP_MAX_MS);
    const replay = c.info.uri === this.lastUri;
    const endTs = reason === "interrupted" ? c.lastTs : Math.max(c.startTs, now);
    if (commit) this.lastEndTs = endTs;

    if (listenedMs < THRESHOLDS.MIN_RECORD_MS && !skipped) return null;
    if (commit) this.lastUri = c.info.uri;

    const ev: ListenEvent = {
      id: `${c.info.uri}@${c.startTs}`,
      device: c.info.device,
      deviceName: c.info.deviceName,
      uri: c.info.uri,
      trackId: c.info.trackId,
      title: c.info.title,
      artists: c.info.artists,
      album: c.info.album,
      albumUri: c.info.albumUri,
      contextUri: c.info.contextUri,
      durationMs: d,
      sessionId: c.sessionId,
      startTs: c.startTs,
      endTs,
      listenedMs,
      qualified,
      completed,
      skipped,
      replay,
      seeks: c.seeks,
      pauses: c.pauses,
      endReason: reason,
      source: "observed",
      kind: c.info.kind,
      accountHash: c.accountHash || this.accountHash,
      dayKey: toDayKey(endTs),
      schema: HISTORY_SCHEMA,
    };
    return ev;
  }
}
