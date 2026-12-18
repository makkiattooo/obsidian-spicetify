/**
 * Pure queue model. Separates the currently playing item from upcoming playback
 * occurrences and classifies them (explicit queue / remaining context / autoplay).
 *
 * Identity rule: occurrences are distinguished by `uid` (unique per queue slot), never
 * by URI alone, so a track legitimately repeated later in the queue is kept.
 * The only entries removed are the ones that ARE the current playback occurrence:
 *   - same uid as the current item; or
 *   - when uids are unavailable on either side: the head entry with the same URI,
 *     unless repeat-one is active (then the same track really is next).
 */
import type { Track } from "../platform/track.ts";

export type QueueSection = "queue" | "context" | "autoplay";

export interface QueueModel {
  current: Track | null;
  queued: Track[];
  context: Track[];
  autoplay: Track[];
  /** Upcoming order as the player will actually play it. */
  upcoming: Track[];
  next: Track | null;
  nextSection: QueueSection | null;
  /** Number of leading entries dropped because they were the current occurrence. */
  droppedCurrent: number;
  totalMs: number;
  queuedMs: number;
}

export function sectionOf(t: Track): QueueSection {
  const p = (t.provider ?? "").toLowerCase();
  if (p === "queue") return "queue";
  if (p === "autoplay" || p === "recommendation" || p === "radio") return "autoplay";
  return "context";
}

/** Stable per-occurrence key (uid when present, otherwise uri + position). */
export function occurrenceKey(t: Track, position: number): string {
  return t.uid ? `uid:${t.uid}` : `${t.uri}#${position}`;
}

export function buildQueueModel(current: Track | null, rawNext: Track[], repeatMode: number = 0): QueueModel {
  const upcoming: Track[] = [];
  let dropped = 0;
  rawNext.forEach((t, i) => {
    if (current) {
      const sameUid = !!t.uid && !!current.uid && t.uid === current.uid;
      const uidUnknown = !t.uid || !current.uid;
      const headDuplicate = i === 0 && dropped === 0 && uidUnknown && t.uri === current.uri && repeatMode !== 2 && sectionOf(t) !== "queue";
      if (sameUid || headDuplicate) {
        dropped++;
        return;
      }
    }
    upcoming.push(t);
  });
  const queued = upcoming.filter((t) => sectionOf(t) === "queue");
  const autoplay = upcoming.filter((t) => sectionOf(t) === "autoplay");
  const context = upcoming.filter((t) => sectionOf(t) === "context");
  const sum = (a: Track[]) => a.reduce((n, t) => n + (t.durationMs || 0), 0);
  const next = upcoming[0] ?? null;
  return {
    current,
    queued,
    context,
    autoplay,
    upcoming,
    next,
    nextSection: next ? sectionOf(next) : null,
    droppedCurrent: dropped,
    totalMs: sum(upcoming),
    queuedMs: sum(queued),
  };
}
