/**
 * The one place that turns Spotify's coarse progress events into a smooth position (Home, dock, Cinematic, mini player).
 * Between events the position is interpolated locally; the timer does nothing while paused or not visible.
 * Read-only: painting a position never sends a command.
 */
import type { Scope } from "../core/lifecycle.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { ProgressClock } from "./lyricsSync.ts";

export interface ProgressFollower {
  /** Interpolated position, never past the end of the track. */
  now(): number;
  duration(): number;
  /** Shows `ms` at once, e.g. after the user seeks. */
  jump(ms: number): void;
  /** Re-reads the player (used when a hidden view is shown again). */
  sync(): void;
}

export function followProgress(
  platform: SpotifyPlatform,
  scope: Scope,
  paint: (ms: number, durationMs: number) => void,
  opts: { everyMs?: number; idle?: () => boolean } = {},
): ProgressFollower {
  const clock = new ProgressClock();
  const idle = opts.idle ?? (() => typeof document !== "undefined" && document.hidden);
  let playing = false;
  const duration = () => platform.duration() || platform.snapshot().track?.durationMs || 0;
  const now = () => { const d = duration(), p = Math.max(0, clock.get()); return d > 0 ? Math.min(d, p) : p; };
  const draw = () => { if (!idle()) paint(now(), duration()); };
  const set = (ms: number) => { playing = !platform.isPaused(); clock.set(ms, playing); };
  const sync = () => { set(platform.progress()); draw(); };
  sync();
  scope.add(platform.events.on("song", () => {
    sync();
    // The stream length can settle a moment after the track-change event.
    scope.timeout(sync, 400);
  }));
  scope.add(platform.events.on("playpause", sync));
  scope.add(platform.events.on("progress", (ms) => { set(ms); draw(); }));
  scope.interval(() => { if (playing) draw(); }, opts.everyMs ?? 500);
  if (typeof document !== "undefined") scope.on(document, "visibilitychange", () => { if (!document.hidden) sync(); });
  return { now, duration, jump: (ms) => { set(ms); draw(); }, sync };
}
