/**
 * Obsidian Playback Dock — Complete Rebuild.
 * Geometrically centered 3-section player with 5 distinct layouts, smooth
 * rAF-interpolated seek updates (no full dock rerenders on progress), and
 * graceful fallback to Spotify's native bar when disabled.
 */
import { h, setText } from "../core/dom.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import { artistLine } from "../platform/track.ts";
import { ProgressClock } from "../playback/lyricsSync.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import type { ConfigStore } from "../state/store.ts";

export interface DockCallbacks {
  openCinematic: () => void;
  toggleCenter: (tab?: "now" | "lyrics" | "queue") => void;
  openShufflePreview: () => void;
  openSleepSettings: () => void;
}

export class PlaybackDock {
  private scope = new Scope("playback-dock");
  private root: HTMLElement | null = null;
  private clock = new ProgressClock();
  private draggingSeek = false;
  private raf = 0;

  // Cached element refs (updated in place without rebuilding DOM)
  private artImg!: HTMLImageElement;
  private titleBtn!: HTMLButtonElement;
  private artistBtn!: HTMLButtonElement;
  private albumEl!: HTMLElement;
  private favBtn!: HTMLButtonElement;
  private favIcon!: SVGSVGElement;
  private shuffleBtn!: HTMLButtonElement;
  private shuffleIcon!: SVGSVGElement;
  private playBtn!: HTMLButtonElement;
  private playIcon!: SVGSVGElement;
  private repeatBtn!: HTMLButtonElement;
  private repeatIcon!: SVGSVGElement;
  private elapsedEl!: HTMLElement;
  private totalBtn!: HTMLButtonElement;
  private seekInput!: HTMLInputElement;
  private volBtn!: HTMLButtonElement;
  private volIcon!: SVGSVGElement;
  private volInput!: HTMLInputElement;
  private timerBadge!: HTMLButtonElement;
  private lyricsBtn!: HTMLButtonElement;
  private queueBtn!: HTMLButtonElement;
  private connectBtn!: HTMLButtonElement;
  private cineBtn!: HTMLButtonElement;
  private fsBtn!: HTMLButtonElement;

  private lastSnap: PlayerSnapshot | null = null;
  private durationMs = 0;

  private platform: SpotifyPlatform;
  private store: ConfigStore;
  private timer: SleepTimer;
  private cb: DockCallbacks;
  constructor(platform: SpotifyPlatform, store: ConfigStore, timer: SleepTimer, cb: DockCallbacks) {
    this.platform = platform;
    this.store = store;
    this.timer = timer;
    this.cb = cb;
  }

  init(): void {
    this.syncMount();
    this.scope.add(this.store.events.on("change", ({ keys }) => {
      if (keys.includes("dockEnabled")) this.syncMount();
      else if (this.root) this.syncVisibility();
    }));
    this.scope.add(this.platform.events.on("song", (s) => this.updateState(s)));
    this.scope.add(this.platform.events.on("playpause", (s) => this.updateState(s)));
    this.scope.add(this.platform.events.on("progress", (ms) => {
      const paused = this.lastSnap?.isPaused ?? true;
      this.clock.set(ms, !paused);
      if (!this.draggingSeek) this.paintProgress(ms);
    }));
    this.scope.add(this.timer.events.on("change", () => this.paintTimer()));
    this.scope.on(document, "visibilitychange", () => this.syncLoop());

    if (!this.root && this.store.get().dockEnabled) {
      let tries = 0;
      const stop = this.scope.interval(() => {
        this.syncMount();
        tries++;
        if (this.root || tries >= 25) stop();
      }, 350);
    }
  }

  private syncMount(): void {
    const enabled = this.store.get().dockEnabled;
    if (!enabled) {
      this.unmount();
      return;
    }
    if (this.root?.isConnected) return;
    const host = q("nowPlayingBar");
    if (!host) return;
    this.build();
    host.append(this.root!);
    this.syncVisibility();
    this.updateState(this.platform.snapshot());
    this.paintTimer();
  }

  private unmount(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.root?.remove();
    this.root = null;
  }

  private build(): void {
    this.artImg = h("img", { alt: "", decoding: "async" });
    const artBtn = h("button", { type: "button", class: "ob-dock-art", "aria-label": t("s_artworkClick"), onClick: () => this.onArtworkClick() }, this.artImg);

    this.titleBtn = h("button", { type: "button", class: "ob-dock-title", onClick: () => {
      const uri = this.lastSnap?.track?.albumUri;
      const path = uri ? this.platform.uriToPath(uri) : null;
      if (path) this.platform.navigate(path);
    } }, t("no_track_playing"));
    this.artistBtn = h("button", { type: "button", class: "ob-dock-artist", onClick: () => {
      const uri = this.lastSnap?.track?.artists[0]?.uri;
      const path = uri ? this.platform.uriToPath(uri) : null;
      if (path) this.platform.navigate(path);
    } });
    this.albumEl = h("span", { class: "ob-dock-album" });

    this.favIcon = icon("favorite", { size: 20 });
    this.favBtn = h("button", { type: "button", class: "ob-icon-btn", "aria-label": t("dock_favorite_add"), onClick: () => {
      this.platform.toggleHeart();
      setTimeout(() => this.updateState(this.platform.snapshot()), 120);
    } }, this.favIcon);

    const left = h("div", { class: "ob-dock-left" }, artBtn, h("div", { class: "ob-dock-meta" }, this.titleBtn, this.artistBtn, this.albumEl), this.favBtn);

    // Center
    this.shuffleIcon = icon("shuffle", { size: 20 });
    this.shuffleBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-ctrl", title: t("dock_shuffle"), "aria-label": t("dock_shuffle"), onClick: () => {
      if (this.store.get().shuffleMode !== "native") this.cb.openShufflePreview();
      else {
        this.platform.toggleShuffle();
        setTimeout(() => this.updateState(this.platform.snapshot()), 100);
      }
    } }, this.shuffleIcon);

    const prevBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-ctrl", title: t("dock_prev"), "aria-label": t("dock_prev"), onClick: () => this.platform.prev() }, icon("prev", { size: 24, fill: true }));
    this.playIcon = icon("play", { size: 28, fill: true });
    this.playBtn = h("button", { type: "button", class: "ob-dock-play", title: t("dock_play"), "aria-label": t("dock_play"), onClick: () => this.platform.togglePlay() }, this.playIcon);
    const nextBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-ctrl", title: t("dock_next"), "aria-label": t("dock_next"), onClick: () => this.platform.next() }, icon("next", { size: 24, fill: true }));

    this.repeatIcon = icon("repeat", { size: 20 });
    this.repeatBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-ctrl", title: t("dock_repeat_off"), "aria-label": t("dock_repeat_off"), onClick: () => {
      this.platform.cycleRepeat();
      setTimeout(() => this.updateState(this.platform.snapshot()), 100);
    } }, this.repeatIcon);

    this.elapsedEl = h("span", { class: "ob-dock-time" }, "0:00");
    this.seekInput = h("input", { type: "range", class: "ob-seek", min: 0, max: 1000, value: 0, "aria-label": t("dock_seek") });
    this.seekInput.addEventListener("pointerdown", () => { this.draggingSeek = true; });
    this.seekInput.addEventListener("input", () => {
      const ms = (Number(this.seekInput.value) / 1000) * this.durationMs;
      this.paintProgress(ms);
    });
    this.seekInput.addEventListener("change", () => {
      this.draggingSeek = false;
      const ms = (Number(this.seekInput.value) / 1000) * this.durationMs;
      this.platform.seek(ms);
      this.clock.set(ms, !(this.lastSnap?.isPaused ?? true));
    });
    this.totalBtn = h("button", { type: "button", class: "ob-dock-time is-right", title: t("dock_time_toggle"), onClick: () => {
      const next = this.store.get().timeDisplay === "total" ? "remaining" : "total";
      this.store.update({ timeDisplay: next });
      this.paintProgress(this.clock.get());
    } }, "0:00");

    const center = h(
      "div",
      { class: "ob-dock-center" },
      h("div", { class: "ob-dock-controls" }, this.shuffleBtn, prevBtn, this.playBtn, nextBtn, this.repeatBtn),
      h("div", { class: "ob-dock-seek-row" }, this.elapsedEl, this.seekInput, this.totalBtn),
    );

    // Right
    this.timerBadge = h("button", { type: "button", class: "ob-dock-timer-badge", style: "display:none", title: t("sleep_title"), onClick: () => this.cb.openSleepSettings() }, icon("timer", { size: 16 }), h("span", null, ""));
    this.lyricsBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-hide-narrow", title: t("dock_lyrics"), "aria-label": t("dock_lyrics"), onClick: () => this.cb.toggleCenter("lyrics") }, icon("lyrics", { size: 20 }));
    this.queueBtn = h("button", { type: "button", class: "ob-icon-btn", title: t("dock_queue"), "aria-label": t("dock_queue"), onClick: () => this.cb.toggleCenter("queue") }, icon("queue", { size: 20 }));
    this.connectBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-hide-narrow", title: t("dock_connect"), "aria-label": t("dock_connect"), onClick: () => this.platform.clickNative("connectButton") }, icon("connect", { size: 20 }));

    this.volIcon = icon("volume", { size: 20 });
    this.volBtn = h("button", { type: "button", class: "ob-icon-btn", title: t("dock_mute"), "aria-label": t("dock_mute"), onClick: () => {
      this.platform.toggleMute();
      setTimeout(() => this.updateState(this.platform.snapshot()), 80);
    } }, this.volIcon);
    this.volInput = h("input", { type: "range", class: "ob-seek ob-dock-vol-slider", min: 0, max: 100, value: 100, "aria-label": t("dock_volume") });
    this.volInput.addEventListener("input", () => {
      const v = Number(this.volInput.value) / 100;
      this.volInput.style.setProperty("--ob-pct", `${this.volInput.value}%`);
      this.platform.setVolume(v);
      this.paintVolume(v, v === 0);
    });

    this.cineBtn = h("button", { type: "button", class: "ob-icon-btn", title: t("dock_cinematic"), "aria-label": t("dock_cinematic"), onClick: () => this.cb.openCinematic() }, icon("cinematic", { size: 20 }));
    this.fsBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-hide-narrow", title: t("dock_fullscreen"), "aria-label": t("dock_fullscreen"), onClick: () => {
      if (!this.platform.clickNative("fullscreenButton")) {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } }, icon("fullscreen", { size: 20 }));

    const right = h(
      "div",
      { class: "ob-dock-right" },
      this.timerBadge,
      this.lyricsBtn,
      this.queueBtn,
      this.connectBtn,
      h("div", { class: "ob-dock-vol" }, this.volBtn, this.volInput),
      this.cineBtn,
      this.fsBtn,
    );

    this.root = h("section", { class: "ob-dock", role: "region", "aria-label": t("cat_dock") }, left, center, right);
  }

  private onArtworkClick(): void {
    const action = this.store.get().artworkClickAction;
    if (action === "cinematic") this.cb.openCinematic();
    else if (action === "center") this.cb.toggleCenter("now");
    else {
      const uri = this.lastSnap?.track?.albumUri;
      const path = uri ? this.platform.uriToPath(uri) : null;
      if (path) this.platform.navigate(path);
    }
  }

  private syncVisibility(): void {
    if (!this.root) return;
    const c = this.store.get();
    this.albumEl.style.display = c.dockShowAlbum ? "" : "none";
    this.lyricsBtn.style.display = c.dockShowLyrics ? "" : "none";
    this.queueBtn.style.display = c.dockShowQueue ? "" : "none";
    this.connectBtn.style.display = c.dockShowConnect ? "" : "none";
    this.cineBtn.style.display = c.dockShowCinematic ? "" : "none";
    this.fsBtn.style.display = c.dockShowFullscreen ? "" : "none";
    const smart = c.shuffleMode !== "native";
    setIcon(this.shuffleIcon, smart ? "smartShuffle" : "shuffle", smart || !!this.lastSnap?.shuffle);
    this.shuffleBtn.classList.toggle("is-active", smart || !!this.lastSnap?.shuffle);
    this.shuffleBtn.title = smart ? `${t("dock_smart_shuffle")}: ${t(`shuffle_mode_${c.shuffleMode}`)}` : t("dock_shuffle");
  }

  updateState(s: PlayerSnapshot): void {
    this.lastSnap = s;
    if (!this.root) return;
    const tr = s.track;
    if (tr) {
      if (tr.image && this.artImg.src !== tr.image) this.artImg.src = tr.image;
      setText(this.titleBtn, tr.title || t("unknown_track"));
      setText(this.artistBtn, artistLine(tr) || t("unknown_artist"));
      setText(this.albumEl, tr.album);
    } else {
      setText(this.titleBtn, t("no_track_playing"));
      setText(this.artistBtn, "");
      setText(this.albumEl, "");
    }

    this.durationMs = tr?.durationMs || this.platform.duration();
    const prog = this.platform.progress();
    this.clock.set(prog, !s.isPaused);
    if (!this.draggingSeek) this.paintProgress(prog);

    setIcon(this.playIcon, s.isPaused ? "play" : "pause", true);
    this.playBtn.title = s.isPaused ? t("dock_play") : t("dock_pause");
    this.playBtn.setAttribute("aria-label", this.playBtn.title);

    if (s.heart !== null) {
      this.favBtn.style.display = "";
      setIcon(this.favIcon, "favorite", s.heart);
      this.favBtn.classList.toggle("is-active", s.heart);
      this.favBtn.setAttribute("aria-label", s.heart ? t("dock_favorite_remove") : t("dock_favorite_add"));
    } else {
      this.favBtn.style.display = "none";
    }

    const smart = this.store.get().shuffleMode !== "native";
    setIcon(this.shuffleIcon, smart ? "smartShuffle" : "shuffle", smart || s.shuffle);
    this.shuffleBtn.classList.toggle("is-active", smart || s.shuffle);

    setIcon(this.repeatIcon, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
    this.repeatBtn.classList.toggle("is-active", s.repeat > 0);
    const repLbl = s.repeat === 2 ? t("dock_repeat_track") : s.repeat === 1 ? t("dock_repeat_context") : t("dock_repeat_off");
    this.repeatBtn.title = repLbl;
    this.repeatBtn.setAttribute("aria-label", repLbl);

    this.paintVolume(s.volume, s.muted);
    this.syncLoop();
  }

  private paintVolume(vol: number, muted: boolean): void {
    const pct = muted ? 0 : Math.round(vol * 100);
    this.volInput.value = String(pct);
    this.volInput.style.setProperty("--ob-pct", `${pct}%`);
    setIcon(this.volIcon, muted || pct === 0 ? "mute" : pct < 45 ? "volumeLow" : "volume");
    this.volBtn.title = muted ? t("dock_unmute") : t("dock_mute");
  }

  private paintProgress(ms: number): void {
    const clamped = Math.max(0, Math.min(this.durationMs || ms, ms));
    const pct = this.durationMs > 0 ? (clamped / this.durationMs) * 100 : 0;
    this.seekInput.value = String(Math.round(pct * 10));
    this.seekInput.style.setProperty("--ob-pct", `${pct.toFixed(2)}%`);
    setText(this.elapsedEl, formatClock(clamped));
    const rightText = this.store.get().timeDisplay === "remaining" && this.durationMs > 0
      ? `-${formatClock(Math.max(0, this.durationMs - clamped))}`
      : formatClock(this.durationMs);
    setText(this.totalBtn, rightText);
  }

  private paintTimer(): void {
    if (!this.root) return;
    const st = this.timer.get();
    if (st.mode === "off") {
      this.timerBadge.style.display = "none";
      return;
    }
    this.timerBadge.style.display = "";
    const span = this.timerBadge.lastElementChild!;
    if (st.mode === "duration") setText(span, formatClock(this.timer.remainingMs()));
    else if (st.mode === "end_track") setText(span, t("sleep_end_track"));
    else setText(span, t("sleep_end_queue"));
  }

  private syncLoop(): void {
    const shouldRun = !!this.root && !this.lastSnap?.isPaused && document.visibilityState !== "hidden" && this.store.get().performanceMode !== "maximum";
    if (shouldRun && !this.raf && typeof requestAnimationFrame === "function") {
      let lastPaint = 0;
      const step = (ts: number) => {
        if (ts - lastPaint >= 250 && !this.draggingSeek) {
          lastPaint = ts;
          this.paintProgress(this.clock.get());
        }
        this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    } else if (!shouldRun && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  dispose(): void {
    this.unmount();
    this.scope.dispose();
  }
}
