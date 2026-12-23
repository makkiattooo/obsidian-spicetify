import type { LyricLine } from "../platform/spotify.ts";

/** Binary search for the active line at `progressMs + offsetMs`. Returns -1 before the first line. */
export function activeLineIndex(lines: readonly Pick<LyricLine, "startMs">[], progressMs: number, offsetMs = 0): number {
  const t = progressMs + offsetMs;
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Instrumental gap: empty/♪ line, or a gap > 6s before the next line. */
export function isInstrumental(lines: readonly LyricLine[], idx: number, progressMs: number): boolean {
  if (idx < 0) return lines.length > 0 && lines[0].startMs - progressMs > 4000;
  const l = lines[idx];
  const txt = l.text.trim();
  if (txt === "" || /^[♪♫\s]+$/.test(txt)) return true;
  const next = lines[idx + 1];
  if (l.endMs !== null && next && progressMs > l.endMs && next.startMs - l.endMs > 6000) return true;
  return false;
}

/** Moves the highlight from line `prev` to line `idx`, touching only the lines whose state changes. */
export function markLines(els: readonly HTMLElement[], prev: number, idx: number, active: string, past: string): void {
  const all = prev < -1; // nothing painted yet
  const from = all ? 0 : Math.max(0, Math.min(prev, idx)), to = all ? els.length - 1 : Math.min(els.length - 1, Math.max(prev, idx));
  for (let i = from; i <= to; i++) {
    els[i].classList.toggle(active, i === idx);
    if (past) els[i].classList.toggle(past, i < idx);
  }
}

/** Index of the active syllable (only when genuine syllable timings exist). */
export function activeSyllable(line: LyricLine, progressMs: number): number {
  if (!line.syllables) return -1;
  return activeLineIndex(line.syllables, progressMs);
}

/**
 * Tracks progress between Spotify's coarse onprogress events by
 * interpolating from a timestamped anchor. Pauses freeze the clock.
 */
export class ProgressClock {
  private anchorMs = 0;
  private anchorAt = 0;
  private playing = false;
  set(progressMs: number, playing: boolean, now = performance.now()): void {
    this.anchorMs = progressMs;
    this.anchorAt = now;
    this.playing = playing;
  }
  get(now = performance.now()): number {
    return this.playing ? this.anchorMs + (now - this.anchorAt) : this.anchorMs;
  }
}
