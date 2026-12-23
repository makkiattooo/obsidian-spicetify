/** Persistent player controls for Home modules: created once, then updated in place on track, play/pause and state events. */
import { h, setAttr, setText } from "../core/dom.ts";
import type { Scope } from "../core/lifecycle.ts";
import { fmtClock } from "../core/format.ts";
import { icon, setIcon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import type { PlayerSnapshot, SpotifyPlatform } from "../platform/spotify.ts";
import { followProgress } from "../playback/progress.ts";
import { refreshPaused } from "./modules/shared.ts";

export type TransportKey = "shuffle" | "prev" | "play" | "next" | "repeat";

export function iconBtn(label: string, ic: IconName, onClick: () => void): HTMLButtonElement {
  return h("button", { className: "oh-btn-icon", type: "button", "aria-label": label, title: label, onClick }, icon(ic, { size: 20 }));
}

/** Calls `update` now and whenever the track, play state or shuffle/repeat/like/device changes. */
export function onPlayer(platform: SpotifyPlatform, scope: Scope, update: (s: PlayerSnapshot) => void): void {
  update(platform.snapshot());
  for (const ev of ["song", "playpause", "state"] as const) scope.add(platform.events.on(ev, update));
}

export function transport(platform: SpotifyPlatform, scope: Scope, keys: TransportKey[], big = false): HTMLButtonElement[] {
  const glyph = (b: HTMLButtonElement) => b.firstElementChild as SVGSVGElement;
  const make: Record<TransportKey, () => HTMLButtonElement> = {
    shuffle: () => iconBtn(t("home.action.shuffle"), "shuffle", () => platform.toggleShuffle()),
    prev: () => iconBtn(t("home.action.previous"), "prev", () => platform.prev()),
    next: () => iconBtn(t("home.action.next"), "next", () => platform.next()),
    repeat: () => iconBtn(t("home.action.repeat"), "repeat", () => platform.cycleRepeat()),
    play: () => h("button", { className: `oh-btn-icon oh-btn-play${big ? " is-big" : ""}`, type: "button", onClick: () => platform.togglePlay() }, icon("play", { size: big ? 28 : 20, fill: true })),
  };
  const btns = keys.map((k) => [k, make[k]()] as const);
  const toggle = (b: HTMLButtonElement, on: boolean) => { b.classList.toggle("is-active", on); setAttr(b, "aria-pressed", String(on)); };
  onPlayer(platform, scope, (s) => {
    for (const [k, b] of btns) {
      if (k === "shuffle") toggle(b, s.shuffle);
      else if (k === "repeat") {
        toggle(b, s.repeat > 0);
        setIcon(glyph(b), s.repeat === 2 ? "repeatOne" : "repeat");
        const label = t(s.repeat === 2 ? "dock_repeat_track" : s.repeat === 1 ? "dock_repeat_context" : "dock_repeat_off");
        setAttr(b, "aria-label", label); setAttr(b, "title", label);
      } else if (k === "play") {
        setIcon(glyph(b), s.isPaused ? "play" : "pause", true);
        setAttr(b, "aria-label", t(s.isPaused ? "home.action.play" : "home.action.pause"));
      }
    }
  });
  return btns.map(([, b]) => b);
}

/** Elapsed | seek bar | total. Click or drag to seek (one command, on release); arrows move by 5 s, Page keys by 30 s. */
export function progressBar(platform: SpotifyPlatform, scope: Scope, solo = false): HTMLElement {
  const cur = h("span", { className: "oh-prog-time" }, "0:00"), total = h("span", { className: "oh-prog-time" }, "0:00");
  const fill = h("div", { className: "oh-prog-fill" });
  const bar = h("div", { className: "oh-prog", role: "slider", "aria-label": t("home.mod.progress"), "aria-valuemin": "0", tabIndex: 0 }, fill);
  let dragMs: number | null = null;
  const paint = (ms: number, dur: number) => {
    const pct = dur > 0 ? Math.min(100, (ms / dur) * 100) : 0;
    fill.style.setProperty("--p", `${pct.toFixed(2)}%`);
    setText(cur, fmtClock(ms));
    setText(total, dur > 0 ? fmtClock(dur) : "–:––");
    setAttr(bar, "aria-disabled", dur > 0 ? null : "true");
    setAttr(bar, "aria-valuemax", String(Math.round(dur / 1000)));
    setAttr(bar, "aria-valuenow", String(Math.round(ms / 1000)));
    setAttr(bar, "aria-valuetext", `${fmtClock(ms)} / ${fmtClock(dur)}`);
  };
  const pos = followProgress(platform, scope, (ms, dur) => { if (dragMs === null) paint(ms, dur); }, { idle: refreshPaused });
  if (typeof document !== "undefined") scope.on(document, "oh-resume", () => pos.sync());
  const seek = (ms: number) => { platform.seek(Math.round(ms)); pos.jump(ms); };
  const at = (e: PointerEvent) => { const r = bar.getBoundingClientRect(); return r.width > 0 ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * pos.duration() : 0; };
  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || pos.duration() <= 0) return;
    dragMs = at(e);
    try { bar.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    paint(dragMs, pos.duration());
  });
  bar.addEventListener("pointermove", (e) => { if (dragMs !== null) { dragMs = at(e); paint(dragMs, pos.duration()); } });
  bar.addEventListener("pointerup", (e) => { if (dragMs === null) return; const ms = at(e); dragMs = null; seek(ms); });
  bar.addEventListener("pointercancel", () => { dragMs = null; pos.sync(); });
  bar.addEventListener("keydown", (e) => {
    const step = ({ ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 } as Record<string, number>)[e.key];
    if (!step || pos.duration() <= 0) return;
    e.preventDefault();
    seek(Math.max(0, Math.min(pos.duration(), pos.now() + step * 1000)));
  });
  return h("div", { className: `oh-prog-wrap${solo ? " is-solo" : ""}` }, cur, bar, total);
}
