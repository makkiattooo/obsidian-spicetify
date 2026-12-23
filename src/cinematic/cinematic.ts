/**
 * Cinematic Experience 3.0 — TV-quality full-viewport playback & lyrics.
 * Supports 6 display modes, 6 background modes, synchronized lyrics with
 * real syllable highlighting when present, auto-hide controls, Escape &
 * fullscreen lifecycle, and safe clearance from Windows window controls.
 */
import { clear, h, safeImageUrl, setAttr, setText } from "../core/dom.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import type { LyricsResult, SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import { artistLine } from "../platform/track.ts";
import { followProgress, type ProgressFollower } from "../playback/progress.ts";
import { activeLineIndex, activeSyllable, markLines } from "../playback/lyricsSync.ts";
import { ENUMS, type Config } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import { Button, IconButton, Select, trapTab } from "../components/ui.ts";

export class CinematicView {
  private root: HTMLElement | null = null;
  private scope: Scope | null = null;
  private pos: ProgressFollower | null = null;
  private dragging = false;
  private seq = 0;
  private prevFocus: HTMLElement | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lyricsData: LyricsResult | null = null;
  private lineEls: HTMLButtonElement[] = [];
  private lastLineIdx = -2;
  private durationMs = 0;

  // Cached refs
  private bgImg!: HTMLImageElement;
  private artImg!: HTMLImageElement;
  private clockEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private artistEl!: HTMLElement;
  private lyricsEl!: HTMLElement;
  private playIcon!: SVGSVGElement;
  private elapsedEl!: HTMLElement;
  private totalEl!: HTMLElement;
  private seekInput!: HTMLInputElement;
  private volInput!: HTMLInputElement;

  private platform: SpotifyPlatform;
  private store: ConfigStore;
  constructor(platform: SpotifyPlatform, store: ConfigStore) {
    this.platform = platform;
    this.store = store;
  }

  get isOpen(): boolean {
    return !!this.root;
  }

  toggle(): void {
    if (this.root) this.close();
    else this.open();
  }

  open(): void {
    if (this.root || typeof document === "undefined") return;
    this.prevFocus = document.activeElement as HTMLElement | null;
    this.scope = new Scope("cinematic");
    const cfg = this.store.get();

    this.bgImg = h("img", { class: "ob-cine-bg-img", alt: "" });
    this.artImg = h("img", { alt: "" });
    this.clockEl = h("div", { class: "ob-cine-clock" }, h("span", { class: "ob-cine-clock-time" }, this.formatWallClock()), h("span", { class: "ob-cine-clock-date" }, this.formatWallDate()));
    this.titleEl = h("h1", { class: "ob-cine-title" }, t("no_track_playing"));
    this.artistEl = h("p", { class: "ob-cine-artist" }, "");
    this.lyricsEl = h("div", { class: "ob-cine-lyrics" });

    const modeSelect = Select(
      cfg.cinematicMode,
      ENUMS.cinematicMode.map((m) => [m, t(`cine_mode_${m}`)] as [Config["cinematicMode"], string]),
      t("s_cineMode"),
      (v) => {
        this.store.update({ cinematicMode: v });
        if (this.root) setAttr(this.root, "data-mode", v);
      },
    );
    const bgSelect = Select(
      cfg.cinematicBg,
      ENUMS.cinematicBg.map((b) => [b, t(`cine_bg_${b}`)] as [Config["cinematicBg"], string]),
      t("s_cineBg"),
      (v) => {
        this.store.update({ cinematicBg: v });
        if (this.root) setAttr(this.root, "data-bg", v);
      },
    );

    const fsBtn = IconButton("fullscreen", t("dock_fullscreen"), () => {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      else this.root?.requestFullscreen?.().catch(() => {});
    }, { size: 24 });
    const exitBtn = IconButton("close", t("cine_exit"), () => this.close(), { size: 24 });

    const top = h("header", { class: "ob-cine-top" },
      h("div", { class: "ob-cine-pills" }, modeSelect, bgSelect),
      h("div", { class: "ob-cine-pills" }, fsBtn, exitBtn),
    );

    const left = h("div", { class: "ob-cine-left" },
      this.clockEl,
      h("div", { class: "ob-cine-art" }, this.artImg),
      h("div", { class: "ob-cine-meta" }, this.titleEl, this.artistEl),
    );

    // Footer controls
    this.playIcon = icon("play", { size: 32, fill: true });
    const playBtn = h("button", { type: "button", class: "ob-cine-play", "aria-label": t("dock_play"), onClick: () => this.platform.togglePlay() }, this.playIcon);
    const controls = h("div", { class: "ob-cine-controls" },
      IconButton("shuffle", t("dock_shuffle"), () => this.platform.toggleShuffle(), { size: 24 }),
      IconButton("prev", t("dock_prev"), () => this.platform.prev(), { size: 28, fill: true }),
      playBtn,
      IconButton("next", t("dock_next"), () => this.platform.next(), { size: 28, fill: true }),
      IconButton("repeat", t("dock_repeat_off"), () => this.platform.cycleRepeat(), { size: 24 }),
    );

    this.elapsedEl = h("span", { class: "ob-dock-time" }, "0:00");
    this.totalEl = h("span", { class: "ob-dock-time is-right" }, "0:00");
    this.seekInput = h("input", { type: "range", class: "ob-seek", min: 0, max: 1000, value: 0, "aria-label": t("dock_seek") });
    this.seekInput.addEventListener("change", () => {
      const ms = (Number(this.seekInput.value) / 1000) * this.durationMs;
      this.dragging = false;
      if (this.durationMs <= 0) return;
      this.platform.seek(ms);
      this.pos?.jump(ms);
    });
    this.seekInput.addEventListener("input", () => {
      this.dragging = true; // playback keeps running underneath: do not pull the handle away
      this.seekInput.style.setProperty("--ob-pct", `${Number(this.seekInput.value) / 10}%`);
      setText(this.elapsedEl, formatClock((Number(this.seekInput.value) / 1000) * this.durationMs));
    });
    for (const ev of ["pointercancel", "blur"]) this.seekInput.addEventListener(ev, () => { this.dragging = false; });

    this.volInput = h("input", { type: "range", class: "ob-seek ob-dock-vol-slider", min: 0, max: 100, value: Math.round(this.platform.snapshot().volume * 100), "aria-label": t("dock_volume") });
    this.volInput.addEventListener("input", () => { this.volInput.style.setProperty("--ob-pct", `${this.volInput.value}%`); this.platform.setVolume(Number(this.volInput.value) / 100); });

    const foot = h("footer", { class: "ob-cine-foot" },
      h("div", { class: "ob-dock-seek-row" }, this.elapsedEl, this.seekInput, this.totalEl),
      h("div", { class: "ob-cine-foot-row" },
        h("div", null),
        controls,
        h("div", { style: "display:flex;justify-content:flex-end;align-items:center;gap:8px" },
          IconButton("volume", t("dock_mute"), () => this.platform.toggleMute(), { size: 20 }),
          this.volInput,
        ),
      ),
    );

    this.root = h("section", {
      class: "ob-cine",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": t("nav_cinematic"),
      "data-mode": cfg.cinematicMode,
      "data-bg": cfg.cinematicBg,
      "data-align": cfg.cinematicAlign,
    }, h("div", { class: "ob-cine-bg" }, this.bgImg), top, h("div", { class: "ob-cine-stage" }, left, this.lyricsEl), foot);

    const wake = () => this.resetIdle();
    this.scope.on(this.root, "mousemove", wake);
    this.scope.on(document, "keydown", (e) => {
      wake();
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation(); // the app-wide Escape handler must not close something else too
        this.close();
      } else if (e.key === "Tab" && this.root) trapTab(e, this.root);
      else if (e.key === " " && !["SELECT", "BUTTON", "INPUT"].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        this.platform.togglePlay();
      }
    });

    this.scope.add(this.platform.events.on("song", (s) => void this.syncTrack(s)));
    for (const ev of ["playpause", "state"] as const) this.scope.add(this.platform.events.on(ev, (s) => this.syncControls(s)));
    this.scope.add(this.store.events.on("change", ({ next, keys }) => {
      if (!this.root) return;
      setAttr(this.root, "data-mode", next.cinematicMode);
      setAttr(this.root, "data-bg", next.cinematicBg);
      setAttr(this.root, "data-align", next.cinematicAlign);
      if (keys.includes("language")) { this.close(); this.open(); }
    }));
    this.pos = followProgress(this.platform, this.scope, (ms, dur) => this.paint(ms, dur), { everyMs: 200 });
    this.scope.interval(() => this.paintClock(), 1000);
    this.paintClock();

    document.body.append(this.root);
    document.documentElement.classList.add("ob-cine-open");
    void this.syncTrack(this.platform.snapshot());
    this.resetIdle();
    exitBtn.focus();

    if (cfg.cinematicFullscreen && !document.fullscreenElement) {
      this.root.requestFullscreen?.().catch(() => {});
    }
  }

  private async syncTrack(snap: PlayerSnapshot): Promise<void> {
    if (!this.root) return;
    this.syncControls(snap);
    const tr = snap.track;
    const my = ++this.seq;
    this.lyricsData = null; // never highlight the previous track's lines
    this.lineEls = [];
    const img = safeImageUrl(tr?.image);
    for (const el of [this.artImg, this.bgImg]) {
      el.style.visibility = img ? "" : "hidden";
      if (img) el.src = img; else el.removeAttribute("src");
    }
    if (!tr) {
      setText(this.titleEl, t("no_track_playing"));
      setText(this.artistEl, "");
      clear(this.lyricsEl);
      return;
    }
    setText(this.titleEl, tr.title || t("unknown_track"));
    setText(this.artistEl, artistLine(tr) || t("unknown_artist"));

    // Fetch real lyrics with race protection
    const uri = tr.uri;
    clear(this.lyricsEl);
    this.lineEls = [];
    this.lastLineIdx = -2;
    this.lyricsEl.append(h("div", { class: "ob-cine-line is-active" }, t("center_lyrics_loading")));

    const res = await this.platform.lyrics(uri, tr);
    if (!this.root || my !== this.seq) return;
    this.lyricsData = res;
    clear(this.lyricsEl);

    if (res.status !== "synced" && res.status !== "unsynced") {
      const msg = res.status === "none" ? t("center_lyrics_none") : res.status === "error" ? t("center_lyrics_error") : t("center_lyrics_unavailable");
      this.lyricsEl.append(h("div", { class: "ob-cine-line is-active" }, msg));
      if (res.status === "error") this.lyricsEl.append(Button(t("home.mod.lyricsRetry"), () => void this.syncTrack(this.platform.snapshot()), { iconName: "refresh" }));
      return;
    }

    for (const line of res.lines) {
      const btn = h("button", { type: "button", class: "ob-cine-line", onClick: () => {
        if (res.status === "synced") this.platform.seek(line.startMs);
      } });
      if (line.syllables?.length) {
        for (const s of line.syllables) btn.append(h("span", { class: "ob-cine-syl" }, s.text));
      } else {
        btn.textContent = line.text.trim() || "♪";
      }
      this.lineEls.push(btn);
      this.lyricsEl.append(btn);
    }
    this.pos?.sync();
  }

  private syncControls(s: PlayerSnapshot): void {
    if (!this.root) return;
    if (document.activeElement !== this.volInput) {
      const vol = s.muted ? 0 : Math.round(s.volume * 100);
      this.volInput.value = String(vol);
      this.volInput.style.setProperty("--ob-pct", `${vol}%`);
    }
    const btns = this.root.querySelectorAll<HTMLButtonElement>(".ob-cine-controls > button");
    const [shuf, , play, , rep] = [btns[0], btns[1], btns[2], btns[3], btns[4]];
    setIcon(this.playIcon, s.isPaused ? "play" : "pause", true);
    if (play) play.setAttribute("aria-label", s.isPaused ? t("dock_play") : t("dock_pause"));
    if (shuf) {
      shuf.classList.toggle("is-active", s.shuffle);
      shuf.setAttribute("aria-pressed", String(s.shuffle));
    }
    if (rep) {
      const svg = rep.querySelector("svg") as SVGSVGElement | null;
      if (svg) setIcon(svg, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
      rep.classList.toggle("is-active", s.repeat > 0);
      rep.setAttribute("aria-pressed", String(s.repeat > 0));
      rep.setAttribute("aria-label", s.repeat === 2 ? t("dock_repeat_track") : s.repeat === 1 ? t("dock_repeat_context") : t("dock_repeat_off"));
    }
  }

  private paintClock(): void {
    const timeEl = this.clockEl.querySelector<HTMLElement>(".ob-cine-clock-time");
    const dateEl = this.clockEl.querySelector<HTMLElement>(".ob-cine-clock-date");
    if (timeEl) setText(timeEl, this.formatWallClock());
    if (dateEl) {
      dateEl.hidden = !this.store.get().cinematicClockDate;
      setText(dateEl, this.formatWallDate());
    }
  }

  private paint(ms: number, dur: number): void {
    if (!this.root) return;
    this.durationMs = dur;
    setText(this.totalEl, formatClock(dur));
    if (!this.dragging) {
      const pct = dur > 0 ? Math.min(100, (ms / dur) * 100) : 0;
      this.seekInput.value = String(Math.round(pct * 10));
      this.seekInput.style.setProperty("--ob-pct", `${pct.toFixed(1)}%`);
      setText(this.elapsedEl, formatClock(ms));
    }

    if (this.lyricsData?.status === "synced" && this.lineEls.length) {
      const off = this.store.get().cinematicOffsetMs;
      const idx = activeLineIndex(this.lyricsData.lines, ms, off);
      if (idx !== this.lastLineIdx) {
        markLines(this.lineEls, this.lastLineIdx, idx, "is-active", "");
        this.lastLineIdx = idx;
        if (idx >= 0) {
          const el = this.lineEls[idx];
          const box = this.lyricsEl;
          if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
        }
      }
      if (idx >= 0 && this.lyricsData.lines[idx].syllables) {
        const sIdx = activeSyllable(this.lyricsData.lines[idx], ms + off);
        const spans = this.lineEls[idx].children;
        for (let i = 0; i < spans.length; i++) spans[i].classList.toggle("is-lit", i <= sIdx);
      }
    }
  }

  private formatWallClock(): string {
    const c = this.store.get();
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    let hh = d.getHours();
    let suffix = "";
    if (c.cinematicClockFormat === "12h") {
      suffix = hh >= 12 ? " PM" : " AM";
      hh = hh % 12 || 12;
    }
    return `${c.cinematicClockFormat === "12h" ? hh : pad(hh)}:${pad(d.getMinutes())}${c.cinematicClockSeconds ? `:${pad(d.getSeconds())}` : ""}${suffix}`;
  }

  private formatWallDate(): string {
    return new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
  }

  private resetIdle(): void {
    if (!this.root) return;
    this.root.classList.remove("is-idle");
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const sec = this.store.get().cinematicIdleSec;
    if (sec > 0) {
      this.idleTimer = setTimeout(() => this.root?.classList.add("is-idle"), sec * 1000);
    }
  }

  close(): void {
    document.documentElement.classList.remove("ob-cine-open");
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (document.fullscreenElement === this.root) document.exitFullscreen?.().catch(() => {});
    this.scope?.dispose();
    this.scope = null;
    this.pos = null;
    this.dragging = false;
    this.seq++;
    this.root?.remove();
    this.root = null;
    this.prevFocus?.focus?.();
    this.prevFocus = null;
  }

  dispose(): void {
    this.close();
  }
}
