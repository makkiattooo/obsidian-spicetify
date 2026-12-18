/**
 * Appearance & Design Token engine.
 * Diffs CSS custom properties and data-attributes so switching presets or
 * dragging sliders only touches changed variables — never rebuilds DOM.
 */
import { dominantAccent, hexToRgb, mix, onColor } from "../core/color.ts";
import { scheduleWrite, setAttr } from "../core/dom.ts";
import { effectivePresetName, resolvePreset, type Config } from "../state/config.ts";

const FONT_STACKS: Record<Config["typography"], string> = {
  system: '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
  inter: '"Inter", "Segoe UI Variable", -apple-system, BlinkMacSystemFont, sans-serif',
  geometric: '"SF Pro Display", "Segoe UI Variable Display", "Plus Jakarta Sans", "Segoe UI", sans-serif',
  mono: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
};

const MAX_COLOR_CACHE = 80;

export class ThemeEngine {
  private lastVars = new Map<string, string>();
  private colorCache = new Map<string, string>();
  private dynamicHex: string | null = null;
  private reqSeq = 0;
  private prefersLight: boolean | null = null;

  setSystemLight(light: boolean | null): void {
    this.prefersLight = light;
  }

  cacheSize(): number {
    return this.colorCache.size;
  }

  clearCache(): void {
    this.colorCache.clear();
  }

  /** Extracts dominant accent from an album cover (cached, bounded, race-free). */
  extractArtworkColor(url: string, cfg: Config, onDone: (hex: string | null) => void): void {
    const needed = cfg.preset === "Dynamic" || cfg.dynamicAccent || cfg.ambientArtwork || cfg.cinematicBg === "ambient";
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

  /** Applies tokens on the next animation frame (or immediately on boot). */
  apply(cfg: Config, immediate = false): void {
    const run = () => this.applyNow(cfg);
    if (immediate) run();
    else scheduleWrite("theme-tokens", run);
  }

  applyNow(cfg: Config): void {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const activeName = effectivePresetName(cfg, new Date().getHours(), this.prefersLight);
    const p = resolvePreset(cfg, activeName);
    const isAmoled = activeName === "AMOLED";
    const perfMax = cfg.performanceMode === "maximum";
    const reduced = cfg.performanceMode === "reduced" || perfMax;

    const useDynAccent = !perfMax && !!this.dynamicHex && (activeName === "Dynamic" || cfg.dynamicAccent);
    const accent = cfg.accentOverride || (useDynAccent ? this.dynamicHex! : p.accent);
    const accentRgb = hexToRgb(accent);
    const accentHover = mix(accent, "#ffffff", 0.16);
    const accentFg = onColor(accent);

    const ambientHex = !perfMax && cfg.ambientArtwork && this.dynamicHex ? this.dynamicHex : accent;
    const ambientRgb = hexToRgb(ambientHex);
    const bgRgb = hexToRgb(p.bg);
    const s1Rgb = hexToRgb(p.surface1);

    const text = cfg.textContrast === "high" ? (p.bg === "#f4f6f9" ? "#000000" : "#ffffff") : cfg.textContrast === "soft" ? mix(p.text, p.subtext, 0.25) : p.text;
    const subtext = cfg.textContrast === "high" ? mix(p.subtext, text, 0.35) : p.subtext;

    const durFast = reduced ? "0ms" : cfg.performanceMode === "full" ? "140ms" : "100ms";
    const durNorm = reduced ? "0ms" : cfg.performanceMode === "full" ? "220ms" : "160ms";
    const durSlow = reduced ? "0ms" : cfg.performanceMode === "full" ? "320ms" : "240ms";

    const vars: Record<string, string> = {
      "--ob-bg": p.bg,
      "--ob-bg-rgb": `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
      "--ob-surface-1": p.surface1,
      "--ob-surface-1-rgb": `${s1Rgb.r}, ${s1Rgb.g}, ${s1Rgb.b}`,
      "--ob-surface-2": p.surface2,
      "--ob-surface-3": p.surface3,
      "--ob-text": text,
      "--ob-subtext": subtext,
      "--ob-muted": p.muted,
      "--ob-accent": accent,
      "--ob-accent-rgb": `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`,
      "--ob-accent-hover": accentHover,
      "--ob-accent-fg": accentFg,
      "--ob-accent-soft": `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.14)`,
      "--ob-ambient-rgb": `${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b}`,
      "--ob-border": cfg.borders ? p.border : "transparent",
      "--ob-border-strong": cfg.borders ? mix(p.border, text, 0.14) : "transparent",
      "--ob-radius": `${cfg.radius}px`,
      "--ob-radius-sm": `${Math.max(4, Math.round(cfg.radius * 0.6))}px`,
      "--ob-radius-lg": `${Math.min(28, Math.round(cfg.radius * 1.4))}px`,
      "--ob-font": FONT_STACKS[cfg.typography],
      "--ob-font-scale": `${cfg.fontScale / 100}`,
      "--ob-grid-gap": `${cfg.gridGap}px`,
      "--ob-lib-art": `${cfg.libraryArtwork}px`,
      "--ob-dock-height": `${cfg.dockHeight}px`,
      "--ob-dock-art": `${cfg.dockArtwork}px`,
      "--ob-dock-scale": `${cfg.dockControlScale / 100}`,
      "--ob-dock-radius": `${cfg.dockRadius}px`,
      "--ob-center-width": `${cfg.centerWidth}px`,
      "--ob-center-lyrics-size": `${cfg.centerLyricsSize}px`,
      "--ob-cine-font": `${cfg.cinematicFontSize}px`,
      "--ob-cine-lh": `${cfg.cinematicLineHeight}`,
      "--ob-cine-inactive": `${cfg.cinematicInactiveOpacity}`,
      "--ob-cine-static": cfg.cinematicStaticColor,
      "--ob-cine-brightness": `${cfg.cinematicBrightness}`,
      "--ob-cine-blur": `${cfg.cinematicBlur}px`,
      "--ob-dur-fast": durFast,
      "--ob-dur-norm": durNorm,
      "--ob-dur-slow": durSlow,
      // Keep Spotify native spice tokens synchronized so native surfaces match live preset switches
      "--spice-main": p.bg,
      "--spice-main-elevated": p.surface1,
      "--spice-sidebar": isAmoled ? "#000000" : p.surface1,
      "--spice-player": p.surface1,
      "--spice-card": p.surface2,
      "--spice-highlight": p.surface2,
      "--spice-highlight-elevated": p.surface3,
      "--spice-text": text,
      "--spice-subtext": subtext,
      "--spice-button": accent,
      "--spice-button-active": accentHover,
      "--spice-misc": p.muted,
    };

    if (cfg.sidebarWidth > 0) vars["--ob-sidebar-width"] = `${cfg.sidebarWidth}px`;
    else if (this.lastVars.has("--ob-sidebar-width")) {
      root.style.removeProperty("--ob-sidebar-width");
      this.lastVars.delete("--ob-sidebar-width");
    }

    for (const [k, v] of Object.entries(vars)) {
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
    setAttr(root, "data-ob-hide-recs", cfg.hideHomeRecommendations ? "true" : "false");
    setAttr(root, "data-ob-artist-hdr", cfg.artistHeader);
    setAttr(root, "data-ob-album-hdr", cfg.albumHeader);
    setAttr(root, "data-ob-playlist-hdr", cfg.playlistHeader);
    setAttr(root, "data-ob-playlist-layout", cfg.playlistLayout);
    setAttr(root, "data-ob-col-album", cfg.showAlbumColumn ? "true" : "false");
    setAttr(root, "data-ob-col-date", cfg.showDateAddedColumn ? "true" : "false");
    setAttr(root, "data-ob-dock", cfg.dockEnabled ? cfg.dockLayout : "native");
    setAttr(root, "data-ob-dock-bg", cfg.dockBackground);
    setAttr(root, "data-ob-progress", cfg.progressStyle);
    setAttr(root, "data-ob-center", cfg.centerEnabled ? "true" : "false");
    setAttr(root, "data-ob-focus-ring", cfg.focusRing);
    setAttr(root, "data-ob-scrollbar", cfg.scrollbarStyle);
    setAttr(root, "data-ob-ambient", cfg.ambientArtwork && !perfMax ? "true" : "false");
  }
}
