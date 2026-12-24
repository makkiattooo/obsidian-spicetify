/**
 * Minimise, maximise and close.
 *
 * Spotify draws these three itself (CEF views in Spotify.dll, above the page): 45 x 3 units wide, filled with black at 135/255 opacity, with
 * white signs. The page cannot colour that layer and gets no pointer events under it, but Windows does get the right hit-test codes from it,
 * which is what Snap Layouts, hover and the red close button rely on. So there are two ways to make the area match the bar:
 *   native  the page under the layer is lightened by exactly what the layer takes away (color-dodge undoes the multiplication), so the
 *           result is the colour of the bar, gradients included. Possible while no channel of the bar is brighter than 120.
 *   own     for lighter bars, and over the cinematic view: the layer is switched off through Spotify's NativeAPI and three buttons of
 *           Obsidian's own drive the window through the client. Windows shows no Snap Layouts flyout on hover for these.
 */
import { h, nextFrame } from "../core/dom.ts";
import { contrastRatio } from "../core/color.ts";
import { Scope } from "../core/lifecycle.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { ConfigStore } from "../state/store.ts";

export const LAYER_WIDTH = 135, LAYER_KEEPS = 120;
export type ControlsMode = "native" | "own";
type Rgba = [number, number, number, number];
const NORMAL = 1, MAXIMIZED = 2, MINIMIZED = 3;
const SVG = (d: string) => `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1"><path d="${d}"/></svg>`;
const SIGN = { min: SVG("M0 5.5h10"), max: SVG("M.5 .5h9v9h-9z"), restore: SVG("M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2"), close: SVG("M.5 .5l9 9M9.5 .5l-9 9") };

/** Every colour in a computed background, or null when one is written in a form that is not understood. */
export function coloursOf(css: string): Rgba[] | null {
  const out: Rgba[] = [];
  for (const m of css.matchAll(/(rgba?|color|hsla?|oklch|oklab|lab|lch)\(([^()]*)\)/g)) {
    const n = m[2].replace(/^srgb\s+/, "").split(/[\s,/]+/).filter(Boolean).map(Number);
    if (n.length < 3 || n.some(Number.isNaN) || !(m[1].startsWith("rgb") || (m[1] === "color" && m[2].startsWith("srgb ")))) return null;
    const k = m[1] === "color" ? 255 : 1;
    out.push([n[0] * k, n[1] * k, n[2] * k, n[3] ?? 1]);
  }
  return out;
}
/** Whether the native layer can be made to look like a bar painted with these colours. */
export function nativeCanMatch(solid: string, layers: string[]): boolean {
  const base = coloursOf(solid), rest = layers.map(coloursOf);
  if (!base || base.length !== 1 || base[0][3] < 1 || rest.some((r) => !r)) return false;
  return [...base, ...rest.flatMap((r) => r!)].every((c) => c[3] === 0 || Math.max(c[0], c[1], c[2]) <= LAYER_KEEPS);
}
/** Spotify's zoom setting (-100 is one step down) as a factor. */
export const zoomFactor = (level: number): number => Math.pow(1.2, (Number.isFinite(level) ? level : 0) / 100);

const P = (): any => (globalThis as any).Spicetify?.Platform;

export class WindowControls {
  private scope = new Scope("window-controls");
  private el: HTMLElement | null = null;
  private zoom = 1;
  private maximized = false;
  /** What Spotify itself asked for: it hides the buttons in its own full-screen views. */
  private wanted = true;
  private original: ((show: boolean) => Promise<void>) | null = null;
  private shown: boolean | null = null;
  private height = -1;
  private queued = false;
  mode: ControlsMode | null = null;

  private store: ConfigStore;
  private onWidth: () => void;

  constructor(store: ConfigStore, onWidth: () => void) { this.store = store; this.onWidth = onWidth; }

  private get native(): any { return P()?.NativeAPI; }
  private get win(): any { return P()?.FocusMainWindowAPI?._windowStateClient; }
  /** False on systems and versions without this layer; nothing is touched there. */
  get supported(): boolean { return typeof this.native?.setWindowButtonsVisibility === "function" && P()?.PlatformData?.os_name !== "osx" && P()?.PlatformData?.os_name !== "linux"; }
  private get canOwn(): boolean { return typeof this.win?.setWindowState === "function" && typeof this.win?.closeWindow === "function"; }
  /** Space in CSS pixels the three buttons take, or null when unknown. */
  get width(): number | null { return this.mode ? LAYER_WIDTH / this.zoom : null; }

  init(): void {
    if (typeof document === "undefined") return;
    if (this.supported) { this.start(); return; }
    // Spotify registers these services after the first extensions have run.
    let tries = 0;
    const stop = this.scope.interval(() => { if (this.supported) { stop(); this.start(); } else if (++tries >= 60) stop(); }, 250);
  }

  private start(): void {
    const api = this.native;
    this.original = api.setWindowButtonsVisibility.bind(api);
    api.setWindowButtonsVisibility = async (show: boolean) => { this.wanted = !!show; this.shown = null; this.sync(); };
    this.scope.add(() => { delete api.setWindowButtonsVisibility; });
    this.scope.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-ob-isl-top"] }, () => this.schedule());
    this.scope.add(this.store.events.on("change", ({ keys }) => { if (keys.includes("topbar") || keys.includes("islands")) this.schedule(); if (keys.includes("language")) { this.el?.remove(); this.el = null; this.schedule(); } }));
    // Spotify sets the height of the layer again after a change of zoom, so look once more when it has.
    this.scope.on(window, "resize", () => { void this.measure(); this.scope.timeout(() => { this.height = -1; void this.measure(); }, 700); });
    void this.measure();
  }

  private async measure(): Promise<void> {
    const [z, s] = await Promise.all([Promise.resolve(P()?.ZoomAPI?.getZoomLevel?.()).catch(() => 0), Promise.resolve(this.win?.getWindowState?.({})).catch(() => null)]);
    if (this.scope.isDisposed) return;
    this.zoom = zoomFactor(Number(z)); this.maximized = s?.state === MAXIMIZED;
    this.sync();
  }

  private schedule(): void {
    if (this.queued) return;
    this.queued = true;
    // The second look is for colours that fade to the new theme.
    nextFrame(() => { this.queued = false; this.sync(); });
    this.scope.timeout(() => this.sync(), 450);
  }

  private pick(nav: HTMLElement): ControlsMode {
    const want = this.store.get().topbar.controls, root = document.documentElement;
    if (!this.canOwn) return "native";
    if (root.classList.contains("ob-cine-open") || want === "own") return "own";
    if (want === "native") return "native";
    const c = getComputedStyle(nav), b = getComputedStyle(nav, "::before");
    const island = b.content && b.content !== "none" && b.position === "absolute" ? [b.backgroundColor, b.backgroundImage] : [];
    return nativeCanMatch(c.backgroundColor, [c.backgroundImage, ...island]) ? "native" : "own";
  }

  sync(): void {
    if (this.scope.isDisposed || !this.original) return;
    const nav = q("globalNav"), root = document.documentElement;
    if (!nav) return;
    const mode = this.pick(nav), visible = this.wanted && !document.fullscreenElement, before = `${this.mode}${this.zoom}`;
    this.mode = mode;
    const units = Math.floor(nav.getBoundingClientRect().height * this.zoom + 0.01), height = mode === "native" ? units : 1, show = visible && mode === "native";
    if (this.shown !== show) { this.shown = show; void this.original(show).catch(() => { this.shown = null; }); }
    if (height > 0 && this.height !== height) { this.height = height; void Promise.resolve(P()?.ControlMessageAPI?.setTitlebarHeight?.(height)).catch(() => { this.height = -1; }); }
    const attr = !visible ? "off" : mode;
    if (root.dataset.obWc !== attr) root.dataset.obWc = attr;
    const set = (k: string, v: string) => { if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); };
    set("--ob-wc-w", `${LAYER_WIDTH / this.zoom}px`);
    set("--ob-wc-h", `${units / this.zoom}px`);
    set("--ob-wc-u", `${10 / this.zoom}px`);
    if (mode === "own") { set("--ob-wc-c", this.sign(nav)); this.paint(); } else if (this.el) { this.el.remove(); this.el = null; }
    if (before !== `${this.mode}${this.zoom}`) this.onWidth();
  }

  /** The bar's icon colour, or black or white when that cannot be told from the bar: a window must always be closable. */
  private sign(nav: HTMLElement): string {
    const c = getComputedStyle(nav), bar = [...(coloursOf(c.backgroundImage) ?? []), ...(coloursOf(c.backgroundColor) ?? [])].filter((x) => x[3] > 0);
    const end = coloursOf(c.backgroundImage)?.at(-1) ?? bar[0];
    if (!end) return "var(--ob-icon)";
    const hex = (x: Rgba) => "#" + x.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    const raw = getComputedStyle(nav).getPropertyValue("--ob-icon").trim(), own = /^#[0-9a-f]{6}/i.test(raw) ? raw.slice(0, 7) : "";
    if (own && contrastRatio(own, hex(end)) >= 3) return "var(--ob-icon)";
    return contrastRatio("#ffffff", hex(end)) >= contrastRatio("#000000", hex(end)) ? "#ffffff" : "#000000";
  }

  private paint(): void {
    if (!this.el?.isConnected) {
      const b = (cls: string, fn: () => void) => h("button", { type: "button", class: `ob-wc-btn ${cls}`, tabindex: "-1", onClick: fn });
      const state = (s: number) => { void Promise.resolve(this.win?.setWindowState?.({ state: s })).then(() => this.measure()).catch(() => {}); };
      this.el = h("div", { class: "ob-wc ob-nodrag", role: "group", "aria-label": t("win.controls") },
        b("is-min", () => state(MINIMIZED)), b("is-max", () => state(this.maximized ? NORMAL : MAXIMIZED)), b("is-close", () => { void Promise.resolve(this.win?.closeWindow?.({})).catch(() => {}); }));
      document.body.append(this.el);
    }
    const [min, max, close] = [...this.el.children] as HTMLElement[];
    const put = (n: HTMLElement, sign: string, label: string) => { if (n.dataset.l === label) return; n.dataset.l = label; n.innerHTML = sign; n.setAttribute("aria-label", label); n.title = label; };
    put(min, SIGN.min, t("win.min")); put(max, this.maximized ? SIGN.restore : SIGN.max, t(this.maximized ? "win.restore" : "win.max")); put(close, SIGN.close, t("win.close"));
  }

  report(): Record<string, unknown> { return { supported: this.supported, mode: this.mode, zoom: this.zoom, height: this.height, wanted: this.wanted, maximized: this.maximized }; }

  dispose(): void {
    this.el?.remove(); this.el = null;
    this.scope.dispose();
    if (this.original) {
      void this.original(this.wanted).catch(() => {});
      void Promise.resolve(P()?.ControlMessageAPI?.setTitlebarHeight?.(Math.round(64 * this.zoom))).catch(() => {});
      this.original = null;
    }
    if (typeof document !== "undefined") { document.documentElement.removeAttribute("data-ob-wc"); for (const k of ["--ob-wc-w", "--ob-wc-h", "--ob-wc-u", "--ob-wc-c"]) document.documentElement.style.removeProperty(k); }
  }
}
