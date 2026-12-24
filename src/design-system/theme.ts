/**
 * Appearance & Design Token engine.
 * Diffs CSS custom properties and data-attributes so switching presets or
 * dragging sliders only touches changed variables — never rebuilds DOM.
 */
import { contrastRatio, dominantAccent, hexToRgb, luminance, mix } from "../core/color.ts";
import { scheduleWrite, setAttr } from "../core/dom.ts";
import { setManagedCss } from "./fonts.ts";
import { effectivePresetName, resolvePreset, type Config, type Preset } from "../state/config.ts";
import { DEFAULT_FX, TOKEN_GROUPS, type ThemeFx, type ThemeRule, type TokenGroup, type TokenMap } from "../state/studio.ts";
import { computeTokens, fxVars, makePalette, tokenVars } from "./tokens.ts";

/** An unsaved theme shown in the whole interface while it is being edited. */
export interface ThemeDraft { base: Preset; tokens: TokenMap; fx: ThemeFx; ownAccent?: boolean }
export interface ThemeContext { view: string; playing: boolean }

const CJK_FALLBACK = '"Yu Gothic UI", "Meiryo", "Malgun Gothic", "Microsoft YaHei UI", "PingFang SC", "Hiragino Sans", "Noto Sans CJK SC"';

const FONT_STACKS: Record<Config["typography"], string> = {
  system: `"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", ${CJK_FALLBACK}, -apple-system, BlinkMacSystemFont, sans-serif`,
  inter: `"Inter", "Segoe UI Variable", ${CJK_FALLBACK}, -apple-system, BlinkMacSystemFont, sans-serif`,
  geometric: `"SF Pro Display", "Segoe UI Variable Display", "Plus Jakarta Sans", "Segoe UI", ${CJK_FALLBACK}, sans-serif`,
  mono: `"Cascadia Code", "JetBrains Mono", Consolas, ${CJK_FALLBACK}, monospace`,
  custom: `"Segoe UI Variable Text", "Segoe UI", ${CJK_FALLBACK}, sans-serif`,
};

/** Obsidian's native typeface is Cascadia Code (ships with Windows Terminal / Windows 11); Consolas + CJK system fonts provide always-present fallbacks. */
const CASCADIA_FALLBACK = `"Cascadia Mono", Consolas, "Courier New", ${CJK_FALLBACK}, monospace`;

const MAX_COLOR_CACHE = 80;

export class ThemeEngine {
  private lastVars = new Map<string, string>();
  private prevVars = new Map<string, string>();
  private colorCache = new Map<string, string>();
  private dynamicHex: string | null = null;
  private reqSeq = 0;
  private prefersLight: boolean | null = null;

  private draft: ThemeDraft | null = null;
  private context: ThemeContext = { view: "", playing: false };
  /** Shows a theme that is not saved; null goes back to the chosen one. */
  preview(d: ThemeDraft | null, cfg: Config): void { this.draft = d; this.apply(cfg); }
  /** Where the user is and whether music plays, for rules. Returns true when a rule may care. */
  setContext(c: Partial<ThemeContext>, cfg: Config): void {
    const next = { ...this.context, ...c };
    if (next.view === this.context.view && next.playing === this.context.playing) return;
    this.context = next;
    if (cfg.themeRules.some((r) => r.on && (r.when === "view" || r.when === "playing"))) this.apply(cfg);
  }
  private active(r: ThemeRule, hour: number): boolean {
    if (r.when === "hours") return r.from < r.to ? hour >= r.from && hour < r.to : hour >= r.from || hour < r.to;
    if (r.when === "system") return this.prefersLight !== null && this.prefersLight === r.light;
    if (r.when === "view") return this.context.view === r.view;
    if (r.when === "playing") return this.context.playing;
    return this.dynamicHex !== null;
  }
  /** Tokens of a theme with the rules that apply now laid over it. */
  private tokens(cfg: Config, name: string, base: Preset, hour: number, calm: boolean): TokenMap {
    const own = this.draft?.tokens ?? cfg.themeExtras[name]?.tokens ?? {}, out = computeTokens(base, own);
    if (this.draft) return out;
    for (const r of cfg.themeRules) {
      if (!r.on || (r.when === "cover" && calm) || !this.active(r, hour)) continue;
      const other = r.when === "cover" ? computeTokens(makePalette(this.dynamicHex!, "mono", luminance(base.bg) > 0.4).base) : r.preset ? computeTokens(resolvePreset(cfg, r.preset), cfg.themeExtras[r.preset]?.tokens) : null;
      if (other) for (const g of r.groups.length ? r.groups : (Object.keys(TOKEN_GROUPS) as TokenGroup[])) for (const k of TOKEN_GROUPS[g]) out[k] = other[k];
    }
    return out;
  }

  setSystemLight(light: boolean | null): void {
    this.prefersLight = light;
  }

  /** True while a colour taken from artwork is applied. */
  get hasDynamicColor(): boolean { return this.dynamicHex !== null; }

  cacheSize(): number {
    return this.colorCache.size;
  }

  clearCache(): void {
    this.colorCache.clear();
  }

  extractArtworkColor(url: string, cfg: Config, onDone: (hex: string | null) => void): void {
    const needed = cfg.preset === "Dynamic" || cfg.dynamicAccent || cfg.ambientArtwork || cfg.cine.bg === "ambient" || cfg.cine.bg === "gradient" || cfg.themeRules.some((r) => r.on && r.when === "cover") || (cfg.themeExtras[cfg.preset]?.fx.cover ?? 0) > 0;
    if (!url || !needed || cfg.performanceMode === "maximum") {
      this.dynamicHex = null;
      onDone(null);
      return;
    }
    const cached = this.colorCache.get(url);
    if (cached) {
      this.dynamicHex = cached;
      onDone(cached);
      return;
    }
    if (typeof Image === "undefined" || typeof document === "undefined") {
      onDone(null);
      return;
    }
    const seq = ++this.reqSeq;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (seq !== this.reqSeq) return;
      try {
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return onDone(null);
        ctx.drawImage(img, 0, 0, 24, 24);
        const hex = dominantAccent(ctx.getImageData(0, 0, 24, 24).data);
        if (hex) {
          this.colorCache.set(url, hex);
          if (this.colorCache.size > MAX_COLOR_CACHE) {
            this.colorCache.delete(this.colorCache.keys().next().value as string);
          }
        }
        this.dynamicHex = hex;
        onDone(hex);
      } catch {
        onDone(null);
      }
    };
    img.onerror = () => {
      if (seq === this.reqSeq) onDone(null);
    };
    img.src = url;
  }

  apply(cfg: Config, immediate = false): void {
    const run = () => this.applyNow(cfg);
    if (immediate) run();
    else scheduleWrite("theme-tokens", run);
  }

  applyNow(cfg: Config): void {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const activeName = effectivePresetName(cfg, new Date().getHours(), this.prefersLight);
    const p = this.draft?.base ?? resolvePreset(cfg, activeName);
    const isAmoled = activeName === "AMOLED";
    const perfMax = cfg.performanceMode === "maximum";
    const reduced = cfg.performanceMode === "reduced" || perfMax;

    const useDynAccent = !perfMax && !!this.dynamicHex && (activeName === "Dynamic" || cfg.dynamicAccent);
    // "Dynamic accent" is an explicit switch: with it on, the custom colour is only what is used until a cover is known.
    const rawAccent = this.draft?.ownAccent ? p.accent : (cfg.dynamicAccent && useDynAccent ? this.dynamicHex! : "") || cfg.accentOverride || (useDynAccent ? this.dynamicHex! : p.accent);
    // a colour the user set for the accent token itself is taken as it is
    // An accent carried over from another preset (e.g. light grey on a light theme) makes buttons and
    // active states invisible. Keep it readable against the surface it sits on (WCAG non-text 3:1).
    let accent = rawAccent;
    for (let i = 0; i < 12 && contrastRatio(accent, p.surface1) < 3; i++) accent = mix(accent, luminance(p.surface1) > 0.5 ? "#000000" : "#ffffff", 0.18);

    const ambientHex = !perfMax && cfg.ambientArtwork && this.dynamicHex ? this.dynamicHex : accent;
    const ambientRgb = hexToRgb(ambientHex);

    const text = cfg.textContrast === "high" ? (p.bg === "#f4f6f9" ? "#000000" : "#ffffff") : cfg.textContrast === "soft" ? mix(p.text, p.subtext, 0.25) : p.text;
    const subtext = cfg.textContrast === "high" ? mix(p.subtext, text, 0.35) : p.subtext;

    // Small print (hints, durations) sits on cards: keep it at 3:1 or better in every preset.
    let muted = p.muted;
    for (let i = 0; i < 12 && Math.min(contrastRatio(muted, p.surface2), contrastRatio(muted, p.surface3)) < 3.1; i++) muted = mix(muted, p.text, 0.1);

    const fx = this.draft?.fx ?? cfg.themeExtras[activeName]?.fx ?? DEFAULT_FX, dur = (full: number, less: number) => (reduced ? "0ms" : `${Math.round((cfg.performanceMode === "full" ? full : less) * fx.fade)}ms`);
    const durFast = dur(140, 100), durNorm = dur(200, 150), durSlow = dur(300, 220);
    const tk = this.tokens(cfg, activeName, { ...p, accent, text, subtext, muted }, new Date().getHours(), perfMax), tv = tokenVars(tk);
    const rgb = hexToRgb(tv["--ob-accent"].slice(0, 7));

    const vars: Record<string, string> = {
      ...tv,
      ...fxVars(fx, tk, perfMax),
      "--ob-accent-rgb": `${rgb.r}, ${rgb.g}, ${rgb.b}`,
      "--ob-ambient-rgb": `${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b}`,
      "--ob-border": cfg.borders ? tv["--ob-panel-border"] : "transparent",
      "--ob-r-panel": `${cfg.radii.panel}px`,
      "--ob-r-card": `${cfg.radii.card}px`,
      "--ob-r-button": `${cfg.radii.button}px`,
      "--ob-r-art": `${cfg.radii.artwork}px`,
      "--ob-r-float": `${cfg.radii.floating}px`,
      "--ob-gap": `${cfg.panelGap}px`,
      "--ob-dock-r": `${cfg.dockRadius < 0 ? cfg.radii.panel : cfg.dockRadius}px`,
      "--ob-dock-alpha": `${cfg.dockOpacity}`,
      "--ob-dock-w": `${cfg.dockExtra.width}%`,
      "--ob-dock-m": `${cfg.dockExtra.margin}px`,
      "--ob-dock-line": `${cfg.dockExtra.border}px`,
      "--ob-dock-blur": `${perfMax ? 0 : cfg.dockExtra.blur}px`,
      "--ob-dock-btn": `${cfg.dockExtra.buttons}px`,
      "--ob-dock-gap": `${cfg.dockExtra.gap}px`,
      "--ob-dock-bar": `${cfg.dockExtra.thickness}px`,
      "--ob-dock-gradient": cfg.dockExtra.gradient || "none",
      "--ob-font": cfg.fontFamily ? `"${cfg.fontFamily}", ${cfg.fontFamily === "Cascadia Code" ? CASCADIA_FALLBACK : FONT_STACKS.system}` : cfg.typography === "custom" && cfg.customFont ? `"${cfg.customFont}", ${FONT_STACKS.system}` : FONT_STACKS[cfg.typography === "custom" ? "system" : cfg.typography],
      "--ob-focus-dim": `${cfg.focusDim}`,
      "--ob-center-art-max": `${cfg.centerArtMax}px`,
      "--ob-font-scale": `${cfg.fontScale / 100}`,
      "--ob-grid-gap": `${cfg.gridGap}px`,
      "--ob-lib-art": `${cfg.libraryArtwork}px`,
      "--ob-dock-height": `${cfg.dockHeight}px`,
      "--ob-dock-art": `${cfg.dockArtwork}px`,
      "--ob-center-lyrics-size": `${cfg.centerLyricsSize}px`,
      "--ob-dur-fast": durFast,
      "--ob-dur-norm": durNorm,
      "--ob-dur-slow": durSlow,
      // Synchronize Spotify native spice tokens
      "--spice-main": tv["--ob-bg"],
      "--spice-main-elevated": tv["--ob-main"],
      "--spice-sidebar": tv["--ob-sidebar"],
      "--spice-player": tv["--ob-dock"],
      "--spice-card": tv["--ob-surface-2"],
      "--spice-highlight": tv["--ob-surface-2"],
      "--spice-highlight-elevated": tv["--ob-surface-3"],
      "--spice-text": tv["--ob-text"],
      "--spice-subtext": tv["--ob-subtext"],
      "--spice-button": tv["--ob-accent"],
      "--spice-button-active": tv["--ob-accent-hover"],
      "--spice-misc": tv["--ob-muted"],
      "--spice-notification": tv["--ob-info"],
      "--spice-notification-error": tv["--ob-danger"],
    };

    for (const [k, v] of Object.entries(vars)) {
      if (!this.prevVars.has(k)) {
        const prev = typeof root.style.getPropertyValue === "function" ? root.style.getPropertyValue(k) : "";
        this.prevVars.set(k, prev);
      }
      if (this.lastVars.get(k) !== v) {
        root.style.setProperty(k, v);
        this.lastVars.set(k, v);
      }
    }

    setAttr(root, "data-ob-preset", activeName);
    setAttr(root, "data-ob-amoled", isAmoled ? "true" : "false");
    setAttr(root, "data-ob-perf", cfg.performanceMode);
    setAttr(root, "data-ob-density", cfg.density);
    setAttr(root, "data-ob-library", cfg.libraryMode);
    setAttr(root, "data-ob-hide-podcasts", cfg.hidePodcasts ? "true" : "false");
    setAttr(root, "data-ob-artist-hdr", cfg.artistHeader);
    setAttr(root, "data-ob-album-hdr", cfg.albumHeader);
    setAttr(root, "data-ob-playlist-hdr", cfg.playlistHeader);
    setAttr(root, "data-ob-fullh", cfg.sidebarFullHeight);
    setManagedCss("ob-font-css", cfg.fontCssUrl);
    setAttr(root, "data-ob-scheme", luminance(tv["--ob-main"].slice(0, 7)) > 0.4 ? "light" : "dark");
    setAttr(root, "data-ob-font-global", cfg.fontEverywhere && (cfg.fontFamily !== "" || cfg.typography !== "system") ? "true" : "false");
    setAttr(root, "data-ob-focus", cfg.focusHide);
    setAttr(root, "data-ob-dock", cfg.dockEnabled ? cfg.dockLayout : "native");
    setAttr(root, "data-ob-dock-mode", cfg.dockEnabled ? cfg.dockMode : "floating");
    setAttr(root, "data-ob-dock-bg", cfg.dockBackground);
    setAttr(root, "data-ob-dock-pos", cfg.dockEnabled ? cfg.dockExtra.position : "bottom");
    setAttr(root, "data-ob-dock-thumb", cfg.dockExtra.thumb);
    setAttr(root, "data-ob-dock-cover", cfg.dockExtra.art);
    setAttr(root, "data-ob-dock-accent", String(cfg.dockExtra.accent));
    setAttr(root, "data-ob-progress", cfg.progressStyle);
    setAttr(root, "data-ob-center", cfg.centerEnabled ? "true" : "false");
    setAttr(root, "data-ob-ambient", cfg.ambientArtwork && !perfMax && this.dynamicHex ? "true" : "false");
    setAttr(root, "data-ob-focus-ring", cfg.focusRing);
    setAttr(root, "data-ob-scrollbar", cfg.scrollbarStyle);
  }

  /** Removes all inline CSS variables, data-ob-* attributes, and managed font links applied to :root. */
  dispose(): void {
    if (typeof document === "undefined") {
      this.lastVars.clear();
      return;
    }
    const root = document.documentElement;
    for (const [k, prev] of this.prevVars.entries()) {
      if (prev) root.style.setProperty(k, prev);
      else root.style.removeProperty(k);
    }
    this.prevVars.clear();
    this.lastVars.clear();
    const attrs = [
      "data-ob-preset", "data-ob-amoled", "data-ob-perf", "data-ob-density", "data-ob-library",
      "data-ob-hide-podcasts", "data-ob-artist-hdr", "data-ob-album-hdr", "data-ob-playlist-hdr",
      "data-ob-playlist-layout", "data-ob-col-album", "data-ob-col-date", "data-ob-cine-island",
      "data-ob-fullh", "data-ob-cine-artist", "data-ob-scheme", "data-ob-font-global",
      "data-ob-focus", "data-ob-dock", "data-ob-dock-mode", "data-ob-dock-bg", "data-ob-dock-pos", "data-ob-dock-thumb", "data-ob-dock-cover", "data-ob-dock-accent", "data-ob-progress", "data-ob-center", "data-ob-focus-ring",
      "data-ob-scrollbar", "data-ob-ambient",
    ];
    for (const a of attrs) root.removeAttribute(a);
    setManagedCss("ob-font-css", "");
  }
}
