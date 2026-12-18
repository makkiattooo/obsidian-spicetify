/**
 * Custom mini player in a Document Picture-in-Picture window (always on top, Chromium 116+).
 * Falls back (returns false) where the API or a user gesture is unavailable. Everything it creates
 * lives in the PiP document and is torn down on pagehide / dispose.
 */
import { h, setText } from "../core/dom.ts";
import { icon, setIcon } from "../icons/index.ts";
import { formatClock } from "../core/format.ts";
import { artistLine } from "../platform/track.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { t } from "../i18n/index.ts";

const CSS = `
:root{color-scheme:dark}
*{box-sizing:border-box;margin:0}
html,body{height:100%;background:var(--bg);color:var(--text);font:13px/1.3 "Segoe UI Variable Text","Segoe UI",sans-serif;overflow:hidden;user-select:none}
.mp{display:grid;grid-template-columns:auto 1fr;grid-template-rows:1fr auto;gap:10px 14px;height:100%;padding:14px}
.mp-art{grid-row:1/2;width:84px;height:84px;border-radius:10px;object-fit:cover;background:var(--s2)}
.mp-info{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:2px}
.mp-title{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-artist{color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-ctl{display:flex;align-items:center;gap:4px;margin-top:6px}
.mp button{display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:8px;background:transparent;color:var(--text);cursor:pointer}
.mp button:hover{background:var(--s2)}
.mp button.on{color:var(--accent)}
.mp button.play{width:40px;height:40px;border-radius:50%;background:var(--text);color:var(--bg)}
.mp button.play:hover{background:var(--text);opacity:.88}
.mp-bar{grid-column:1/3;display:flex;align-items:center;gap:8px;color:var(--sub);font-size:11px;font-variant-numeric:tabular-nums}
.mp-bar input{flex:1;height:4px;accent-color:var(--text);cursor:pointer}
svg{width:22px;height:22px;fill:currentColor}
`;

export class MiniPlayer {
  private win: Window | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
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
      const pip = await (window as any).documentPictureInPicture.requestWindow({ width: 400, height: 168 });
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

  private build(doc: Document): void {
    const rs = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => rs.getPropertyValue(n).trim() || f;
    const style = doc.createElement("style");
    style.textContent = `:root{--bg:${v("--ob-bg", "#121214")};--s2:${v("--ob-surface-2", "#1d1d21")};--text:${v("--ob-text", "#f4f4f5")};--sub:${v("--ob-subtext", "#a1a1aa")};--accent:${v("--ob-accent", "#d4d4d8")}}${CSS}`;
    doc.head.append(style);
    doc.title = "Obsidian";

    const art = h("img", { class: "mp-art", alt: "" }) as HTMLImageElement;
    const title = h("div", { class: "mp-title" }, "");
    const artist = h("div", { class: "mp-artist" }, "");
    const btn = (name: Parameters<typeof icon>[0], label: string, fn: () => void, cls = "") =>
      h("button", { type: "button", class: cls, title: label, "aria-label": label, onClick: fn }, icon(name, { size: 24, fill: name === "play" || name === "prev" || name === "next" }));
    const shuf = btn("shuffle", t("dock_shuffle"), () => this.platform.toggleShuffle());
    const playBtn = btn("play", t("dock_play"), () => this.platform.togglePlay(), "play");
    const rep = btn("repeat", t("dock_repeat_off"), () => this.platform.cycleRepeat());
    const ctl = h("div", { class: "mp-ctl" }, shuf, btn("prev", t("dock_prev"), () => this.platform.prev()), playBtn, btn("next", t("dock_next"), () => this.platform.next()), rep);
    const cur = h("span", null, "0:00");
    const tot = h("span", null, "0:00");
    const seek = h("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": t("dock_seek") }) as HTMLInputElement;
    let seeking = false;
    seek.addEventListener("pointerdown", () => (seeking = true));
    seek.addEventListener("change", () => {
      seeking = false;
      const d = this.platform.duration();
      if (d > 0) this.platform.seek((Number(seek.value) / 1000) * d);
    });
    doc.body.append(h("div", { class: "mp" }, art, h("div", { class: "mp-info" }, title, artist, ctl), h("div", { class: "mp-bar" }, cur, seek, tot)));

    let lastUri = "";
    const sync = () => {
      const s = this.platform.snapshot();
      const tr = s.track;
      if (tr && tr.uri !== lastUri) {
        lastUri = tr.uri;
        art.src = tr.image;
        setText(title, tr.title);
        title.title = tr.title;
        setText(artist, artistLine(tr));
      }
      const play = playBtn.querySelector("svg") as SVGSVGElement | null;
      if (play) setIcon(play, s.isPaused ? "play" : "pause", true);
      shuf.classList.toggle("on", s.shuffle);
      rep.classList.toggle("on", s.repeat > 0);
      const rsvg = rep.querySelector("svg") as SVGSVGElement | null;
      if (rsvg) setIcon(rsvg, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
      const p = this.platform.progress();
      const d = this.platform.duration();
      setText(cur, formatClock(p));
      setText(tot, formatClock(d));
      if (!seeking && d > 0) seek.value = String(Math.round((p / d) * 1000));
    };
    sync();
    this.timer = setInterval(sync, 500);
    this.unsub = this.platform.events.on("song", sync);
  }

  private teardown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.unsub?.();
    this.unsub = null;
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
