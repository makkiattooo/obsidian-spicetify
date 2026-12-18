import { normalizeHex } from "../core/color.ts";

export const VERSION = "5.0.0";
export const RELEASE_NAME = "Intelligence & Unified Experience";
export const SCHEMA_VERSION = 6;
export const STORAGE_KEY = "obsidian:config:v6";
export const BACKUP_KEY = "obsidian:config:backup";
export const LEGACY_KEYS = ["obsidian:config:v5", "obsidian:config:v4", "obsidian:config:v3"] as const;

export interface Preset {
  bg: string;
  surface1: string;
  surface2: string;
  surface3: string;
  text: string;
  subtext: string;
  muted: string;
  accent: string;
  border: string;
}

export const BUILTIN_PRESETS: Record<string, Preset> = {
  Obsidian: { bg: "#09090b", surface1: "#0f0f12", surface2: "#16161b", surface3: "#1f1f26", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" },
  AMOLED: { bg: "#000000", surface1: "#000000", surface2: "#0b0b0d", surface3: "#151518", text: "#fafafa", subtext: "#a1a1aa", muted: "#6b6b73", accent: "#e8e8ea", border: "#1a1a1e" },
  TokyoNight: { bg: "#1a1b26", surface1: "#16161e", surface2: "#1f2335", surface3: "#292e42", text: "#c0caf5", subtext: "#9aa5ce", muted: "#565f89", accent: "#bb9af7", border: "#2a2f45" },
  Midnight: { bg: "#060a14", surface1: "#0a1020", surface2: "#0f172a", surface3: "#17223b", text: "#eef2ff", subtext: "#9aa8c0", muted: "#5d6b84", accent: "#38bdf8", border: "#1a2540" },
  Arctic: { bg: "#f4f6f9", surface1: "#ffffff", surface2: "#eceff4", surface3: "#e1e6ee", text: "#111827", subtext: "#4b5563", muted: "#8a94a6", accent: "#0b72e7", border: "#d6dbe4" },
  Graphite: { bg: "#121214", surface1: "#17171a", surface2: "#1d1d21", surface3: "#26262b", text: "#f4f4f5", subtext: "#a1a1aa", muted: "#6f6f78", accent: "#d4d4d8", border: "#2a2a30" },
  Aurora: { bg: "#0a0912", surface1: "#0f0d19", surface2: "#161325", surface3: "#1f1b34", text: "#f5f3ff", subtext: "#aaa6c2", muted: "#77729a", accent: "#a78bfa", border: "#262140" },
  Dynamic: { bg: "#09090b", surface1: "#0f0f12", surface2: "#16161b", surface3: "#1f1f26", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" },
};

export const PRESET_KEYS: (keyof Preset)[] = ["bg", "surface1", "surface2", "surface3", "text", "subtext", "muted", "accent", "border"];

export const ENUMS = {
  language: ["auto", "en-US", "pl-PL"],
  appearanceMode: ["manual", "daynight", "system"],
  typography: ["system", "inter", "geometric", "mono"],
  density: ["compact", "comfortable", "spacious"],
  libraryMode: ["expanded", "compact", "artwork"],
  headerStyle: ["cinematic", "compact", "dynamic", "monochrome", "amoled"],
  playlistLayout: ["compact", "standard", "expanded", "grid"],
  dockLayout: ["floating", "integrated", "compact", "expanded", "minimal"],
  progressStyle: ["line", "thick", "pill"],
  timeDisplay: ["total", "remaining"],
  dockBackground: ["solid", "elevated", "ambient", "transparent"],
  artworkClickAction: ["navigate", "cinematic", "center"],
  centerTab: ["now", "lyrics", "queue"],
  cinematicMode: ["tv", "lyrics", "artwork", "clock", "nowplaying", "ambient"],
  cinematicBg: ["amoled", "static", "gradient", "ambient", "blurred", "mono"],
  cinematicAlign: ["left", "center"],
  shuffleMode: ["native", "random", "balanced", "discovery", "favorites", "rediscover", "flow", "diversity", "album", "antirepeat", "custom"],
  performanceMode: ["balanced", "maximum", "reduced", "full"],
  textContrast: ["standard", "high", "soft"],
  focusRing: ["normal", "high"],
  scrollbarStyle: ["thin", "minimal", "native"],
  sleepEndAction: ["pause"],
} as const;

type E<K extends keyof typeof ENUMS> = (typeof ENUMS)[K][number];

export interface Shortcuts {
  palette: string;
  settings: string;
  cinematic: string;
  analytics: string;
  history: string;
  center: string;
  focus: string;
  shuffle: string;
}

export interface ShuffleWeights {
  randomness: number; // 0..1
  diversity: number; // 0..1
  artistSeparation: number; // tracks
  recentExclusionHours: number;
  skipPenalty: number; // 0..1
  favoritePreference: number; // 0..1
  rediscoveryPreference: number; // 0..1
  queueLength: number;
}

export interface AudioProfile {
  name: string;
  volume: number; // 0..1
}

export interface Config {
  schemaVersion: number;
  language: E<"language">;
  // appearance
  preset: string;
  customPresets: Record<string, Preset>;
  appearanceMode: E<"appearanceMode">;
  dayPreset: string;
  nightPreset: string;
  dayStartHour: number;
  nightStartHour: number;
  accentOverride: string; // "" = preset accent
  dynamicAccent: boolean;
  radius: number;
  borders: boolean;
  ambientArtwork: boolean;
  // typography
  typography: E<"typography">;
  fontScale: number; // percent
  // layout
  density: E<"density">;
  gridGap: number;
  libraryMode: E<"libraryMode">;
  libraryArtwork: number;
  sidebarWidth: number; // 0 = native
  hidePodcasts: boolean;
  hideHomeRecommendations: boolean;
  artistHeader: E<"headerStyle">;
  albumHeader: E<"headerStyle">;
  playlistHeader: E<"headerStyle">;
  playlistLayout: E<"playlistLayout">;
  showAlbumColumn: boolean;
  showDateAddedColumn: boolean;
  // dock
  dockEnabled: boolean;
  dockLayout: E<"dockLayout">;
  dockHeight: number;
  dockArtwork: number;
  dockControlScale: number; // percent
  dockRadius: number;
  progressStyle: E<"progressStyle">;
  timeDisplay: E<"timeDisplay">;
  dockBackground: E<"dockBackground">;
  dockShowAlbum: boolean;
  dockShowLyrics: boolean;
  dockShowQueue: boolean;
  dockShowConnect: boolean;
  dockShowCinematic: boolean;
  dockShowFullscreen: boolean;
  artworkClickAction: E<"artworkClickAction">;
  // playback center
  centerEnabled: boolean;
  centerWidth: number;
  centerDefaultTab: E<"centerTab">;
  centerLyricsSize: number;
  // cinematic
  cinematicMode: E<"cinematicMode">;
  cinematicBg: E<"cinematicBg">;
  cinematicStaticColor: string;
  cinematicAlign: E<"cinematicAlign">;
  cinematicFontSize: number;
  cinematicLineHeight: number;
  cinematicInactiveOpacity: number;
  cinematicOffsetMs: number;
  cinematicIdleSec: number;
  cinematicBrightness: number;
  cinematicBlur: number;
  cinematicFullscreen: boolean;
  // intelligence
  shuffleMode: E<"shuffleMode">;
  shuffleWeights: ShuffleWeights;
  historyEnabled: boolean;
  historyRetentionDays: number; // 0 = forever
  goalsEnabled: boolean;
  goalDailyMin: number;
  goalWeeklyMin: number;
  goalWeeklyNewArtists: number;
  audioProfiles: AudioProfile[];
  // accessibility & perf
  textContrast: E<"textContrast">;
  focusRing: E<"focusRing">;
  scrollbarStyle: E<"scrollbarStyle">;
  performanceMode: E<"performanceMode">;
  profiling: boolean;
  shortcuts: Shortcuts;
  /** Fields from older schemas we do not understand; kept for safe round-trips. */
  unknown: Record<string, unknown>;
}

export const DEFAULT_SHORTCUTS: Shortcuts = {
  palette: "Ctrl+K",
  settings: "Alt+O",
  cinematic: "Alt+L",
  analytics: "Alt+A",
  history: "Alt+H",
  center: "Alt+P",
  focus: "Alt+F",
  shuffle: "Alt+S",
};

export const DEFAULT_WEIGHTS: ShuffleWeights = {
  randomness: 0.35,
  diversity: 0.6,
  artistSeparation: 3,
  recentExclusionHours: 6,
  skipPenalty: 0.5,
  favoritePreference: 0.5,
  rediscoveryPreference: 0.5,
  queueLength: 30,
};

export const DEFAULT_CONFIG: Config = {
  schemaVersion: SCHEMA_VERSION,
  language: "auto",
  preset: "Obsidian",
  customPresets: {},
  appearanceMode: "manual",
  dayPreset: "Arctic",
  nightPreset: "Obsidian",
  dayStartHour: 7,
  nightStartHour: 19,
  accentOverride: "",
  dynamicAccent: false,
  radius: 12,
  borders: true,
  ambientArtwork: true,
  typography: "system",
  fontScale: 100,
  density: "comfortable",
  gridGap: 20,
  libraryMode: "expanded",
  libraryArtwork: 48,
  sidebarWidth: 0,
  hidePodcasts: false,
  hideHomeRecommendations: false,
  artistHeader: "cinematic",
  albumHeader: "dynamic",
  playlistHeader: "dynamic",
  playlistLayout: "standard",
  showAlbumColumn: true,
  showDateAddedColumn: true,
  dockEnabled: true,
  dockLayout: "floating",
  dockHeight: 88,
  dockArtwork: 56,
  dockControlScale: 100,
  dockRadius: 16,
  progressStyle: "line",
  timeDisplay: "total",
  dockBackground: "elevated",
  dockShowAlbum: false,
  dockShowLyrics: true,
  dockShowQueue: true,
  dockShowConnect: true,
  dockShowCinematic: true,
  dockShowFullscreen: true,
  artworkClickAction: "navigate",
  centerEnabled: true,
  centerWidth: 360,
  centerDefaultTab: "now",
  centerLyricsSize: 20,
  cinematicMode: "tv",
  cinematicBg: "ambient",
  cinematicStaticColor: "#09090b",
  cinematicAlign: "left",
  cinematicFontSize: 52,
  cinematicLineHeight: 1.35,
  cinematicInactiveOpacity: 0.32,
  cinematicOffsetMs: 0,
  cinematicIdleSec: 3,
  cinematicBrightness: 0.55,
  cinematicBlur: 60,
  cinematicFullscreen: false,
  shuffleMode: "native",
  shuffleWeights: DEFAULT_WEIGHTS,
  historyEnabled: true,
  historyRetentionDays: 0,
  goalsEnabled: false,
  goalDailyMin: 60,
  goalWeeklyMin: 420,
  goalWeeklyNewArtists: 0,
  audioProfiles: [],
  textContrast: "standard",
  focusRing: "normal",
  scrollbarStyle: "thin",
  performanceMode: "balanced",
  profiling: false,
  shortcuts: DEFAULT_SHORTCUTS,
  unknown: {},
};

/* ---------------- validation helpers ---------------- */
export function clamp(v: unknown, min: number, max: number, fb: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
}
export function pick<T extends string>(v: unknown, allowed: readonly T[], fb: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fb;
}
const bool = (v: unknown, fb: boolean) => (typeof v === "boolean" ? v : fb);
const str = (v: unknown, fb: string, max = 64) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fb);

export function sanitizePresetName(name: unknown): string {
  return typeof name === "string" ? name.replace(/[^\p{L}\p{N} _\-]/gu, "").trim().slice(0, 32) : "";
}

export function validatePreset(v: unknown, base: Preset = BUILTIN_PRESETS.Obsidian): Preset | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const out = {} as Preset;
  for (const k of PRESET_KEYS) out[k] = normalizeHex(o[k], base[k]);
  return out;
}

export function validateCustomPresets(raw: unknown): Record<string, Preset> {
  const out: Record<string, Preset> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const name = sanitizePresetName(k);
    if (!name || BUILTIN_PRESETS[name]) continue;
    const p = validatePreset(v);
    if (p) out[name] = p;
    if (Object.keys(out).length >= 50) break;
  }
  return out;
}

/* ---------------- migrations ---------------- */
/**
 * Each step upgrades a raw object by exactly one schema version.
 * v3/v4 shared the v5 field names with a few renames (handled in 4->5).
 */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  3: (s) => ({ ...s, schemaVersion: 4 }),
  4: (s) => {
    const o = { ...s };
    if (o.animationSpeed === "smooth") o.animationSpeed = "balanced";
    if (o.playerLayout === "docked") o.playerLayout = "integrated";
    if (typeof o.cinematicShortcut === "string" && !o.shortcutCinematic) o.shortcutCinematic = o.cinematicShortcut;
    if (o.cinematicAmoled === true && !o.cinematicBg) o.cinematicBg = "amoled";
    else if (o.cinematicAmbient === true && !o.cinematicBg) o.cinematicBg = "ambient";
    delete o.cinematicShortcut;
    delete o.cinematicAmoled;
    delete o.cinematicAmbient;
    o.schemaVersion = 5;
    return o;
  },
  5: (s) => {
    const o: Record<string, unknown> = { ...s };
    const mv = (from: string, to: string, map?: (v: unknown) => unknown) => {
      if (from in o) {
        if (!(to in o)) o[to] = map ? map(o[from]) : o[from];
        delete o[from];
      }
    };
    // v5 kept a raw accentColor even when it equalled the preset accent;
    // keep it only if it differs from that preset (i.e. user intent).
    const preset = BUILTIN_PRESETS[String(o.preset)];
    if (typeof o.accentColor === "string" && preset && normalizeHex(o.accentColor, "") === preset.accent) delete o.accentColor;
    mv("accentColor", "accentOverride");
    delete o.backgroundColor;
    delete o.surfaceBrightness;
    mv("borderRadius", "radius", (v) => clamp(v, 0, 24, 12));
    if (o.autoDayNight === true) o.appearanceMode = "daynight";
    delete o.autoDayNight;
    mv("panelSpacing", "_v5_panelSpacing");
    delete o._v5_panelSpacing;
    mv("glassEffects", "_v5_glassEffects");
    delete o._v5_glassEffects;
    delete o.glowIntensity;
    if (o.headerStyle === "dark") o.artistHeader = o.albumHeader = o.playlistHeader = "amoled";
    else if (o.headerStyle === "native") o.artistHeader = o.albumHeader = o.playlistHeader = "dynamic";
    delete o.headerStyle;
    // The palette is always available in 5.0 (it is the primary keyboard entry point).
    delete o.cmdPaletteEnabled;
    if (o.sidebarStyle === "minimal") o.libraryMode = "compact";
    delete o.sidebarStyle;
    mv("rightSidebarWidth", "centerWidth", (v) => (v === 0 ? 360 : v));
    delete o.npvAbout;
    delete o.npvCredits;
    delete o.npvRelated;
    mv("pcLyricsSize", "centerLyricsSize");
    mv("playerLayout", "dockLayout");
    mv("artworkSize", "dockArtwork");
    if ("playButtonSize" in o) {
      o.dockControlScale = clamp(Math.round((Number(o.playButtonSize) / 48) * 100), 80, 130, 100);
      delete o.playButtonSize;
    }
    if (o.dynamicColors === "accent" || o.dynamicColors === "both") o.dynamicAccent = true;
    if (o.dynamicColors === "off") o.ambientArtwork = false;
    delete o.dynamicColors;
    if (o.cinematicBg === "dark") o.cinematicBg = "gradient";
    delete o.cinematicWordHighlight;
    if (o.typography === "segoe") o.typography = "system";
    if ("fontSize" in o) {
      o.fontScale = clamp(Math.round((Number(o.fontSize) / 14) * 100), 85, 125, 100);
      delete o.fontSize;
    }
    if (o.scrollbarStyle === "hidden") o.scrollbarStyle = "minimal";
    if (typeof o.performanceMode === "boolean") o.performanceMode = o.performanceMode ? "maximum" : o.animationsEnabled === false ? "reduced" : "balanced";
    delete o.animationsEnabled;
    delete o.animationSpeed;
    const sc: Record<string, unknown> = { ...(o.shortcuts as object) };
    if (typeof o.shortcutSettings === "string") sc.settings = o.shortcutSettings;
    if (typeof o.shortcutCinematic === "string") sc.cinematic = o.shortcutCinematic;
    if (typeof o.shortcutCommand === "string") sc.palette = o.shortcutCommand;
    delete o.shortcutSettings;
    delete o.shortcutCinematic;
    delete o.shortcutCommand;
    o.shortcuts = sc;
    o.schemaVersion = 6;
    return o;
  },
};

export function migrate(raw: unknown): { data: Record<string, unknown>; from: number } {
  let o: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as object) } : {};
  let v = typeof o.schemaVersion === "number" ? o.schemaVersion : 3;
  const from = v;
  if (v > SCHEMA_VERSION) v = SCHEMA_VERSION; // newer config: validate best-effort
  while (v < SCHEMA_VERSION && MIGRATIONS[v]) {
    o = MIGRATIONS[v](o);
    v = typeof o.schemaVersion === "number" ? o.schemaVersion : v + 1;
  }
  return { data: o, from };
}

const KNOWN = new Set<string>(Object.keys(DEFAULT_CONFIG));

export function validateConfig(raw: unknown): Config {
  const { data: s } = migrate(raw);
  const d = DEFAULT_CONFIG;
  const customPresets = validateCustomPresets(s.customPresets);
  const names = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(customPresets)];
  const w = (s.shuffleWeights && typeof s.shuffleWeights === "object" ? s.shuffleWeights : {}) as Record<string, unknown>;
  const sc = (s.shortcuts && typeof s.shortcuts === "object" ? s.shortcuts : {}) as Record<string, unknown>;
  const shortcuts = {} as Shortcuts;
  for (const k of Object.keys(DEFAULT_SHORTCUTS) as (keyof Shortcuts)[]) {
    shortcuts[k] = typeof sc[k] === "string" ? String(sc[k]).trim().slice(0, 32) : DEFAULT_SHORTCUTS[k];
  }
  const profiles = Array.isArray(s.audioProfiles)
    ? (s.audioProfiles as unknown[])
        .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
        .map((p) => ({ name: str(p.name, "", 40), volume: clamp(p.volume, 0, 1, 0.7) }))
        .filter((p) => p.name)
        .slice(0, 20)
    : [];
  const unknown: Record<string, unknown> = { ...(s.unknown && typeof s.unknown === "object" ? (s.unknown as object) : {}) };
  for (const [k, v] of Object.entries(s)) {
    if (!KNOWN.has(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) unknown[k] = v;
  }
  const accent = s.accentOverride === "" ? "" : normalizeHex(s.accentOverride, "");
  return {
    schemaVersion: SCHEMA_VERSION,
    language: pick(s.language, ENUMS.language, d.language),
    preset: pick(s.preset, names, d.preset),
    customPresets,
    appearanceMode: pick(s.appearanceMode, ENUMS.appearanceMode, d.appearanceMode),
    dayPreset: pick(s.dayPreset, names, d.dayPreset),
    nightPreset: pick(s.nightPreset, names, d.nightPreset),
    dayStartHour: Math.round(clamp(s.dayStartHour, 0, 23, d.dayStartHour)),
    nightStartHour: Math.round(clamp(s.nightStartHour, 0, 23, d.nightStartHour)),
    accentOverride: accent,
    dynamicAccent: bool(s.dynamicAccent, d.dynamicAccent),
    radius: clamp(s.radius, 0, 24, d.radius),
    borders: bool(s.borders, d.borders),
    ambientArtwork: bool(s.ambientArtwork, d.ambientArtwork),
    typography: pick(s.typography, ENUMS.typography, d.typography),
    fontScale: clamp(s.fontScale, 85, 125, d.fontScale),
    density: pick(s.density, ENUMS.density, d.density),
    gridGap: clamp(s.gridGap, 12, 32, d.gridGap),
    libraryMode: pick(s.libraryMode, ENUMS.libraryMode, d.libraryMode),
    libraryArtwork: clamp(s.libraryArtwork, 32, 64, d.libraryArtwork),
    sidebarWidth: s.sidebarWidth === 0 ? 0 : clamp(s.sidebarWidth, 220, 480, d.sidebarWidth),
    hidePodcasts: bool(s.hidePodcasts, d.hidePodcasts),
    hideHomeRecommendations: bool(s.hideHomeRecommendations, d.hideHomeRecommendations),
    artistHeader: pick(s.artistHeader, ENUMS.headerStyle, d.artistHeader),
    albumHeader: pick(s.albumHeader, ENUMS.headerStyle, d.albumHeader),
    playlistHeader: pick(s.playlistHeader, ENUMS.headerStyle, d.playlistHeader),
    playlistLayout: pick(s.playlistLayout, ENUMS.playlistLayout, d.playlistLayout),
    showAlbumColumn: bool(s.showAlbumColumn, d.showAlbumColumn),
    showDateAddedColumn: bool(s.showDateAddedColumn, d.showDateAddedColumn),
    dockEnabled: bool(s.dockEnabled, d.dockEnabled),
    dockLayout: pick(s.dockLayout, ENUMS.dockLayout, d.dockLayout),
    dockHeight: clamp(s.dockHeight, 64, 128, d.dockHeight),
    dockArtwork: clamp(s.dockArtwork, 40, 96, d.dockArtwork),
    dockControlScale: clamp(s.dockControlScale, 80, 130, d.dockControlScale),
    dockRadius: clamp(s.dockRadius, 0, 28, d.dockRadius),
    progressStyle: pick(s.progressStyle, ENUMS.progressStyle, d.progressStyle),
    timeDisplay: pick(s.timeDisplay, ENUMS.timeDisplay, d.timeDisplay),
    dockBackground: pick(s.dockBackground, ENUMS.dockBackground, d.dockBackground),
    dockShowAlbum: bool(s.dockShowAlbum, d.dockShowAlbum),
    dockShowLyrics: bool(s.dockShowLyrics, d.dockShowLyrics),
    dockShowQueue: bool(s.dockShowQueue, d.dockShowQueue),
    dockShowConnect: bool(s.dockShowConnect, d.dockShowConnect),
    dockShowCinematic: bool(s.dockShowCinematic, d.dockShowCinematic),
    dockShowFullscreen: bool(s.dockShowFullscreen, d.dockShowFullscreen),
    artworkClickAction: pick(s.artworkClickAction === "fullscreen" ? "cinematic" : s.artworkClickAction, ENUMS.artworkClickAction, d.artworkClickAction),
    centerEnabled: bool(s.centerEnabled, d.centerEnabled),
    centerWidth: clamp(s.centerWidth, 300, 520, d.centerWidth),
    centerDefaultTab: pick(s.centerDefaultTab, ENUMS.centerTab, d.centerDefaultTab),
    centerLyricsSize: clamp(s.centerLyricsSize, 14, 32, d.centerLyricsSize),
    cinematicMode: pick(s.cinematicMode, ENUMS.cinematicMode, d.cinematicMode),
    cinematicBg: pick(s.cinematicBg, ENUMS.cinematicBg, d.cinematicBg),
    cinematicStaticColor: normalizeHex(s.cinematicStaticColor, d.cinematicStaticColor),
    cinematicAlign: pick(s.cinematicAlign, ENUMS.cinematicAlign, d.cinematicAlign),
    cinematicFontSize: clamp(s.cinematicFontSize, 28, 96, d.cinematicFontSize),
    cinematicLineHeight: clamp(s.cinematicLineHeight, 1.1, 1.9, d.cinematicLineHeight),
    cinematicInactiveOpacity: clamp(s.cinematicInactiveOpacity, 0.1, 0.7, d.cinematicInactiveOpacity),
    cinematicOffsetMs: Math.round(clamp(s.cinematicOffsetMs, -3000, 3000, d.cinematicOffsetMs)),
    cinematicIdleSec: clamp(s.cinematicIdleSec, 0, 30, d.cinematicIdleSec),
    cinematicBrightness: clamp(s.cinematicBrightness, 0.15, 1, d.cinematicBrightness),
    cinematicBlur: clamp(s.cinematicBlur, 0, 120, d.cinematicBlur),
    cinematicFullscreen: bool(s.cinematicFullscreen, d.cinematicFullscreen),
    shuffleMode: pick(s.shuffleMode, ENUMS.shuffleMode, d.shuffleMode),
    shuffleWeights: {
      randomness: clamp(w.randomness, 0, 1, DEFAULT_WEIGHTS.randomness),
      diversity: clamp(w.diversity, 0, 1, DEFAULT_WEIGHTS.diversity),
      artistSeparation: Math.round(clamp(w.artistSeparation, 0, 10, DEFAULT_WEIGHTS.artistSeparation)),
      recentExclusionHours: clamp(w.recentExclusionHours, 0, 168, DEFAULT_WEIGHTS.recentExclusionHours),
      skipPenalty: clamp(w.skipPenalty, 0, 1, DEFAULT_WEIGHTS.skipPenalty),
      favoritePreference: clamp(w.favoritePreference, 0, 1, DEFAULT_WEIGHTS.favoritePreference),
      rediscoveryPreference: clamp(w.rediscoveryPreference, 0, 1, DEFAULT_WEIGHTS.rediscoveryPreference),
      queueLength: Math.round(clamp(w.queueLength, 5, 100, DEFAULT_WEIGHTS.queueLength)),
    },
    historyEnabled: bool(s.historyEnabled, d.historyEnabled),
    historyRetentionDays: Math.round(clamp(s.historyRetentionDays, 0, 3650, d.historyRetentionDays)),
    goalsEnabled: bool(s.goalsEnabled, d.goalsEnabled),
    goalDailyMin: Math.round(clamp(s.goalDailyMin, 5, 1440, d.goalDailyMin)),
    goalWeeklyMin: Math.round(clamp(s.goalWeeklyMin, 30, 10080, d.goalWeeklyMin)),
    goalWeeklyNewArtists: Math.round(clamp(s.goalWeeklyNewArtists, 0, 100, d.goalWeeklyNewArtists)),
    audioProfiles: profiles,
    textContrast: pick(s.textContrast, ENUMS.textContrast, d.textContrast),
    focusRing: pick(s.focusRing, ENUMS.focusRing, d.focusRing),
    scrollbarStyle: pick(s.scrollbarStyle, ENUMS.scrollbarStyle, d.scrollbarStyle),
    performanceMode: pick(s.performanceMode, ENUMS.performanceMode, d.performanceMode),
    profiling: bool(s.profiling, d.profiling),
    shortcuts,
    unknown,
  };
}

/** Category → keys, used for per-category reset. */
export const CATEGORY_KEYS: Record<string, (keyof Config)[]> = {
  general: ["artworkClickAction"],
  appearance: ["preset", "appearanceMode", "dayPreset", "nightPreset", "dayStartHour", "nightStartHour", "radius", "borders", "ambientArtwork"],
  colors: ["accentOverride", "dynamicAccent"],
  typography: ["typography", "fontScale"],
  library: ["libraryMode", "libraryArtwork", "sidebarWidth", "hidePodcasts", "density"],
  home: ["gridGap", "hideHomeRecommendations"],
  artists: ["artistHeader"],
  albums: ["albumHeader"],
  playlists: ["playlistHeader", "playlistLayout", "showAlbumColumn", "showDateAddedColumn"],
  dock: ["dockEnabled", "dockLayout", "dockHeight", "dockArtwork", "dockControlScale", "dockRadius", "progressStyle", "timeDisplay", "dockBackground", "dockShowAlbum", "dockShowLyrics", "dockShowQueue", "dockShowConnect", "dockShowCinematic", "dockShowFullscreen"],
  center: ["centerEnabled", "centerWidth", "centerDefaultTab", "centerLyricsSize"],
  cinematic: ["cinematicMode", "cinematicBg", "cinematicStaticColor", "cinematicAlign", "cinematicFontSize", "cinematicLineHeight", "cinematicInactiveOpacity", "cinematicOffsetMs", "cinematicIdleSec", "cinematicBrightness", "cinematicBlur", "cinematicFullscreen"],
  shuffle: ["shuffleMode", "shuffleWeights"],
  history: ["historyEnabled", "historyRetentionDays"],
  goals: ["goalsEnabled", "goalDailyMin", "goalWeeklyMin", "goalWeeklyNewArtists"],
  accessibility: ["textContrast", "focusRing", "scrollbarStyle"],
  shortcuts: ["shortcuts"],
  performance: ["performanceMode", "profiling"],
  language: ["language"],
};

export function resetCategory(cfg: Config, cat: string): Config {
  const keys = CATEGORY_KEYS[cat];
  if (!keys) return cfg;
  const next: any = { ...cfg };
  for (const k of keys) next[k] = structuredCloneSafe(DEFAULT_CONFIG[k]);
  return validateConfig(next);
}

function structuredCloneSafe<T>(v: T): T {
  return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;
}

export function resolvePreset(cfg: Config, name = cfg.preset): Preset {
  return BUILTIN_PRESETS[name] || cfg.customPresets[name] || BUILTIN_PRESETS.Obsidian;
}

/** Which preset should be active right now given appearance mode. */
export function effectivePresetName(cfg: Config, hour: number, prefersLight: boolean | null): string {
  if (cfg.appearanceMode === "daynight") {
    const { dayStartHour: a, nightStartHour: b } = cfg;
    const isDay = a < b ? hour >= a && hour < b : hour >= a || hour < b;
    return isDay ? cfg.dayPreset : cfg.nightPreset;
  }
  if (cfg.appearanceMode === "system" && prefersLight !== null) return prefersLight ? cfg.dayPreset : cfg.nightPreset;
  return cfg.preset;
}
