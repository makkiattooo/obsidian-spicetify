import { normalizeHex } from "../core/color.ts";
import { normalizeLocale, SUPPORTED_LOCALES } from "../i18n/index.ts";
import type { DashboardHeaderConfig, DashboardLayout, HomeMode } from "../dashboard/types.ts";
import { DEFAULT_PERSONALIZATION, type PersonalizationPrefs } from "../home/context.ts";
import type { TimeRangePreset } from "../history/analytics.ts";

export const VERSION = "6.1.0-beta.5";
export const RELEASE_NAME = "Performance & Lifecycle Update";
export const SCHEMA_VERSION = 7;
export const STORAGE_KEY = "obsidian:config:v7";
export const BACKUP_KEY = "obsidian:config:backup";
export const LEGACY_KEYS = ["obsidian:config:v6", "obsidian:config:v5", "obsidian:config:v4", "obsidian:config:v3"] as const;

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
  Obsidian: { bg: "#09090b", surface1: "#101014", surface2: "#17171c", surface3: "#202027", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" },
  AMOLED: { bg: "#000000", surface1: "#000000", surface2: "#0c0c0e", surface3: "#16161a", text: "#fafafa", subtext: "#a1a1aa", muted: "#6b6b73", accent: "#e8e8ea", border: "#1a1a1f" },
  TokyoNight: { bg: "#1a1b26", surface1: "#16161e", surface2: "#1f2335", surface3: "#292e42", text: "#c0caf5", subtext: "#9aa5ce", muted: "#565f89", accent: "#bb9af7", border: "#2a2f45" },
  Midnight: { bg: "#060a14", surface1: "#0a1020", surface2: "#0f172a", surface3: "#17223b", text: "#eef2ff", subtext: "#9aa8c0", muted: "#5d6b84", accent: "#38bdf8", border: "#1a2540" },
  Arctic: { bg: "#f4f6f9", surface1: "#ffffff", surface2: "#eceff4", surface3: "#e1e6ee", text: "#111827", subtext: "#4b5563", muted: "#8a94a6", accent: "#0b72e7", border: "#d6dbe4" },
  Graphite: { bg: "#121214", surface1: "#17171a", surface2: "#1d1d21", surface3: "#26262b", text: "#f4f4f5", subtext: "#a1a1aa", muted: "#6f6f78", accent: "#d4d4d8", border: "#2a2a30" },
  Aurora: { bg: "#0a0912", surface1: "#0f0d19", surface2: "#161325", surface3: "#1f1b34", text: "#f5f3ff", subtext: "#aaa6c2", muted: "#77729a", accent: "#a78bfa", border: "#262140" },
  Dynamic: { bg: "#09090b", surface1: "#101014", surface2: "#17171c", surface3: "#202027", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" },
};

export const PRESET_KEYS: (keyof Preset)[] = ["bg", "surface1", "surface2", "surface3", "text", "subtext", "muted", "accent", "border"];

export const ENUMS = {
  language: ["auto", ...SUPPORTED_LOCALES],
  appearanceMode: ["manual", "daynight", "system"],
  typography: ["system", "inter", "geometric", "mono", "custom"],
  focusHide: ["dim", "sidebars", "all"],
  focusTimer: ["free", "pomodoro", "custom"],
  density: ["compact", "comfortable", "spacious"],
  libraryMode: ["expanded", "compact", "artwork"],
  headerStyle: ["cinematic", "compact", "dynamic", "monochrome", "amoled"],
  playlistLayout: ["compact", "standard", "expanded", "grid"],
  dockLayout: ["standard", "compact"],
  progressStyle: ["line", "thick", "pill"],
  timeDisplay: ["total", "remaining"],
  artworkClickAction: ["navigate", "cinematic", "center"],
  centerTab: ["now", "lyrics", "queue"],
  cinematicMode: ["tv", "lyrics", "artwork", "clock", "nowplaying", "ambient"],
  cinematicBg: ["amoled", "static", "gradient", "ambient", "blurred", "mono"],
  cinematicAlign: ["left", "center"],
  sidebarFullHeight: ["none", "left", "right", "both"],
  cinematicIslandStyle: ["transparent", "glass", "solid"],
  cinematicClockFormat: ["24h", "12h"],
  shuffleMode: ["native", "random", "balanced", "discovery", "favorites", "rediscover", "flow", "diversity", "album", "antirepeat", "custom"],
  performanceMode: ["balanced", "maximum", "reduced", "full"],
  textContrast: ["standard", "high", "soft"],
  focusRing: ["normal", "high"],
  scrollbarStyle: ["thin", "minimal", "native"],
  homeMode: ["obsidian", "native", "hybrid"],
  dashboardBorders: ["subtle", "none", "prominent"],
  dashboardFont: ["sans", "theme", "mono"],
  insightsDefaultPeriod: ["today", "yesterday", "7d", "30d", "90d", "thisMonth", "thisYear", "prevYear", "all"],
} as const;

type E<K extends keyof typeof ENUMS> = (typeof ENUMS)[K][number];

export interface Shortcuts {
  palette: string;
  settings: string;
  cinematic: string;
  history: string;
  insights: string;
  center: string;
  focus: string;
  shuffle: string;
}

export interface ShuffleWeights {
  randomness: number;
  diversity: number;
  artistSeparation: number;
  recentExclusionHours: number;
  skipPenalty: number;
  favoritePreference: number;
  rediscoveryPreference: number;
  queueLength: number;
}

export interface AudioProfile {
  name: string;
  volume: number;
}

export type NpSectionId = "track" | "artist" | "artistTracks" | "session" | "activity";
export interface NpSection { id: NpSectionId; enabled: boolean; collapsed: boolean }
export const NP_SECTION_IDS: readonly NpSectionId[] = ["track", "artist", "artistTracks", "session", "activity"];
export const DEFAULT_NP_SECTIONS: NpSection[] = [
  { id: "track", enabled: true, collapsed: false },
  { id: "artist", enabled: true, collapsed: false },
  { id: "artistTracks", enabled: true, collapsed: true },
  { id: "session", enabled: false, collapsed: false },
  { id: "activity", enabled: false, collapsed: false },
];
export interface SidebarSection {
  enabled: boolean; collapsed: boolean;
  home: boolean; insights: boolean; history: boolean; shuffle: boolean; settings: boolean; customize: boolean;
  stats: boolean; statsCollapsed: boolean; streak: boolean;
}
export const DEFAULT_SIDEBAR_SECTION: SidebarSection = { enabled: true, collapsed: false, home: true, insights: true, history: true, shuffle: true, settings: true, customize: true, stats: true, statsCollapsed: false, streak: true };

export interface Pin { uri: string; name: string; subtitle: string; image: string }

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
  accentOverride: string;
  dynamicAccent: boolean;
  radius: number;
  borders: boolean;
  ambientArtwork: boolean;
  // typography
  typography: E<"typography">;
  customFont: string;
  fontFamily: string;
  fontCssUrl: string;
  fontEverywhere: boolean;
  focusHide: E<"focusHide">;
  focusTimer: E<"focusTimer">;
  focusLength: number;
  focusBreak: number;
  focusDim: number;
  centerShowArtist: boolean;
  centerShowAlbum: boolean;
  centerShowNext: boolean;
  centerArtMax: number;
  fontScale: number;
  // responsive layout engine
  sidebarSwap: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftWidth: number;
  rightWidth: number;
  // density & browsing
  density: E<"density">;
  gridGap: number;
  libraryMode: E<"libraryMode">;
  libraryArtwork: number;
  hidePodcasts: boolean;
  artistHeader: E<"headerStyle">;
  albumHeader: E<"headerStyle">;
  playlistHeader: E<"headerStyle">;
  playlistLayout: E<"playlistLayout">;
  showAlbumColumn: boolean;
  showDateAddedColumn: boolean;
  // single-row playback dock
  dockEnabled: boolean;
  dockLayout: E<"dockLayout">;
  dockHeight: number;
  dockArtwork: number;
  progressStyle: E<"progressStyle">;
  timeDisplay: E<"timeDisplay">;
  artworkClickAction: E<"artworkClickAction">;
  // playback center
  centerEnabled: boolean;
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
  cinematicArtSize: number;
  cinematicShowArtist: boolean;
  sidebarFullHeight: E<"sidebarFullHeight">;
  cinematicIslandStyle: E<"cinematicIslandStyle">;
  cinematicIslandOpacity: number;
  cinematicClockFormat: E<"cinematicClockFormat">;
  cinematicClockSeconds: boolean;
  cinematicClockDate: boolean;
  cinematicClockSize: number;
  // intelligence & history
  shuffleMode: E<"shuffleMode">;
  shuffleWeights: ShuffleWeights;
  historyEnabled: boolean;
  historyRetentionDays: number;
  audioProfiles: AudioProfile[];
  // home dashboard & insights (6.1.0)
  homeMode: HomeMode;
  /** Home presentation revision already applied to this profile (drives one-time upgrade migrations). */
  homeUiRev: number;
  /** Typography migration applied (1 = proportional sans default; monospace only for numbers). */
  typographyRev: number;
  /** Dynamic greetings, contextual messages, atmosphere and recommendations (all independently switchable). */
  homePersonalization: PersonalizationPrefs;
  /** Obsidian section inside the Spotify library sidebar. */
  sidebarSection: SidebarSection;
  /** Ordered, individually switchable Obsidian sections of the Now Playing panel. */
  nowPlayingSections: NpSection[];
  activeLayoutId: string;
  dashboardLayouts: Record<string, DashboardLayout>;
  dashboardDensity: E<"density">;
  dashboardBorders: E<"dashboardBorders">;
  /** Home workspace typeface: readable proportional sans (default), the global theme font, or monospace. */
  dashboardFont: E<"dashboardFont">;
  dashboardHeader: DashboardHeaderConfig;
  insightsDefaultPeriod: TimeRangePreset;
  /** Items pinned locally in Obsidian (never written to the Spotify library). */
  pins: Pin[];
  // accessibility & performance
  textContrast: E<"textContrast">;
  focusRing: E<"focusRing">;
  scrollbarStyle: E<"scrollbarStyle">;
  performanceMode: E<"performanceMode">;
  profiling: boolean;
  shortcuts: Shortcuts;
  unknown: Record<string, unknown>;
}

export const DEFAULT_SHORTCUTS: Shortcuts = {
  palette: "Ctrl+K",
  settings: "Alt+O",
  cinematic: "Alt+L",
  history: "Alt+H",
  insights: "Alt+I",
  center: "Alt+P",
  focus: "Alt+F",
  shuffle: "Alt+S",
};

export const DEFAULT_DASHBOARD_HEADER: DashboardHeaderConfig = {
  showGreeting: true,
  showClock: true,
  showDate: true,
  showTitle: true,
  titleText: "Obsidian Home",
  showLayoutSelector: true,
  showEditButton: true,
  showAddButton: true,
  showResetButton: true,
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
  radius: 10,
  borders: false,
  ambientArtwork: false,
  typography: "system",
  customFont: "",
  fontFamily: "Cascadia Code",
  fontCssUrl: "",
  fontEverywhere: true,
  focusHide: "dim",
  focusTimer: "free",
  focusLength: 25,
  focusBreak: 5,
  focusDim: 0.14,
  centerShowArtist: true,
  centerShowAlbum: true,
  centerShowNext: true,
  centerArtMax: 480,
  fontScale: 100,
  sidebarSwap: false,
  leftCollapsed: false,
  rightCollapsed: false,
  leftWidth: 280,
  rightWidth: 340,
  density: "comfortable",
  gridGap: 16,
  libraryMode: "expanded",
  libraryArtwork: 48,
  hidePodcasts: false,
  artistHeader: "cinematic",
  albumHeader: "dynamic",
  playlistHeader: "dynamic",
  playlistLayout: "standard",
  showAlbumColumn: true,
  showDateAddedColumn: true,
  dockEnabled: true,
  dockLayout: "standard",
  dockHeight: 76,
  dockArtwork: 48,
  progressStyle: "line",
  timeDisplay: "total",
  artworkClickAction: "navigate",
  centerEnabled: true,
  centerDefaultTab: "now",
  centerLyricsSize: 19,
  cinematicMode: "tv",
  cinematicBg: "amoled",
  cinematicStaticColor: "#09090b",
  cinematicAlign: "left",
  cinematicFontSize: 52,
  cinematicLineHeight: 1.35,
  cinematicInactiveOpacity: 0.32,
  cinematicOffsetMs: 0,
  cinematicIdleSec: 3,
  cinematicBrightness: 0.5,
  cinematicBlur: 48,
  cinematicFullscreen: false,
  cinematicArtSize: 400,
  cinematicShowArtist: true,
  sidebarFullHeight: "none",
  cinematicIslandStyle: "glass",
  cinematicIslandOpacity: 0.35,
  cinematicClockFormat: "24h",
  cinematicClockSeconds: false,
  cinematicClockDate: true,
  cinematicClockSize: 132,
  shuffleMode: "native",
  shuffleWeights: DEFAULT_WEIGHTS,
  historyEnabled: true,
  historyRetentionDays: 0,
  audioProfiles: [],
  homeMode: "obsidian",
  homeUiRev: 0,
  typographyRev: 0,
  homePersonalization: DEFAULT_PERSONALIZATION,
  sidebarSection: DEFAULT_SIDEBAR_SECTION,
  nowPlayingSections: DEFAULT_NP_SECTIONS,
  activeLayoutId: "preset-minimal",
  dashboardLayouts: {},
  dashboardDensity: "comfortable",
  dashboardBorders: "subtle",
  dashboardFont: "theme",
  dashboardHeader: DEFAULT_DASHBOARD_HEADER,
  insightsDefaultPeriod: "30d",
  pins: [],
  textContrast: "standard",
  focusRing: "normal",
  scrollbarStyle: "thin",
  performanceMode: "balanced",
  profiling: false,
  shortcuts: DEFAULT_SHORTCUTS,
  unknown: {},
};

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

const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  3: (s) => ({ ...s, schemaVersion: 4 }),
  4: (s) => {
    const o = { ...s };
    if (o.animationSpeed === "smooth") o.animationSpeed = "balanced";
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
    const preset = BUILTIN_PRESETS[String(o.preset)];
    if (typeof o.accentColor === "string" && preset && normalizeHex(o.accentColor, "") === preset.accent) delete o.accentColor;
    mv("accentColor", "accentOverride");
    delete o.backgroundColor;
    delete o.surfaceBrightness;
    mv("borderRadius", "radius", (v) => clamp(v, 0, 20, 10));
    if (o.autoDayNight === true) o.appearanceMode = "daynight";
    delete o.autoDayNight;
    delete o.panelSpacing;
    delete o.glassEffects;
    delete o.glowIntensity;
    if (o.headerStyle === "dark") o.artistHeader = o.albumHeader = o.playlistHeader = "amoled";
    else if (o.headerStyle === "native") o.artistHeader = o.albumHeader = o.playlistHeader = "dynamic";
    delete o.headerStyle;
    delete o.cmdPaletteEnabled;
    if (o.sidebarStyle === "minimal") o.libraryMode = "compact";
    delete o.sidebarStyle;
    mv("rightSidebarWidth", "centerWidth", (v) => (v === 0 ? 340 : v));
    delete o.npvAbout;
    delete o.npvCredits;
    delete o.npvRelated;
    mv("pcLyricsSize", "centerLyricsSize");
    mv("playerLayout", "dockLayout");
    mv("artworkSize", "dockArtwork");
    delete o.playButtonSize;
    if (o.dynamicColors === "accent" || o.dynamicColors === "both") o.dynamicAccent = true;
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
  6: (s) => {
    const o: Record<string, unknown> = { ...s };
    if (typeof o.sidebarWidth === "number" && o.sidebarWidth >= 220) o.leftWidth = o.sidebarWidth;
    delete o.sidebarWidth;
    if (typeof o.centerWidth === "number" && o.centerWidth >= 280) o.rightWidth = o.centerWidth;
    delete o.centerWidth;
    // Map legacy multi-row dock layouts to single-row standard/compact
    if (o.dockLayout === "compact" || o.dockLayout === "minimal") o.dockLayout = "compact";
    else o.dockLayout = "standard";
    if (typeof o.dockHeight === "number") o.dockHeight = clamp(o.dockHeight, 64, 92, 76);
    if (typeof o.dockArtwork === "number") o.dockArtwork = clamp(o.dockArtwork, 40, 64, 48);
    // Remove removed statistics/goals/dock-clutter fields
    for (const k of [
      "goalsEnabled", "goalDailyMin", "goalWeeklyMin", "goalWeeklyNewArtists",
      "hideHomeRecommendations", "dockControlScale", "dockRadius", "dockBackground",
      "dockShowAlbum", "dockShowLyrics", "dockShowQueue", "dockShowConnect", "dockShowCinematic", "dockShowFullscreen",
    ]) delete o[k];
    if (o.shortcuts && typeof o.shortcuts === "object") {
      const sc = { ...(o.shortcuts as Record<string, unknown>) };
      delete sc.analytics;
      o.shortcuts = sc;
    }
    o.schemaVersion = 7;
    return o;
  },
};

export function migrate(raw: unknown): { data: Record<string, unknown>; from: number } {
  let o: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as object) } : {};
  let v = typeof o.schemaVersion === "number" ? o.schemaVersion : 3;
  const from = v;
  if (v > SCHEMA_VERSION) v = SCHEMA_VERSION;
  while (v < SCHEMA_VERSION && MIGRATIONS[v]) {
    o = MIGRATIONS[v](o);
    v = typeof o.schemaVersion === "number" ? o.schemaVersion : v + 1;
  }
  return { data: o, from };
}

const KNOWN = new Set<string>(Object.keys(DEFAULT_CONFIG));

const PIN_URI = /^spotify:(track|album|artist|playlist|show|episode):[A-Za-z0-9]{1,64}$/;
export const MAX_PINS = 60;

/** Keeps only well-formed, unique pins; imported configs are untrusted input. */
export function validatePins(raw: unknown): Pin[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Pin[] = [];
  for (const r of raw) {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const uri = typeof o.uri === "string" ? o.uri : "";
    const name = str(o.name, "", 200);
    if (!PIN_URI.test(uri) || !name || seen.has(uri)) continue;
    seen.add(uri);
    out.push({ uri, name, subtitle: str(o.subtitle, "", 200), image: typeof o.image === "string" && /^(https:\/\/|spotify:image:)/.test(o.image) ? o.image.slice(0, 500) : "" });
    if (out.length >= MAX_PINS) break;
  }
  return out;
}

export function validateConfig(raw: unknown): Config {
  const { data: s } = migrate(raw);
  const d = DEFAULT_CONFIG;
  // Typography rev 2: restore Obsidian's signature bundled Cascadia Code as the default typeface.
  // Users whose font was auto-cleared by rev 1 (typographyRev === 1 with empty fontFamily and fontEverywhere === false)
  // are restored to Cascadia Code; any explicit custom font choice is preserved untouched.
  const rev = Number(s.typographyRev) || 0;
  const restoreDefaultCascadia = rev < 2 && (s.fontFamily === "" || s.fontFamily === undefined) && s.fontEverywhere === false;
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
    language: s.language === "auto" || !s.language ? "auto" : pick(typeof s.language === "string" ? normalizeLocale(s.language) : s.language, ENUMS.language, d.language),
    preset: pick(s.preset, names, d.preset),
    customPresets,
    appearanceMode: pick(s.appearanceMode, ENUMS.appearanceMode, d.appearanceMode),
    dayPreset: pick(s.dayPreset, names, d.dayPreset),
    nightPreset: pick(s.nightPreset, names, d.nightPreset),
    dayStartHour: Math.round(clamp(s.dayStartHour, 0, 23, d.dayStartHour)),
    nightStartHour: Math.round(clamp(s.nightStartHour, 0, 23, d.nightStartHour)),
    accentOverride: accent,
    dynamicAccent: bool(s.dynamicAccent, d.dynamicAccent),
    radius: clamp(s.radius, 0, 20, d.radius),
    borders: bool(s.borders, d.borders),
    ambientArtwork: bool(s.ambientArtwork, d.ambientArtwork),
    typography: pick(s.typography, ENUMS.typography, d.typography),
    customFont: typeof s.customFont === "string" ? s.customFont.replace(/[^\p{L}\p{N} _.-]/gu, "").slice(0, 60) : d.customFont,
    fontFamily: restoreDefaultCascadia ? d.fontFamily : typeof s.fontFamily === "string" ? s.fontFamily.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80) : d.fontFamily,
    fontCssUrl: typeof s.fontCssUrl === "string" && /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=&:;@+,.%_-]{1,2000}$/.test(s.fontCssUrl) ? s.fontCssUrl : "",
    fontEverywhere: restoreDefaultCascadia ? true : bool(s.fontEverywhere, d.fontEverywhere),
    typographyRev: 2,
    focusHide: pick(s.focusHide, ENUMS.focusHide, d.focusHide),
    focusTimer: pick(s.focusTimer, ENUMS.focusTimer, d.focusTimer),
    focusLength: Math.round(clamp(s.focusLength, 5, 180, d.focusLength)),
    focusBreak: Math.round(clamp(s.focusBreak, 1, 30, d.focusBreak)),
    focusDim: clamp(s.focusDim, 0.02, 0.6, d.focusDim),
    centerShowArtist: bool(s.centerShowArtist, d.centerShowArtist),
    centerShowAlbum: bool(s.centerShowAlbum, d.centerShowAlbum),
    centerShowNext: bool(s.centerShowNext, d.centerShowNext),
    centerArtMax: Math.round(clamp(s.centerArtMax, 200, 480, d.centerArtMax)),
    fontScale: clamp(s.fontScale, 85, 125, d.fontScale),
    sidebarSwap: bool(s.sidebarSwap, d.sidebarSwap),
    leftCollapsed: bool(s.leftCollapsed, d.leftCollapsed),
    rightCollapsed: bool(s.rightCollapsed, d.rightCollapsed),
    leftWidth: Math.round(clamp(s.leftWidth, 220, 460, d.leftWidth)),
    rightWidth: Math.round(clamp(s.rightWidth, 280, 480, d.rightWidth)),
    density: pick(s.density, ENUMS.density, d.density),
    gridGap: clamp(s.gridGap, 12, 24, d.gridGap),
    libraryMode: pick(s.libraryMode, ENUMS.libraryMode, d.libraryMode),
    libraryArtwork: clamp(s.libraryArtwork, 32, 64, d.libraryArtwork),
    hidePodcasts: bool(s.hidePodcasts, d.hidePodcasts),
    artistHeader: pick(s.artistHeader, ENUMS.headerStyle, d.artistHeader),
    albumHeader: pick(s.albumHeader, ENUMS.headerStyle, d.albumHeader),
    playlistHeader: pick(s.playlistHeader, ENUMS.headerStyle, d.playlistHeader),
    playlistLayout: pick(s.playlistLayout, ENUMS.playlistLayout, d.playlistLayout),
    showAlbumColumn: bool(s.showAlbumColumn, d.showAlbumColumn),
    showDateAddedColumn: bool(s.showDateAddedColumn, d.showDateAddedColumn),
    dockEnabled: bool(s.dockEnabled, d.dockEnabled),
    dockLayout: pick(s.dockLayout, ENUMS.dockLayout, d.dockLayout),
    dockHeight: Math.round(clamp(s.dockHeight, 64, 92, d.dockHeight)),
    dockArtwork: Math.round(clamp(s.dockArtwork, 40, 64, d.dockArtwork)),
    progressStyle: pick(s.progressStyle, ENUMS.progressStyle, d.progressStyle),
    timeDisplay: pick(s.timeDisplay, ENUMS.timeDisplay, d.timeDisplay),
    artworkClickAction: pick(s.artworkClickAction === "fullscreen" ? "cinematic" : s.artworkClickAction, ENUMS.artworkClickAction, d.artworkClickAction),
    centerEnabled: bool(s.centerEnabled, d.centerEnabled),
    centerDefaultTab: pick(s.centerDefaultTab, ENUMS.centerTab, d.centerDefaultTab),
    centerLyricsSize: clamp(s.centerLyricsSize, 14, 30, d.centerLyricsSize),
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
    cinematicArtSize: Math.round(clamp(s.cinematicArtSize, 160, 560, d.cinematicArtSize)),
    cinematicShowArtist: bool(s.cinematicShowArtist, d.cinematicShowArtist),
    sidebarFullHeight: pick(s.sidebarFullHeight, ENUMS.sidebarFullHeight, d.sidebarFullHeight),
    cinematicIslandStyle: pick(s.cinematicIslandStyle, ENUMS.cinematicIslandStyle, d.cinematicIslandStyle),
    cinematicIslandOpacity: clamp(s.cinematicIslandOpacity, 0.05, 0.95, d.cinematicIslandOpacity),
    cinematicClockFormat: pick(s.cinematicClockFormat, ENUMS.cinematicClockFormat, d.cinematicClockFormat),
    cinematicClockSeconds: bool(s.cinematicClockSeconds, d.cinematicClockSeconds),
    cinematicClockDate: bool(s.cinematicClockDate, d.cinematicClockDate),
    cinematicClockSize: Math.round(clamp(s.cinematicClockSize, 56, 280, d.cinematicClockSize)),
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
    audioProfiles: profiles,
    homeMode: pick(s.homeMode, ENUMS.homeMode, d.homeMode),
    homeUiRev: clamp(s.homeUiRev, 0, 1000, 0),
    sidebarSection: (() => {
      const o = (s.sidebarSection && typeof s.sidebarSection === "object" ? s.sidebarSection : {}) as Record<string, unknown>;
      const D = DEFAULT_SIDEBAR_SECTION;
      return Object.fromEntries((Object.keys(D) as (keyof SidebarSection)[]).map((k) => [k, bool(o[k], D[k])])) as unknown as SidebarSection;
    })(),
    nowPlayingSections: (() => {
      const raw = Array.isArray(s.nowPlayingSections) ? (s.nowPlayingSections as unknown[]) : [];
      const seen = new Set<NpSectionId>();
      const out: NpSection[] = [];
      for (const r of raw) {
        const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        const id = o.id as NpSectionId;
        if (!NP_SECTION_IDS.includes(id) || seen.has(id)) continue;
        seen.add(id);
        const d = DEFAULT_NP_SECTIONS.find((x) => x.id === id)!;
        out.push({ id, enabled: bool(o.enabled, d.enabled), collapsed: bool(o.collapsed, d.collapsed) });
      }
      for (const d of DEFAULT_NP_SECTIONS) if (!seen.has(d.id)) out.push({ ...d });
      return out;
    })(),
    homePersonalization: (() => {
      const hp = (s.homePersonalization && typeof s.homePersonalization === "object" ? s.homePersonalization : {}) as Record<string, unknown>;
      const D = DEFAULT_PERSONALIZATION;
      const oneOf = <T extends string>(v: unknown, list: readonly T[], fb: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fb);
      return {
        dynamicGreetings: bool(hp.dynamicGreetings, D.dynamicGreetings),
        displayName: str(hp.displayName, D.displayName, 60),
        contextMessages: bool(hp.contextMessages, D.contextMessages),
        statsInGreeting: bool(hp.statsInGreeting, D.statsInGreeting),
        seasonal: bool(hp.seasonal, D.seasonal),
        holidays: bool(hp.holidays, D.holidays),
        atmosphere: bool(hp.atmosphere, D.atmosphere),
        contextRecs: bool(hp.contextRecs, D.contextRecs),
        greetingStyle: oneOf(hp.greetingStyle, ["minimal", "friendly", "expressive", "custom"] as const, D.greetingStyle),
        customGreeting: str(hp.customGreeting, D.customGreeting, 120),
        timeFormat: oneOf(hp.timeFormat, ["auto", "12h", "24h"] as const, D.timeFormat),
        dateMode: oneOf(hp.dateMode, ["full", "short", "hidden"] as const, D.dateMode),
      };
    })(),
    activeLayoutId: str(s.activeLayoutId, d.activeLayoutId, 64),
    dashboardLayouts: s.dashboardLayouts && typeof s.dashboardLayouts === "object" && !Array.isArray(s.dashboardLayouts)
      ? (s.dashboardLayouts as Record<string, DashboardLayout>)
      : {},
    dashboardDensity: pick(s.dashboardDensity, ENUMS.density, d.dashboardDensity),
    dashboardBorders: pick(s.dashboardBorders, ENUMS.dashboardBorders, d.dashboardBorders),
    dashboardFont: pick(s.dashboardFont, ENUMS.dashboardFont, d.dashboardFont),
    dashboardHeader: (() => {
      const dh = (s.dashboardHeader && typeof s.dashboardHeader === "object" ? s.dashboardHeader : {}) as Record<string, unknown>;
      return {
        showGreeting: bool(dh.showGreeting, DEFAULT_DASHBOARD_HEADER.showGreeting),
        showClock: bool(dh.showClock, DEFAULT_DASHBOARD_HEADER.showClock),
        showDate: bool(dh.showDate, DEFAULT_DASHBOARD_HEADER.showDate),
        showTitle: bool(dh.showTitle, DEFAULT_DASHBOARD_HEADER.showTitle),
        titleText: str(dh.titleText, DEFAULT_DASHBOARD_HEADER.titleText, 64),
        showLayoutSelector: bool(dh.showLayoutSelector, DEFAULT_DASHBOARD_HEADER.showLayoutSelector),
        showEditButton: bool(dh.showEditButton, DEFAULT_DASHBOARD_HEADER.showEditButton),
        showAddButton: bool(dh.showAddButton, DEFAULT_DASHBOARD_HEADER.showAddButton),
        showResetButton: bool(dh.showResetButton, DEFAULT_DASHBOARD_HEADER.showResetButton),
      };
    })(),
    insightsDefaultPeriod: pick(s.insightsDefaultPeriod, ENUMS.insightsDefaultPeriod, d.insightsDefaultPeriod),
    pins: validatePins(s.pins),
    textContrast: pick(s.textContrast, ENUMS.textContrast, d.textContrast),
    focusRing: pick(s.focusRing, ENUMS.focusRing, d.focusRing),
    scrollbarStyle: pick(s.scrollbarStyle, ENUMS.scrollbarStyle, d.scrollbarStyle),
    performanceMode: pick(s.performanceMode, ENUMS.performanceMode, d.performanceMode),
    profiling: bool(s.profiling, d.profiling),
    shortcuts,
    unknown,
  };
}

export const CATEGORY_KEYS: Record<string, (keyof Config)[]> = {
  general: ["artworkClickAction"],
  layout: ["sidebarSwap", "leftCollapsed", "rightCollapsed", "leftWidth", "rightWidth", "sidebarFullHeight"],
  appearance: ["preset", "appearanceMode", "dayPreset", "nightPreset", "dayStartHour", "nightStartHour", "radius", "borders", "ambientArtwork"],
  colors: ["accentOverride", "dynamicAccent"],
  typography: ["typography", "fontScale", "customFont", "fontEverywhere", "fontFamily", "fontCssUrl"],
  library: ["libraryMode", "libraryArtwork", "hidePodcasts", "density"],
  home: ["gridGap", "homeMode", "activeLayoutId", "dashboardDensity", "dashboardBorders", "dashboardFont", "dashboardHeader", "homePersonalization", "sidebarSection"],
  insights: ["insightsDefaultPeriod"],
  artists: ["artistHeader"],
  albums: ["albumHeader"],
  playlists: ["playlistHeader", "playlistLayout", "showAlbumColumn", "showDateAddedColumn"],
  dock: ["dockEnabled", "dockLayout", "dockHeight", "dockArtwork", "progressStyle", "timeDisplay"],
  center: ["centerEnabled", "centerDefaultTab", "centerLyricsSize", "nowPlayingSections"],
  cinematic: ["cinematicMode", "cinematicBg", "cinematicStaticColor", "cinematicAlign", "cinematicFontSize", "cinematicLineHeight", "cinematicInactiveOpacity", "cinematicOffsetMs", "cinematicIdleSec", "cinematicBrightness", "cinematicBlur", "cinematicFullscreen", "cinematicIslandStyle", "cinematicIslandOpacity", "cinematicClockFormat", "cinematicClockSeconds", "cinematicClockDate", "cinematicClockSize", "cinematicArtSize", "cinematicShowArtist"],
  shuffle: ["shuffleMode", "shuffleWeights"],
  history: ["historyEnabled", "historyRetentionDays"],
  accessibility: ["textContrast", "focusRing", "scrollbarStyle"],
  shortcuts: ["shortcuts"],
  performance: ["performanceMode", "profiling"],
  language: ["language"],
};

export function resetCategory(cfg: Config, cat: string): Config {
  const keys = CATEGORY_KEYS[cat];
  if (!keys) return cfg;
  const next: any = { ...cfg };
  for (const k of keys) next[k] = vClone(DEFAULT_CONFIG[k]);
  return validateConfig(next);
}

function vClone<T>(v: T): T {
  return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;
}

export function resolvePreset(cfg: Config, name = cfg.preset): Preset {
  return BUILTIN_PRESETS[name] || cfg.customPresets[name] || BUILTIN_PRESETS.Obsidian;
}

export function effectivePresetName(cfg: Config, hour: number, prefersLight: boolean | null): string {
  if (cfg.appearanceMode === "daynight") {
    const { dayStartHour: a, nightStartHour: b } = cfg;
    const isDay = a < b ? hour >= a && hour < b : hour >= a || hour < b;
    return isDay ? cfg.dayPreset : cfg.nightPreset;
  }
  if (cfg.appearanceMode === "system" && prefersLight !== null) return prefersLight ? cfg.dayPreset : cfg.nightPreset;
  return cfg.preset;
}
