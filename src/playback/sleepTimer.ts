/** Sleep Timer: fixed duration, end-of-track, or end-of-manual-queue. */
import { Emitter, Scope } from "../core/lifecycle.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { t } from "../i18n/index.ts";

export type SleepMode = "off" | "duration" | "end_track" | "end_queue";

export interface SleepState {
  mode: SleepMode;
  endsAt: number | null;
}

export class SleepTimer {
  readonly events = new Emitter<{ change: SleepState }>();
  private state: SleepState = { mode: "off", endsAt: null };
  private scope = new Scope("sleep-timer");
  private stopTick: (() => void) | null = null;
  private startTrackUri = "";
  private total = 0;

  private platform: SpotifyPlatform;
  constructor(platform: SpotifyPlatform) {
    this.platform = platform;
    this.scope.add(this.platform.events.on("song", (snap) => {
      if (this.state.mode === "end_track" && snap.track?.uri && snap.track.uri !== this.startTrackUri) {
        this.trigger();
      } else if (this.state.mode === "end_queue") {
        const manual = this.platform.queue().next.filter((x) => x.provider === "queue");
        if (manual.length === 0) this.trigger();
      }
    }));
  }

  get(): SleepState {
    return this.state;
  }

  /** Length of the running duration timer (for progress rings). */
  totalMs(): number {
    return this.state.mode === "duration" ? this.total : 0;
  }

  remainingMs(now = Date.now()): number {
    return this.state.mode === "duration" && this.state.endsAt ? Math.max(0, this.state.endsAt - now) : 0;
  }

  startMinutes(minutes: number): void {
    this.cancel(false);
    const ms = Math.max(1, minutes) * 60_000;
    this.total = ms;
    this.state = { mode: "duration", endsAt: Date.now() + ms };
    this.stopTick = this.scope.interval(() => {
      if (this.remainingMs() <= 0) this.trigger();
      else this.events.emit("change", this.state);
    }, 1000);
    this.events.emit("change", this.state);
    this.platform.notify(t("sleep_started"));
  }

  startEndOfTrack(): void {
    this.cancel(false);
    this.startTrackUri = this.platform.snapshot().track?.uri ?? "";
    this.state = { mode: "end_track", endsAt: null };
    this.events.emit("change", this.state);
    this.platform.notify(t("sleep_started"));
  }

  startEndOfQueue(): void {
    this.cancel(false);
    this.state = { mode: "end_queue", endsAt: null };
    this.events.emit("change", this.state);
    this.platform.notify(t("sleep_started"));
  }

  cancel(notify = true): void {
    const wasActive = this.state.mode !== "off";
    this.stopTick?.();
    this.stopTick = null;
    this.state = { mode: "off", endsAt: null };
    this.events.emit("change", this.state);
    if (notify && wasActive) this.platform.notify(t("sleep_cancelled"));
  }

  private trigger(): void {
    this.cancel(false);
    this.platform.pause();
    this.platform.notify(t("sleep_triggered"));
  }

  dispose(): void {
    this.cancel(false);
    this.scope.dispose();
  }
}
