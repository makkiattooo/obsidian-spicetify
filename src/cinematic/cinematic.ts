/**
 * Cinematic: the current track over the whole window. The composition (`Config.cine`) decides where things stand; this file only
 * fills them. The picture moves with transforms alone, and nothing is drawn or timed while the window cannot be seen.
 */
import { h, replace, safeImageUrl, setAttr, setText } from "../core/dom.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import type { LyricsResult, SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import { artistLine } from "../platform/track.ts";
import { followProgress, type ProgressFollower } from "../playback/progress.ts";
import { activeLineIndex, activeSyllable, markLines } from "../playback/lyricsSync.ts";
import type { CineLook } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import type { VideoService } from "../playback/video.ts";
import { Button, IconButton, trapTab } from "../components/ui.ts";
import { cineAttrs, cineEditor, cineQuick, cineVars } from "../settings/editors.ts";

function build(p: SpotifyPlatform) {
  const img = (cls: string) => h("img", { class: cls, alt: "", decoding: "async" });
  const range = (label: string, max: number, cls = "") => h("input", { type: "range", class: `ob-seek ${cls}`.trim(), min: 0, max, value: 0, "aria-label": label });
  const playIcon = icon("play", { size: 32, fill: true });
  return {
    bg: img("ob-cine-bg-img"), art: img(""), title: h("h1", { class: "ob-cine-title" }), artist: h("p", { class: "ob-cine-artist" }), album: h("p", { class: "ob-cine-album" }), next: h("p", { class: "ob-cine-next" }),
    time: h("span", { class: "ob-cine-clock-time" }), date: h("span", { class: "ob-cine-clock-date" }), lyrics: h("div", { class: "ob-cine-lyrics", tabindex: "-1" }),
    elapsed: h("span", { class: "ob-dock-time" }, "0:00"), total: h("span", { class: "ob-dock-time is-right" }, "0:00"), seek: range(t("dock_seek"), 1000), vol: range(t("dock_volume"), 100, "ob-dock-vol-slider"), edge: h("i", { class: "ob-cine-edge", "aria-hidden": "true" }),
    playIcon, play: h("button", { type: "button", class: "ob-cine-play", onClick: () => p.togglePlay() }, playIcon),
    shuffle: IconButton("shuffle", t("dock_shuffle"), () => p.toggleShuffle(), { size: 24 }), repeat: IconButton("repeat", t("dock_repeat_off"), () => p.cycleRepeat(), { size: 24 }),
    like: IconButton("favorite", t("dock_favorite_add"), () => p.toggleHeart(), { size: 24 }),
  };
}

export class CinematicView {
  private root: HTMLElement | null = null;
  /** Holds the picture and, beside it, the settings: styles of the running composition must not reach the miniatures in there. */
  private host: HTMLElement | null = null;
  private scope: Scope | null = null;
  private ui!: ReturnType<typeof build>;
  private pos: ProgressFollower | null = null;
  private dragging = false;
  private seq = 0;
  private prevFocus: HTMLElement | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private lyrics: LyricsResult | null = null;
  private lines: HTMLButtonElement[] = [];
  private line = -2;
  private duration = 0;
  /** Built on first use and kept, so opening it again only slides it in. */
  private panel: { el: HTMLElement; show: (page: "quick" | "full") => void; page: "quick" | "full"; quick: () => void } | null = null;
  private panelOn = false;
  private platform: SpotifyPlatform;
  private store: ConfigStore;
  private video: VideoService | null;
  private place = "";
  private release: (() => void) | null = null;
  constructor(platform: SpotifyPlatform, store: ConfigStore, video: VideoService | null = null) { this.platform = platform; this.store = store; this.video = video; }

  /** Gives the picture the place the composition asks for; without a video the cover stays. */
  private stageVideo(): void {
    const want = this.root ? this.look.video : "off";
    if (want !== this.place) {
      this.release?.();
      this.release = null;
      this.place = want;
      const host = want === "off" ? null : this.root!.querySelector<HTMLElement>(want === "fill" ? ".ob-cine-bg" : ".ob-cine-art");
      if (host && this.video) this.release = this.video.offer("cinematic", host);
    }
    const s = this.video?.get();
    this.root?.classList.toggle("has-video", !!s?.playing && s.surface === "cinematic");
  }

  get isOpen(): boolean { return !!this.root; }
  private get look(): CineLook { return this.store.get().cine; }
  toggle(): void { if (this.root) this.close(); else this.open(); }

  open(): void {
    if (this.root || typeof document === "undefined") return;
    this.prevFocus = document.activeElement as HTMLElement | null;
    const s = this.scope = new Scope("cinematic"), ui = this.ui = build(this.platform);
    const full = IconButton("fullscreen", t("dock_fullscreen"), () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else this.host?.requestFullscreen?.().catch(() => {}); }, { size: 24 });
    const exit = IconButton("close", t("cine_exit"), () => this.close(), { size: 24 });
    const tune = IconButton("tune", t("cine.editor"), () => this.togglePanel(tune), { size: 24 });
    const root = this.root = h("div", { class: "ob-cine" },
      h("div", { class: "ob-cine-bg", "aria-hidden": "true" }, ui.bg),
      h("div", { class: "ob-cine-frame" },
        h("div", { class: "ob-cine-clock" }, ui.time, ui.date),
        h("div", { class: "ob-cine-stage" },
          h("div", { class: "ob-cine-main" }, h("div", { class: "ob-cine-art" }, ui.art), h("div", { class: "ob-cine-meta" }, ui.title, ui.artist, ui.album, ui.next)),
          ui.lyrics),
        h("footer", { class: "ob-cine-foot" },
          h("div", { class: "ob-cine-seek" }, ui.elapsed, ui.seek, ui.total),
          h("div", { class: "ob-cine-row" }, h("div", { class: "ob-cine-side" }, ui.like),
            h("div", { class: "ob-cine-controls" }, ui.shuffle, IconButton("prev", t("dock_prev"), () => this.platform.prev(), { size: 28, fill: true }), ui.play, IconButton("next", t("dock_next"), () => this.platform.next(), { size: 28, fill: true }), ui.repeat),
            h("div", { class: "ob-cine-side is-end" }, IconButton("volume", t("dock_mute"), () => this.platform.toggleMute(), { size: 20 }), ui.vol))),
        ui.edge),
      h("header", { class: "ob-cine-top is-start" }, tune), h("header", { class: "ob-cine-top" }, full, exit));
    const host = this.host = h("section", { class: "ob-cine-host", role: "dialog", "aria-modal": "true", "aria-label": t("nav_cinematic") }, root);

    s.on(ui.seek, "change", () => { this.dragging = false; if (this.duration <= 0) return; const ms = (Number(ui.seek.value) / 1000) * this.duration; this.platform.seek(ms); this.pos?.jump(ms); });
    s.on(ui.seek, "input", () => { this.dragging = true; ui.seek.style.setProperty("--ob-pct", `${Number(ui.seek.value) / 10}%`); setText(ui.elapsed, formatClock((Number(ui.seek.value) / 1000) * this.duration)); });
    for (const ev of ["pointercancel", "blur"] as const) s.on(ui.seek, ev, () => { this.dragging = false; });
    s.on(ui.vol, "input", () => { ui.vol.style.setProperty("--ob-pct", `${ui.vol.value}%`); this.platform.setVolume(Number(ui.vol.value) / 100); });

    let mx = -1, my = -1;
    s.on(host, "pointermove", (e) => { if (e.clientX === mx && e.clientY === my) return; mx = e.clientX; my = e.clientY; this.wake(); }); // a moving page also reports pointer moves
    s.on(host, "pointerdown", () => this.wake());
    s.on(document, "keydown", (e) => this.key(e, tune));
    s.on(document, "visibilitychange", () => this.root?.classList.toggle("is-hidden", document.hidden));
    s.add(this.platform.events.on("song", (x) => void this.track(x)));
    s.add(this.platform.events.on("queue", () => this.upNext()));
    for (const ev of ["playpause", "state"] as const) s.add(this.platform.events.on(ev, (x) => this.controls(x)));
    s.add(this.store.events.on("change", ({ keys }) => {
      if (keys.includes("language")) { this.close(); this.open(); return; }
      if (keys.includes("cine")) { this.style(); this.stageVideo(); this.wake(); }
    }));
    this.pos = followProgress(this.platform, s, (ms, dur) => this.paint(ms, dur), { everyMs: 200 });
    s.interval(() => this.clock(), 1000);
    if (this.video) s.add(this.video.events.on("change", () => { this.stageVideo(); if (this.panelOn) this.panel?.quick(); }));
    this.style();
    document.body.append(host);
    document.documentElement.classList.add("ob-cine-open");
    this.stageVideo();
    if (this.store.get().video.auto && this.video?.mayAuto && this.video.get().canVideo) void this.video.to("video");
    void this.track(this.platform.snapshot());
    this.wake();
    exit.focus();
    if (this.store.get().cinematicFullscreen && !document.fullscreenElement) host.requestFullscreen?.().catch(() => {});
  }

  /** Applies the composition to what is already there; nothing is rebuilt, so the lyrics keep their place. */
  private style(): void {
    const r = this.root, l = this.look;
    if (!r) return;
    for (const [k, v] of Object.entries(cineAttrs(l))) setAttr(r, k, v);
    for (const [k, v] of Object.entries(cineVars(l))) r.style.setProperty(k, v);
    r.classList.toggle("keep-cursor", !l.hideCursor);
    this.ui.artist.hidden = !l.artist; this.ui.album.hidden = !l.album; this.ui.next.hidden = !l.next;
    this.clock();
    this.upNext();
    this.line = -2; // the place of the active line depends on the font
    this.pos?.sync();
  }

  private makePanel(btn: HTMLElement): NonNullable<CinematicView["panel"]> {
    const now = () => { const x = this.platform.snapshot().track; return { image: safeImageUrl(x?.image), title: x?.title ?? "", artist: x ? artistLine(x) : "" }; };
    const base = { get: () => this.store.get(), save: (p: Partial<ReturnType<ConfigStore["get"]>>) => { this.store.update(p); }, now };
    const title = h("h2"), back = IconButton("back", t("cine.quick"), () => { panel.show("quick"); el.querySelector<HTMLElement>(".ob-cine-panel-body button")?.focus(); }, { size: 20 }), body = h("div", { class: "ob-cine-panel-body" });
    const el = h("aside", { class: "ob-cine-panel" }, h("header", null, back, title, IconButton("close", t("close"), () => this.togglePanel(btn), { size: 20 })), body);
    const quick = cineQuick({ ...base, video: () => this.video?.get() ?? null, toVideo: (on) => void this.video?.to(on ? "video" : "audio"), advanced: () => { panel.show("full"); body.querySelector<HTMLElement>("button")?.focus(); } });
    const panel: NonNullable<CinematicView["panel"]> = {
      el, page: "quick", quick: () => { if (panel.page === "quick") quick.draw(); },
      show: (page) => {
        panel.page = page;
        el.classList.toggle("is-full", page === "full");
        back.hidden = page === "quick";
        setText(title, t(page === "full" ? "set.sec.advanced" : "nav_cinematic"));
        setAttr(el, "aria-label", t(page === "full" ? "set.sec.advanced" : "cine.quick"));
        if (page === "quick") quick.draw();
        replace(body, page === "full" ? cineEditor(base) : quick.el);
        body.scrollTop = 0;
      },
    };
    return panel;
  }
  private togglePanel(btn: HTMLElement): void {
    const on = this.panelOn = !this.panelOn;
    setAttr(btn, "aria-expanded", String(on));
    if (!on) { this.panel?.el.classList.remove("is-open"); this.panel?.el.setAttribute("inert", ""); btn.focus(); this.wake(); return; }
    if (!this.panel) { this.panel = this.makePanel(btn); this.host?.append(this.panel.el); }
    const { el, show } = this.panel;
    show("quick");
    el.removeAttribute("inert");
    void el.offsetWidth; // the closed state has to be laid out once, or there is nothing to slide from
    el.classList.add("is-open");
    this.wake();
    el.querySelector<HTMLElement>(".ob-cine-panel-body button")?.focus();
  }

  private key(e: KeyboardEvent, tune: HTMLElement): void {
    this.wake();
    if (e.defaultPrevented || !this.root) return;
    const tag = (e.target as HTMLElement)?.tagName ?? "", typing = tag === "INPUT" || tag === "SELECT";
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation(); // the app-wide Escape handler must not close something else too
      if (this.panelOn && this.panel?.page === "full") { this.panel.show("quick"); this.panel.el.querySelector<HTMLElement>(".ob-cine-panel-body button")?.focus(); } else if (this.panelOn) this.togglePanel(tune); else this.close();
    } else if (e.key === "Tab") trapTab(e, this.host!);
    else if (typing || e.ctrlKey || e.altKey || e.metaKey) return;
    else if (e.key === " " && tag !== "BUTTON") { e.preventDefault(); this.platform.togglePlay(); }
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !this.panelOn) { e.preventDefault(); if (e.shiftKey) { if (e.key === "ArrowRight") this.platform.next(); else this.platform.prev(); } else { const ms = Math.max(0, Math.min(this.duration, this.platform.progress() + (e.key === "ArrowRight" ? 5000 : -5000))); this.platform.seek(ms); this.pos?.jump(ms); } }
  }

  private async track(snap: PlayerSnapshot): Promise<void> {
    if (!this.root) return;
    this.controls(snap);
    const { ui } = this, tr = snap.track, n = ++this.seq;
    this.lyrics = null; // never highlight the previous track's lines
    this.lines = [];
    this.line = -2;
    const img = safeImageUrl(tr?.image);
    for (const el of [ui.art, ui.bg]) { el.style.visibility = img ? "" : "hidden"; if (img) { if (el.src !== img) el.src = img; } else el.removeAttribute("src"); }
    setText(ui.title, tr ? tr.title || t("unknown_track") : t("no_track_playing"));
    ui.title.classList.toggle("is-long", (tr?.title.length ?? 0) > 32);
    setText(ui.artist, tr ? artistLine(tr) || t("unknown_artist") : "");
    setText(ui.album, tr?.album ?? "");
    this.upNext();
    if (this.panelOn) this.panel?.quick();
    this.root.classList.remove("no-lyrics");
    replace(ui.lyrics);
    if (!tr) { this.root.classList.add("no-lyrics"); return; }
    const res = await this.platform.lyrics(tr.uri, tr);
    if (!this.root || n !== this.seq) return;
    this.lyrics = res;
    if (res.status !== "synced" && res.status !== "unsynced") {
      // without lyrics the composition closes the gap instead of showing an empty half
      this.root.classList.add("no-lyrics");
      replace(ui.lyrics, h("p", { class: "ob-cine-note" }, t(res.status === "none" ? "center_lyrics_none" : res.status === "error" ? "center_lyrics_error" : "center_lyrics_unavailable")), res.status === "error" ? Button(t("home.mod.lyricsRetry"), () => void this.track(this.platform.snapshot()), { iconName: "refresh" }) : null);
      return;
    }
    this.root.classList.toggle("is-unsynced", res.status === "unsynced");
    this.lines = res.lines.map((l) => h("button", { type: "button", class: "ob-cine-line", tabindex: res.status === "synced" ? undefined : "-1", onClick: () => { if (res.status === "synced") { this.platform.seek(l.startMs); this.pos?.jump(l.startMs); } } }, ...(l.syllables?.length ? l.syllables.map((x) => h("span", { class: "ob-cine-syl" }, x.text)) : [l.text.trim() || "♪"])));
    replace(ui.lyrics, ...this.lines);
    ui.lyrics.scrollTop = 0;
    this.pos?.sync();
  }

  private upNext(): void {
    if (!this.look.next || !this.root) return;
    const next = this.platform.queue().next[0];
    setText(this.ui.next, next ? t("cine.nextUp", { name: `${next.title} — ${artistLine(next)}` }) : "");
  }

  private controls(s: PlayerSnapshot): void {
    const { ui } = this;
    if (!this.root) return;
    if (document.activeElement !== ui.vol) { const v = s.muted ? 0 : Math.round(s.volume * 100); ui.vol.value = String(v); ui.vol.style.setProperty("--ob-pct", `${v}%`); }
    setIcon(ui.playIcon, s.isPaused ? "play" : "pause", true);
    setAttr(ui.play, "aria-label", t(s.isPaused ? "dock_play" : "dock_pause"));
    this.root.classList.toggle("is-paused", s.isPaused);
    const mark = (b: HTMLElement, on: boolean) => { b.classList.toggle("is-active", on); setAttr(b, "aria-pressed", String(on)); };
    mark(ui.shuffle, s.shuffle); mark(ui.repeat, s.repeat > 0); mark(ui.like, s.heart === true);
    ui.like.hidden = s.heart === null;
    setAttr(ui.like, "aria-label", t(s.heart ? "dock_favorite_remove" : "dock_favorite_add"));
    ui.like.classList.add("ob-heart");
    setIcon(ui.like.querySelector("svg")!, "favorite", s.heart === true);
    setIcon(ui.repeat.querySelector("svg")!, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
    setAttr(ui.repeat, "aria-label", t(s.repeat === 2 ? "dock_repeat_track" : s.repeat === 1 ? "dock_repeat_context" : "dock_repeat_off"));
  }

  private paint(ms: number, dur: number): void {
    const { ui } = this;
    if (!this.root) return;
    this.duration = dur;
    const pct = dur > 0 ? Math.min(100, (ms / dur) * 100) : 0;
    if (this.look.progress === "edge") ui.edge.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
    setText(ui.total, formatClock(dur));
    if (!this.dragging) { ui.seek.value = String(Math.round(pct * 10)); ui.seek.style.setProperty("--ob-pct", `${pct.toFixed(1)}%`); setText(ui.elapsed, formatClock(ms)); }
    const ly = this.lyrics;
    if (ly?.status !== "synced" || !this.lines.length || this.look.lyrics === "hidden") return;
    const off = this.store.get().cinematicOffsetMs, i = activeLineIndex(ly.lines, ms, off);
    if (i !== this.line) {
      const first = this.line === -2;
      markLines(this.lines, this.line, i, "is-active", "");
      this.line = i;
      const el = this.lines[Math.max(0, i)];
      if (el && this.look.lyrics !== "line") ui.lyrics.scrollTo({ top: el.offsetTop - ui.lyrics.clientHeight * 0.42 + el.clientHeight / 2, behavior: first ? "auto" : "smooth" });
    }
    if (i >= 0 && ly.lines[i].syllables) { const at = activeSyllable(ly.lines[i], ms + off); [...this.lines[i].children].forEach((x, k) => x.classList.toggle("is-lit", k <= at)); }
  }

  private clock(): void {
    const l = this.look;
    if (!l.clock || !this.root) return;
    const now = new Date();
    setText(this.ui.time, now.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: l.clockSeconds ? "2-digit" : undefined, hour12: l.clock12 }));
    this.ui.date.hidden = !l.clockDate;
    setText(this.ui.date, now.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" }));
  }

  private wake(): void {
    if (!this.root) return;
    this.root.classList.remove("is-idle");
    clearTimeout(this.idle);
    if (this.look.idleSec > 0 && !this.panelOn) this.idle = setTimeout(() => this.root?.classList.add("is-idle"), this.look.idleSec * 1000);
  }

  close(): void {
    document.documentElement.classList.remove("ob-cine-open");
    clearTimeout(this.idle);
    if (document.fullscreenElement === this.host && this.host) document.exitFullscreen?.().catch(() => {});
    this.release?.();
    this.release = null; this.place = "";
    this.scope?.dispose();
    this.scope = null; this.pos = null; this.panel = null; this.panelOn = false; this.dragging = false;
    this.seq++;
    this.host?.remove();
    this.host = this.root = null;
    this.prevFocus?.focus?.();
    this.prevFocus = null;
  }
  dispose(): void { this.close(); }
}
