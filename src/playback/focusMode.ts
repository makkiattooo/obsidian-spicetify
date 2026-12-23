/**
 * Focus Mode v2 — a real focus session, not just dimmed panels.
 *  - Hides / dims the chrome per settings (dim | sidebars | sidebars + top bar), restoring everything on exit
 *    (it only toggles CSS classes; no layout state is changed).
 *  - Optional timer: free (stopwatch), Pomodoro (focus / break cycles) or a custom single length.
 *  - Floating focus bar with progress ring, phase, pause/resume, skip phase and exit. Escape exits.
 *  - During a break the chrome is shown again so the user can pick music; it hides again when focus resumes.
 */
import { h, setText } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { formatClock } from "../core/format.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";

type Phase = "focus" | "break";

export class FocusMode {
  private active = false;
  private phase: Phase = "focus";
  private paused = false;
  private phaseStart = 0;
  private pausedAt = 0;
  private pausedTotal = 0;
  private cycles = 0;
  private bar: HTMLElement | null = null;
  private ring: HTMLElement | null = null;
  private timeEl: HTMLElement | null = null;
  private phaseEl: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private readonly store: ConfigStore | null;
  private readonly platform: SpotifyPlatform | null;
  private onKey = (e: KeyboardEvent) => { if (e.key === "Escape") this.set(false); };

  constructor(store: ConfigStore | null = null, platform: SpotifyPlatform | null = null) {
    this.store = store;
    this.platform = platform;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** What a view should show for the running session; null when focus mode is off. */
  view(): { phase: Phase; shownMs: number; paused: boolean } | null {
    if (!this.active) return null;
    const { timer, focusMs, breakMs } = this.cfg();
    const total = timer === "free" ? 0 : this.phase === "focus" ? focusMs : breakMs;
    return { phase: this.phase, shownMs: total > 0 ? Math.max(0, total - this.elapsed()) : this.elapsed(), paused: this.paused };
  }

  toggle(): boolean {
    return this.set(!this.active);
  }

  set(on: boolean): boolean {
    if (this.active === on) return on;
    this.active = on;
    if (typeof document === "undefined") return on;
    const root = document.documentElement;
    root.classList.toggle("ob-focus-mode", on);
    root.classList.remove("ob-focus-break");
    if (on) this.start();
    else this.stop();
    return on;
  }

  private cfg() {
    const c = this.store?.get();
    return {
      timer: c?.focusTimer ?? "free",
      focusMs: (c?.focusLength ?? 25) * 60_000,
      breakMs: (c?.focusBreak ?? 5) * 60_000,
    };
  }

  private elapsed(now = Date.now()): number {
    const end = this.paused ? this.pausedAt : now;
    return Math.max(0, end - this.phaseStart - this.pausedTotal);
  }

  private start(): void {
    this.phase = "focus";
    this.paused = false;
    this.pausedTotal = 0;
    this.cycles = 0;
    this.phaseStart = Date.now();
    this.mountBar();
    document.addEventListener("keydown", this.onKey);
    this.tick = setInterval(() => this.update(), 1000);
    this.update();
  }

  private stop(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    document.removeEventListener("keydown", this.onKey);
    this.bar?.remove();
    this.bar = this.ring = this.timeEl = this.phaseEl = null;
    this.pauseBtn = null;
  }

  private nextPhase(): void {
    this.phase = this.phase === "focus" ? "break" : "focus";
    if (this.phase === "break") this.cycles++;
    this.phaseStart = Date.now();
    this.pausedTotal = 0;
    this.paused = false;
    document.documentElement.classList.toggle("ob-focus-break", this.phase === "break");
    this.platform?.notify(this.phase === "break" ? t("focus_break_notify") : t("focus_back_notify"));
    this.update();
  }

  private update(): void {
    if (!this.bar) return;
    const { timer, focusMs, breakMs } = this.cfg();
    const el = this.elapsed();
    const total = timer === "free" ? 0 : this.phase === "focus" ? focusMs : breakMs;
    if (total > 0 && el >= total && !this.paused) {
      if (timer === "custom" && this.phase === "focus") { this.platform?.notify(t("focus_done_notify")); this.set(false); return; }
      this.nextPhase();
      return;
    }
    const shown = total > 0 ? total - el : el;
    if (this.timeEl) setText(this.timeEl, formatClock(shown));
    if (this.phaseEl) setText(this.phaseEl, `${this.phase === "focus" ? t("focus_phase_focus") : t("focus_phase_break")}${this.cycles ? ` · ${this.cycles}` : ""}`);
    this.ring?.style.setProperty("--p", `${total > 0 ? Math.min(100, (el / total) * 100) : 100}%`);
    this.bar.classList.toggle("is-break", this.phase === "break");
    this.bar.classList.toggle("is-paused", this.paused);
  }

  private mountBar(): void {
    this.bar?.remove();
    this.ring = h("div", { class: "ob-focus-ring" });
    this.timeEl = h("span", { class: "ob-focus-clock" }, "0:00");
    this.phaseEl = h("span", { class: "ob-focus-phase" }, "");
    const mk = (name: Parameters<typeof icon>[0], label: string, fn: () => void) =>
      h("button", { type: "button", class: "ob-focus-btn", title: label, "aria-label": label, onClick: fn }, icon(name, { size: 20 }));
    this.pauseBtn = mk("pause", t("focus_pause"), () => {
      if (this.paused) { this.pausedTotal += Date.now() - this.pausedAt; this.paused = false; }
      else { this.paused = true; this.pausedAt = Date.now(); }
      if (this.pauseBtn) {
        this.pauseBtn.title = this.paused ? t("focus_resume") : t("focus_pause");
        this.pauseBtn.replaceChildren(icon(this.paused ? "play" : "pause", { size: 20 }));
      }
      this.update();
    }) as HTMLButtonElement;
    const timed = this.cfg().timer !== "free";
    this.bar = h("div", { class: "ob-focus-bar", role: "status", "aria-live": "off" },
      this.ring,
      h("div", { class: "ob-focus-text" }, this.timeEl, this.phaseEl),
      this.pauseBtn,
      timed ? mk("next", t("focus_skip"), () => this.nextPhase()) : null,
      mk("close", t("focus_exit"), () => this.set(false)),
    );
    document.body.append(this.bar);
  }

  dispose(): void {
    this.set(false);
  }
}
