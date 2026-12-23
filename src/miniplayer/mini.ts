/**
 * Custom mini player in a Document Picture-in-Picture window (always on top, Chromium 116+).
 * Falls back (returns false) where the API or a user gesture is unavailable. Everything it creates
 * lives in the PiP document and is torn down on pagehide / dispose.
 */
import { h, safeImageUrl, setAttr, setText } from "../core/dom.ts";
import { icon, setIcon } from "../icons/index.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { artistLine } from "../platform/track.ts";
import { followProgress } from "../playback/progress.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { t } from "../i18n/index.ts";

const SIZE_KEY = "obsidian:mini-size";
const CSS = `
:root{color-scheme:dark}
*{box-sizing:border-box;margin:0}
html,body{height:100%;background:var(--bg);color:var(--text);font-family:"Segoe UI Variable Text","Segoe UI",sans-serif;overflow:hidden;user-select:none;-webkit-app-region:drag}
button,input{-webkit-app-region:no-drag}
.mp{--art:clamp(64px,min(46vh,34vw),240px);--fs:clamp(12px,min(3.4vh,2.6vw),20px);height:100%;display:grid;grid-template-columns:var(--art) 1fr;grid-template-rows:1fr auto;gap:calc(var(--fs)*.7) calc(var(--fs)*1.1);padding:calc(var(--fs)*1.1);font-size:var(--fs)}
.mp-art{width:var(--art);height:var(--art);border-radius:calc(var(--fs)*.7);object-fit:cover;background:var(--s2);align-self:center;-webkit-app-region:drag}
.mp-info{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:.15em}
.mp-title{font-size:1.15em;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-artist{color:var(--sub);font-size:.95em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-ctl{display:flex;align-items:center;gap:.2em;margin-top:.5em}
.mp button{display:grid;place-items:center;width:2.4em;height:2.4em;border:0;border-radius:.6em;background:transparent;color:var(--text);cursor:pointer}
.mp button:hover{background:var(--s2)}
.mp button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.mp button.on{color:var(--accent)}
.mp button.play{width:2.8em;height:2.8em;border-radius:50%;background:var(--text);color:var(--bg)}
.mp button.play:hover{background:var(--text);opacity:.88}
.mp-vol{display:flex;align-items:center;gap:.2em;margin-inline-start:auto;color:var(--sub)}
.mp-vol input{width:5.5em}
.mp-bar{grid-column:1/3;display:flex;align-items:center;gap:.6em;color:var(--sub);font-size:.8em;font-variant-numeric:tabular-nums}
.mp-bar input{flex:1;cursor:pointer}
input[type=range]{-webkit-appearance:none;appearance:none;height:.3em;border-radius:1em;background:linear-gradient(to right,var(--text) var(--p,0%),var(--s3) var(--p,0%))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:.9em;height:.9em;border-radius:50%;background:var(--text);opacity:0;transition:opacity .12s}
input[type=range]:hover::-webkit-slider-thumb,input[type=range]:focus-visible::-webkit-slider-thumb{opacity:1}
svg{width:1.5em;height:1.5em;fill:currentColor}
/* tall window: stack, big artwork */
@media (max-aspect-ratio:1/1){.mp{grid-template-columns:1fr;grid-template-rows:1fr auto auto;--art:clamp(64px,min(52vh,86vw),420px)}.mp-art{justify-self:center}.mp-bar{grid-column:1}.mp-info{align-items:center;text-align:center}.mp-title,.mp-artist{max-width:100%}.mp-ctl{justify-content:center}.mp-vol{display:none}}
/* small window: artwork + title + transport only */
@media (max-height:130px){.mp-artist,.mp-vol,.mp-bar span{display:none}.mp{--art:clamp(48px,70vh,96px)}}
@media (max-width:300px) and (min-aspect-ratio:1/1){.mp-vol,.mp-art{display:none}.mp{grid-template-columns:1fr}.mp-bar{grid-column:1}}
`;

export class MiniPlayer {
  private win: Window | null = null;
  private scope: Scope | null = null;
  private platform: SpotifyPlatform;
  constructor(platform: SpotifyPlatform) {
    this.platform = platform;
  }

  static supported(): boolean {
    return typeof window !== "undefined" && "documentPictureInPicture" in window;
  }

  get isOpen(): boolean {
    return !!this.win && !this.win.closed;
  }

  async toggle(): Promise<boolean> {
    if (this.isOpen) {
      this.close();
      return false;
    }
    return this.open();
  }

  async open(): Promise<boolean> {
    if (!MiniPlayer.supported()) {
      this.platform.notify(t("mini_unsupported"), true);
      return false;
    }
    try {
      const pip = await (window as any).documentPictureInPicture.requestWindow(this.savedSize());
      this.win = pip;
      this.build(pip.document);
      pip.addEventListener("pagehide", () => this.teardown());
      return true;
    } catch (e) {
      console.warn("[Obsidian] mini player failed", e);
      this.platform.notify(t("mini_unsupported"), true);
      return false;
    }
  }

  private savedSize(): { width: number; height: number } {
    try {
      const v = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
      if (v && v.width >= 200 && v.height >= 90) return { width: Math.round(v.width), height: Math.round(v.height) };
    } catch { /* default */ }
    return { width: 420, height: 180 };
  }

  private build(doc: Document): void {
    const scope = this.scope = new Scope("mini-player");
    // The window has its own document, so the theme's colours are copied, and copied again whenever the theme changes.
    const VARS = ["bg", "surface-2", "surface-3", "text", "subtext", "accent"];
    const paintTheme = () => {
      const rs = getComputedStyle(document.documentElement);
      for (const n of VARS) { const v = rs.getPropertyValue(`--ob-${n}`).trim(); if (v) doc.documentElement.style.setProperty(`--${({ "surface-2": "s2", "surface-3": "s3", subtext: "sub" } as Record<string, string>)[n] ?? n}`, v); }
    };
    const style = doc.createElement("style");
    style.textContent = `:root{--bg:#121214;--s2:#1d1d21;--text:#f4f4f5;--sub:#a1a1aa;--accent:#d4d4d8;--s3:#26262b}${CSS}`;
    doc.head.append(style);
    paintTheme();
    scope.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-ob-preset"] }, paintTheme);
    doc.title = "Obsidian";
    const win = doc.defaultView;
    let rz: ReturnType<typeof setTimeout> | null = null;
    win?.addEventListener("resize", () => {
      if (rz) clearTimeout(rz);
      rz = setTimeout(() => {
        try { localStorage.setItem(SIZE_KEY, JSON.stringify({ width: win.innerWidth, height: win.innerHeight })); } catch { /* storage unavailable */ }
      }, 300);
    });
    doc.addEventListener("keydown", (e) => {
      if (e.key === " " && !["BUTTON", "INPUT"].includes((e.target as HTMLElement)?.tagName)) { e.preventDefault(); this.platform.togglePlay(); }
      else if (e.key === "ArrowRight" && e.altKey) this.platform.next();
      else if (e.key === "ArrowLeft" && e.altKey) this.platform.prev();
    });

    const art = h("img", { class: "mp-art", alt: "" }) as HTMLImageElement;
    const title = h("div", { class: "mp-title" }, "");
    const artist = h("div", { class: "mp-artist" }, "");
    const btn = (name: Parameters<typeof icon>[0], label: string, fn: () => void, cls = "") =>
      h("button", { type: "button", class: cls, title: label, "aria-label": label, onClick: fn }, icon(name, { size: 24, fill: name === "play" || name === "prev" || name === "next" || name === "favorite" }));
    const shuf = btn("shuffle", t("dock_shuffle"), () => this.platform.toggleShuffle());
    const playBtn = btn("play", t("dock_play"), () => this.platform.togglePlay(), "play");
    const rep = btn("repeat", t("dock_repeat_off"), () => this.platform.cycleRepeat());
    const ctl = h("div", { class: "mp-ctl" }, shuf, btn("prev", t("dock_prev"), () => this.platform.prev()), playBtn, btn("next", t("dock_next"), () => this.platform.next()), rep);
    const heart = btn("favorite", t("dock_favorite_add"), () => this.platform.toggleHeart());
    const vol = h("input", { type: "range", min: 0, max: 100, value: 100, "aria-label": t("dock_volume") }) as HTMLInputElement;
    vol.addEventListener("input", () => { vol.style.setProperty("--p", `${vol.value}%`); this.platform.setVolume(Number(vol.value) / 100); });
    ctl.append(heart, h("div", { class: "mp-vol" }, icon("volume", { size: 20 }), vol));
    const cur = h("span", null, "0:00");
    const tot = h("span", null, "0:00");
    const seek = h("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": t("dock_seek") }) as HTMLInputElement;
    let seeking = false;
    seek.addEventListener("pointerdown", () => (seeking = true));
    seek.addEventListener("pointercancel", () => { seeking = false; });
    seek.addEventListener("input", () => { seek.style.setProperty("--p", `${Number(seek.value) / 10}%`); setText(cur, formatClock((Number(seek.value) / 1000) * pos.duration())); });
    seek.addEventListener("change", () => {
      seeking = false;
      const d = pos.duration();
      if (d <= 0) return;
      const ms = (Number(seek.value) / 1000) * d;
      this.platform.seek(ms);
      pos.jump(ms);
    });
    doc.body.append(h("div", { class: "mp" }, art, h("div", { class: "mp-info" }, title, artist, ctl), h("div", { class: "mp-bar" }, cur, seek, tot)));

    let lastUri = "";
    const sync = () => {
      const s = this.platform.snapshot();
      const tr = s.track;
      const id = tr ? `${tr.uri}|${tr.image}|${tr.title}` : "none";
      if (id !== lastUri) {
        lastUri = id;
        const img = safeImageUrl(tr?.image);
        if (img) art.src = img; else art.removeAttribute("src");
        setText(title, tr?.title || t(tr ? "unknown_track" : "no_track_playing"));
        title.title = tr?.title ?? "";
        setText(artist, tr ? artistLine(tr) : "");
      }
      const play = playBtn.querySelector("svg") as SVGSVGElement | null;
      if (play) setIcon(play, s.isPaused ? "play" : "pause", true);
      const lbl = t(s.isPaused ? "dock_play" : "dock_pause");
      setAttr(playBtn, "aria-label", lbl); setAttr(playBtn, "title", lbl);
      shuf.classList.toggle("on", s.shuffle);
      rep.classList.toggle("on", s.repeat > 0);
      const rsvg = rep.querySelector("svg") as SVGSVGElement | null;
      if (rsvg) setIcon(rsvg, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
      heart.classList.toggle("on", !!s.heart);
      if (doc.activeElement !== vol) { vol.value = String(s.muted ? 0 : Math.round(s.volume * 100)); vol.style.setProperty("--p", `${vol.value}%`); }
    };
    sync();
    for (const ev of ["song", "playpause", "state"] as const) scope.add(this.platform.events.on(ev, sync));
    const pos = followProgress(this.platform, scope, (p, d) => {
      setText(tot, formatClock(d));
      if (seeking) return;
      setText(cur, formatClock(p));
      seek.value = String(d > 0 ? Math.round((p / d) * 1000) : 0);
      seek.style.setProperty("--p", `${Number(seek.value) / 10}%`);
    }, { idle: () => doc.hidden }); // visible even while Spotify itself is minimised
  }

  private teardown(): void {
    this.scope?.dispose();
    this.scope = null;
    this.win = null;
  }

  close(): void {
    const w = this.win;
    this.teardown();
    try {
      w?.close();
    } catch {
      /* already closed */
    }
  }

  dispose(): void {
    this.close();
  }
}
