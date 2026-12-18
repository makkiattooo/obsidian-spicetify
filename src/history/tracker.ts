/**
 * Listening-session state machine (pure, clock-injected).
 *
 * Listening time is accumulated only from progress deltas that are
 * consistent with wall-clock time while playing. Seeks (jumps) and paused
 * time never count.
 */
export const HISTORY_SCHEMA = 1;

export interface ListenEvent {
  id: string;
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
  completed: boolean;
  skipped: boolean;
  replay: boolean;
  seeks: number;
  pauses: number;
  endReason: "trackchange" | "interrupted" | "stopped";
  source: "observed" | "imported";
  kind: "music" | "episode" | "local";
  schema: number;
}

export interface TrackInfo {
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
  maxProgress: number;
  playing: boolean;
  seeks: number;
  pauses: number;
}

const SESSION_GAP = 30 * 60_000;
const MIN_RECORD_MS = 5_000;

export class ListenTracker {
  private cur: PendingSession | null = null;
  private lastUri = "";
  private lastEndTs = 0;
  private sessionId = "";

  private emitEvent: (e: ListenEvent) => void;
  private newId: () => string;
  constructor(emitEvent: (e: ListenEvent) => void, newId: () => string = () => Math.random().toString(36).slice(2) + Date.now().toString(36)) {
    this.emitEvent = emitEvent;
    this.newId = newId;
  }

  get pending(): PendingSession | null {
    return this.cur;
  }

  restore(p: PendingSession | null): void {
    this.cur = p;
    if (p) this.sessionId = p.sessionId;
  }

  /** New track began (or first observation on startup). */
  start(info: TrackInfo, progressMs: number, playing: boolean, now: number): void {
    if (this.cur) this.finish("trackchange", now);
    if (!this.sessionId || now - this.lastEndTs > SESSION_GAP) this.sessionId = this.newId();
    this.cur = {
      info,
      sessionId: this.sessionId,
      startTs: now,
      lastTs: now,
      listenedMs: 0,
      lastProgress: progressMs,
      lastWall: now,
      maxProgress: progressMs,
      playing,
      seeks: 0,
      pauses: 0,
    };
  }

  progress(progressMs: number, now: number): void {
    const c = this.cur;
    if (!c) return;
    const wall = now - c.lastWall;
    const delta = progressMs - c.lastProgress;
    if (c.playing && delta > 0 && delta <= wall + 1500 && delta < 5000) {
      c.listenedMs += delta;
    } else if (Math.abs(delta - (c.playing ? wall : 0)) > 2500) {
      c.seeks++;
    }
    c.lastProgress = progressMs;
    c.lastWall = now;
    c.lastTs = now;
    if (progressMs > c.maxProgress) c.maxProgress = progressMs;
  }

  playState(playing: boolean, progressMs: number, now: number): void {
    const c = this.cur;
    if (!c) return;
    this.progress(progressMs, now);
    if (c.playing && !playing) c.pauses++;
    c.playing = playing;
    c.lastWall = now;
  }

  /** Finalize current session. Returns the event if one was recorded. */
  finish(reason: ListenEvent["endReason"], now: number): ListenEvent | null {
    const c = this.cur;
    this.cur = null;
    if (!c) return null;
    const d = c.info.durationMs;
    const completed = d > 0 ? c.listenedMs >= d * 0.8 || (c.maxProgress >= d - 8000 && c.listenedMs >= Math.min(d * 0.5, 30_000)) : false;
    const skipped = !completed && reason === "trackchange" && c.listenedMs < (d > 0 ? Math.min(d * 0.5, 30_000) : 30_000);
    const replay = c.info.uri === this.lastUri;
    this.lastEndTs = c.lastTs;
    if (c.listenedMs < MIN_RECORD_MS && !skipped) return null;
    this.lastUri = c.info.uri;
    const ev: ListenEvent = {
      id: `${c.info.uri}@${c.startTs}`,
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
      endTs: reason === "interrupted" ? c.lastTs : now,
      listenedMs: Math.round(c.listenedMs),
      completed,
      skipped,
      replay,
      seeks: c.seeks,
      pauses: c.pauses,
      endReason: reason,
      source: "observed",
      kind: c.info.kind,
      schema: HISTORY_SCHEMA,
    };
    this.emitEvent(ev);
    return ev;
  }
}
