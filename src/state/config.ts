import { normalizeHex } from "../core/color.ts";
import { normalizeLocale, SUPPORTED_LOCALES } from "../i18n/index.ts";
import type { DashboardHeaderConfig, DashboardLayout, HomeMode } from "../dashboard/types.ts";
import { DEFAULT_PERSONALIZATION, type PersonalizationPrefs } from "../home/context.ts";
import type { TimeRangePreset } from "../history/analytics.ts";
import { DEFAULT_DOCK_EXTRA, DEFAULT_ISLANDS, DEFAULT_LIB, DEFAULT_SLOTS, DEFAULT_TOPBAR, DEFAULT_VIDEO, slotsFromItems, validateDockExtra, validateIslands, validateKeys, validateLib, validateMacros, validateProfiles, validateRules, validateSlots, validateThemeExtra, validateTopbar, validateVideo, type DockExtra, type DockSlots, type IslandsCfg, type KeyMap, type LibCfg, type Macro, type ThemeExtra, type ThemeRule, type TopbarCfg, type UiProfile, type VideoCfg, PROFILE_PARTS, type ProfilePart } from "./studio.ts";

export const VERSION = "8.0.0-beta.1";
export const RELEASE_NAME = "Obsidian Radar";
export const SCHEMA_VERSION = 9;
export const STORAGE_KEY = "obsidian:config:v9";
export const BACKUP_KEY = "obsidian:config:backup";
export const LEGACY_KEYS = ["obsidian:config:v8", "obsidian:config:v7", "obsidian:config:v6", "obsidian:config:v5", "obsidian:config:v4", "obsidian:config:v3"] as const;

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
  librarySort: ["recent", "added", "name", "creator"],
  libraryMode: ["expanded", "compact", "artwork"],
  headerStyle: ["cinematic", "compact", "dynamic", "monochrome", "amoled"],
  listLayout: ["classic", "compact", "detailed", "gallery", "analytics"],
  listDensity: ["dense", "normal", "roomy"],
  searchLayout: ["cards", "list"],
  dockLayout: ["stacked", "inline", "left"],
  dockMode: ["floating", "integrated"],
  dockBackground: ["solid", "glass", "artwork", "clear"],
  progressStyle: ["line", "thick", "pill", "edge"],
  radiusPreset: ["sharp", "subtle", "balanced", "soft", "round", "custom"],
  timeDisplay: ["total", "remaining"],
  artworkClickAction: ["navigate", "cinematic", "center"],
  centerTab: ["now", "lyrics", "queue"],
  sidebarFullHeight: ["none", "left", "right", "both"],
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

export type ListLayout = (typeof ENUMS)["listLayout"][number];
/** Pages Obsidian draws itself. A page that is switched off is Spotify's own. */
export const PAGE_VIEWS = ["playlist", "liked", "album", "artist", "search", "browse", "profile", "show"] as const;
export type PageView = (typeof PAGE_VIEWS)[number];
/** Groups under "All" on the search page, in the default order. */
export const SEARCH_SECTIONS = ["tracks", "artists", "albums", "playlists", "shows", "episodes", "audiobooks", "users", "genres"] as const;
export type SearchSection = (typeof SEARCH_SECTIONS)[number];
export const LIST_KINDS = ["playlist", "liked", "album"] as const;
export type ListKind = (typeof LIST_KINDS)[number];
export const TRACK_COLUMNS = ["index", "cover", "artist", "album", "added", "addedBy", "year", "playcount", "plays", "lastPlayed", "offline", "lists", "like", "duration"] as const;
export type TrackColumn = (typeof TRACK_COLUMNS)[number];
/** The user's order, completed with the columns it does not know yet (added after their usual neighbour). */
export function columnOrder(raw: unknown): TrackColumn[] {
  const known = TRACK_COLUMNS as readonly string[];
  const out = (Array.isArray(raw) ? [...new Set(raw)].filter((k): k is TrackColumn => known.includes(k as string)) : []);
  TRACK_COLUMNS.forEach((k, i) => { if (!out.includes(k)) out.splice(i ? out.indexOf(TRACK_COLUMNS[i - 1]) + 1 : 0, 0, k); });
  return out;
}
const flags = <K extends string>(keys: readonly K[], raw: unknown, d: Record<K, boolean>): Record<K, boolean> =>
  Object.fromEntries(keys.map((k) => [k, typeof (raw as any)?.[k] === "boolean" ? (raw as any)[k] : d[k]])) as Record<K, boolean>;

type E<K extends keyof typeof ENUMS> = (typeof ENUMS)[K][number];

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

/** Parts of the "Now playing" panel, in the user's order. */
export const PANEL_SECTIONS = ["artwork", "title", "artist", "album", "next", "bio"] as const;
export type PanelSectionId = (typeof PANEL_SECTIONS)[number];
export interface PanelSection { id: PanelSectionId; on: boolean }
export const DEFAULT_PANEL_SECTIONS: PanelSection[] = PANEL_SECTIONS.map((id) => ({ id, on: true }));
export interface SidebarSection {
  enabled: boolean; collapsed: boolean;
  home: boolean; insights: boolean; history: boolean; shuffle: boolean; settings: boolean; customize: boolean;
  stats: boolean; statsCollapsed: boolean; streak: boolean;
}
export const DEFAULT_SIDEBAR_SECTION: SidebarSection = { enabled: true, collapsed: false, home: true, insights: true, history: true, shuffle: true, settings: true, customize: true, stats: true, statsCollapsed: false, streak: true };

/** Corner radius per group of surfaces, in px. */
export interface Radii { panel: number; card: number; button: number; artwork: number; floating: number }
export const RADIUS_KEYS: readonly (keyof Radii)[] = ["panel", "card", "button", "artwork", "floating"];
export const RADIUS_PRESETS: Record<Exclude<E<"radiusPreset">, "custom">, Radii> = {
  sharp: { panel: 0, card: 0, button: 0, artwork: 0, floating: 0 },
  subtle: { panel: 6, card: 6, button: 4, artwork: 3, floating: 8 },
  balanced: { panel: 10, card: 10, button: 6, artwork: 6, floating: 14 },
  soft: { panel: 16, card: 14, button: 10, artwork: 8, floating: 18 },
  round: { panel: 24, card: 20, button: 18, artwork: 14, floating: 24 },
};
/** What one former "corner radius" value meant for each group: keeps upgraded profiles looking the same. */
export function radiiFromRadius(v: number): Radii {
  const sm = Math.max(4, Math.round(v * 0.6));
  return { panel: v, card: v, button: sm, artwork: sm, floating: Math.min(20, Math.round(v * 1.4)) };
}

/** Everything a player preset decides. */
export const DOCK_LOOK_KEYS = ["dockLayout", "dockMode", "dockHeight", "dockArtwork", "dockBackground", "dockOpacity", "dockRadius", "dockSlots", "dockExtra", "progressStyle"] as const;
export type DockLook = Pick<Config, (typeof DOCK_LOOK_KEYS)[number]>;
const slots = (left: string[], center: string[], right: string[]): DockSlots => ({ left, center, right });
const TRANSPORT = DEFAULT_SLOTS.center, extra = (p: Partial<DockExtra> = {}): DockExtra => ({ ...DEFAULT_DOCK_EXTRA, ...p });
const DOCK_BASE: DockLook = { dockLayout: "stacked", dockMode: "floating", dockHeight: 76, dockArtwork: 48, dockBackground: "solid", dockOpacity: 1, dockRadius: -1, dockSlots: DEFAULT_SLOTS, dockExtra: DEFAULT_DOCK_EXTRA, progressStyle: "line" };
export const DOCK_PRESETS: Record<string, DockLook> = {
  signature: DOCK_BASE,
  slim: { ...DOCK_BASE, dockLayout: "inline", dockHeight: 56, dockArtwork: 38, dockSlots: slots(["cover", "info", "like", "add"], TRANSPORT, ["volume", "video", "queue", "connect", "more"]) },
  studio: { ...DOCK_BASE, dockLayout: "left", dockHeight: 88, dockArtwork: 64, dockSlots: slots(["cover", "info", "like", "add"], [...TRANSPORT, "volume"], ["video", "lyrics", "queue", "cinematic", "mini", "connect", "more"]), progressStyle: "thick" },
  edge: { ...DOCK_BASE, dockMode: "integrated", dockHeight: 64, dockArtwork: 44, dockRadius: 0, dockExtra: extra({ time: false }), progressStyle: "edge" },
  cover: { ...DOCK_BASE, dockHeight: 92, dockArtwork: 72, dockBackground: "artwork", dockOpacity: 0.7, dockSlots: slots(["cover", "info", "like", "add"], TRANSPORT, ["volume", "video", "lyrics", "queue", "cinematic", "connect", "more"]), progressStyle: "pill" },
  minimal: { ...DOCK_BASE, dockHeight: 64, dockArtwork: 44, dockBackground: "clear", dockSlots: slots(["cover", "info", "like"], ["prev", "play", "next"], ["queue", "connect", "more"]) },
  controls: { ...DOCK_BASE, dockHeight: 84, dockSlots: slots(["cover", "info", "like"], ["shuffle", "back15", "prev", "play", "next", "fwd15", "repeat"], ["volume", "lyrics", "queue", "sleep", "connect", "more"]), dockExtra: extra({ buttons: 42, thumb: "always" }), progressStyle: "thick" },
  analytic: { ...DOCK_BASE, dockHeight: 80, dockSlots: slots(["cover", "info", "like", "add", "details"], TRANSPORT, ["volume", "radio", "share", "queue", "connect", "more"]) },
  theatre: { ...DOCK_BASE, dockHeight: 84, dockArtwork: 60, dockBackground: "glass", dockOpacity: 0.55, dockSlots: slots(["cover", "info", "like"], TRANSPORT, ["volume", "video", "lyrics", "cinematic", "connect", "more"]), dockExtra: extra({ accent: true }), progressStyle: "pill" },
};
export function validateDockLook(raw: unknown, fb: DockLook = DOCK_PRESETS.signature): DockLook {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const old = !o.dockSlots && (o.dockItems !== undefined || o.dockVolume !== undefined);
  return {
    dockLayout: pick(o.dockLayout, ENUMS.dockLayout, fb.dockLayout),
    dockMode: pick(o.dockMode, ENUMS.dockMode, fb.dockMode),
    dockHeight: Math.round(clamp(o.dockHeight, 52, 128, fb.dockHeight)),
    dockArtwork: Math.round(clamp(o.dockArtwork, 32, 112, fb.dockArtwork)),
    dockBackground: pick(o.dockBackground, ENUMS.dockBackground, fb.dockBackground),
    dockOpacity: clamp(o.dockOpacity, 0.2, 1, fb.dockOpacity),
    dockRadius: Math.round(clamp(o.dockRadius, -1, 48, fb.dockRadius)),
    dockSlots: old ? slotsFromItems(o.dockItems, o.dockVolume) : validateSlots(o.dockSlots, fb.dockSlots),
    dockExtra: validateDockExtra(old ? { time: (o.dockItems as Record<string, unknown> | undefined)?.time !== false } : o.dockExtra, fb.dockExtra),
    progressStyle: pick(o.progressStyle, ENUMS.progressStyle, fb.progressStyle),
  };
}
/** Name of the player preset the configuration matches, or "" for an own arrangement. */
export function matchingDockPreset(c: DockLook, custom: Record<string, DockLook> = {}): string {
  const key = (l: DockLook) => JSON.stringify(DOCK_LOOK_KEYS.map((k) => l[k]));
  const want = key(c);
  return Object.entries({ ...DOCK_PRESETS, ...custom }).find(([, l]) => key(l) === want)?.[0] ?? "";
}

/** Everything a cinematic composition decides. */
export const CINE_ENUMS = {
  scene: ["cover", "lyrics", "video", "clock"],
  art: ["left", "center", "right", "corner", "hidden"],
  shape: ["soft", "sharp", "vinyl"],
  face: ["theme", "sans", "serif"],
  lyrics: ["side", "center", "line", "hidden"],
  meta: ["art", "corner", "top", "hidden"],
  align: ["left", "center"],
  controls: ["island", "bar", "minimal", "hidden"],
  surface: ["transparent", "glass", "solid"],
  progress: ["controls", "edge", "hidden"],
  bg: ["amoled", "static", "gradient", "ambient", "blurred", "cover"],
  motion: ["none", "drift"],
  aspect: ["fill", "21:9", "16:9", "4:3"],
  video: ["off", "frame", "fill"],
} as const;
type CE<K extends keyof typeof CINE_ENUMS> = (typeof CINE_ENUMS)[K][number];
export interface CineLook {
  scene: CE<"scene">; shape: CE<"shape">; face: CE<"face">; /** The current line in the colour of the cover. */ tint: boolean; /** Other lines out of focus. */ soft: boolean; saturation: number; grain: boolean;
  art: CE<"art">; artSize: number; lyrics: CE<"lyrics">; meta: CE<"meta">; artist: boolean; album: boolean; next: boolean; align: CE<"align">;
  font: number; weight: number; lineHeight: number; inactive: number;
  controls: CE<"controls">; surface: CE<"surface">; surfaceOpacity: number; progress: CE<"progress">;
  bg: CE<"bg">; color: string; brightness: number; blur: number; contrast: number; motion: CE<"motion">;
  clock: boolean; clock12: boolean; clockSeconds: boolean; clockDate: boolean; clockSize: number;
  idleSec: number; hideCursor: boolean; aspect: CE<"aspect">; video: CE<"video">;
}
export const CINE_BASE: CineLook = {
  scene: "cover", shape: "soft", face: "theme", tint: false, soft: false, saturation: 1, grain: false,
  art: "left", artSize: 420, lyrics: "side", meta: "art", artist: true, album: false, next: false, align: "left", font: 52, weight: 700, lineHeight: 1.35, inactive: 0.32,
  controls: "island", surface: "glass", surfaceOpacity: 0.35, progress: "controls", bg: "amoled", color: "#09090b", brightness: 0.5, blur: 48, contrast: 0.3, motion: "none",
  clock: false, clock12: false, clockSeconds: false, clockDate: true, clockSize: 132, idleSec: 3, hideCursor: true, aspect: "fill", video: "frame",
};
export const CINE_SCENES = CINE_ENUMS.scene;
export type CineScene = CE<"scene">;
/** The four scenes as they come. What the user changes in one is remembered in `cineScenes`. */
export const CINE_PRESETS: Record<string, CineLook> = {
  cover: { ...CINE_BASE, art: "center", artSize: 480, lyrics: "line", align: "center", font: 34, weight: 600, bg: "gradient" },
  lyrics: { ...CINE_BASE, scene: "lyrics", art: "corner", artSize: 140, lyrics: "center", meta: "corner", font: 64, bg: "ambient", soft: true },
  video: { ...CINE_BASE, scene: "video", art: "hidden", lyrics: "hidden", meta: "corner", controls: "bar", surface: "transparent", bg: "blurred", video: "fill" },
  clock: { ...CINE_BASE, scene: "clock", art: "corner", artSize: 200, lyrics: "hidden", meta: "corner", controls: "hidden", progress: "hidden", bg: "blurred", blur: 72, motion: "drift", clock: true },
};
/** Names from before the scenes, still held by shortcuts and macros. */
export const OLD_CINE: Record<string, CineScene> = { album: "cover", stage: "cover", minimal: "lyrics", immersive: "lyrics", ambient: "clock", videoLyrics: "video", videoInfo: "video", videoOnly: "video" };
export function validateCine(raw: unknown, fb: CineLook = CINE_PRESETS.cover): CineLook {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const e = <K extends keyof typeof CINE_ENUMS>(k: K): CE<K> => pick(o[k], CINE_ENUMS[k] as readonly CE<K>[], (fb as unknown as Record<string, unknown>)[k] as CE<K>);
  // looks stored before there were scenes
  const scene: CineScene = o.scene || !o.art ? e("scene") : o.clock === true && o.lyrics === "hidden" ? "clock" : o.video === "fill" ? "video" : o.lyrics === "center" || (o.lyrics !== "hidden" && (o.art === "hidden" || o.art === "corner")) ? "lyrics" : "cover";
  return {
    scene, shape: e("shape"), face: e("face"), tint: bool(o.tint, fb.tint), soft: bool(o.soft, o.scene ? fb.soft : false), saturation: clamp(o.saturation, 0, 2, fb.saturation), grain: bool(o.grain, fb.grain),
    art: e("art"), artSize: Math.round(clamp(o.artSize, 120, 720, fb.artSize)), lyrics: e("lyrics"), meta: e("meta"), artist: bool(o.artist, fb.artist), album: bool(o.album, fb.album), next: bool(o.next, fb.next), align: e("align"),
    font: Math.round(clamp(o.font, 20, 110, fb.font)), weight: Math.round(clamp(o.weight, 300, 800, fb.weight) / 100) * 100, lineHeight: clamp(o.lineHeight, 1.1, 1.9, fb.lineHeight), inactive: clamp(o.inactive, 0.05, 0.8, fb.inactive),
    controls: e("controls"), surface: e("surface"), surfaceOpacity: clamp(o.surfaceOpacity, 0.05, 0.95, fb.surfaceOpacity), progress: e("progress"),
    bg: e("bg"), color: normalizeHex(o.color, fb.color), brightness: clamp(o.brightness, 0.15, 1, fb.brightness), blur: Math.round(clamp(o.blur, 0, 120, fb.blur)), contrast: clamp(o.contrast, 0, 0.9, fb.contrast), motion: e("motion"),
    clock: bool(o.clock, fb.clock), clock12: bool(o.clock12, fb.clock12), clockSeconds: bool(o.clockSeconds, fb.clockSeconds), clockDate: bool(o.clockDate, fb.clockDate), clockSize: Math.round(clamp(o.clockSize, 40, 280, fb.clockSize)),
    idleSec: Math.round(clamp(o.idleSec, 0, 30, fb.idleSec)), hideCursor: bool(o.hideCursor, fb.hideCursor), aspect: e("aspect"), video: e("video"),
  };
}
export const sameCine = (a: CineLook, b: CineLook): boolean => (Object.keys(CINE_BASE) as (keyof CineLook)[]).every((k) => a[k] === b[k]);
/** Where the picture really goes. A small corner cover, or none, has no room for it, so it takes the whole window. */
export const cineVideoPlace = (l: CineLook): CineLook["video"] => (l.video === "frame" && (l.art === "corner" || l.art === "hidden") ? "fill" : l.video);
/** Choosing the video scene also starts the video. */
export const isVideoCine = (l: CineLook): boolean => l.scene === "video";
/** Some places exclude each other. The one just chosen stays and the other moves, so no choice gives a broken picture. */
export function settleCine(l: CineLook, chosen: Partial<CineLook>): CineLook {
  const big = l.art === "left" || l.art === "center" || l.art === "right", out = { ...l };
  if (chosen.lyrics) { if (l.lyrics === "center" && big) out.art = "corner"; else if (l.lyrics === "side" && l.art === "center") out.art = "left"; }
  else if (chosen.art) { if (l.art === "center" && (l.lyrics === "side" || l.lyrics === "center")) out.lyrics = "line"; else if (big && l.lyrics === "center") out.lyrics = "side"; }
  if (out.art === "corner" && out.meta === "art") out.meta = "corner"; else if ((out.art === "left" || out.art === "center" || out.art === "right") && !big && out.meta === "corner") out.meta = "art";
  if (chosen.art && big && l.meta === "corner") out.meta = "art";
  return out;
}
/** Another scene, as the user left it; the present one is remembered. */
export const switchScene = (c: Config, to: CineScene): Partial<Config> => ({ cine: { ...(c.cineScenes[to] ?? CINE_PRESETS[to]) }, cineScenes: { ...c.cineScenes, [c.cine.scene]: { ...c.cine } } });
/** Name of the composition the configuration matches, or "" for an own one. */
export const matchingCinePreset = (c: CineLook, custom: Record<string, CineLook> = {}): string => Object.entries({ ...CINE_PRESETS, ...custom }).find(([, l]) => sameCine(l, c))?.[0] ?? "";
/** Compositions as they were stored before version 8. */
function cineFromFlat(o: Record<string, any>): CineLook | null {
  if (!Object.keys(o).some((k) => /^cinematic(Mode|Bg|FontSize|ArtSize|Align|Blur|Brightness|IdleSec|IslandStyle)$/.test(k))) return null;
  const base = { tv: CINE_BASE, lyrics: CINE_PRESETS.lyrics, artwork: { ...CINE_PRESETS.cover, lyrics: "hidden" }, nowplaying: { ...CINE_PRESETS.cover, lyrics: "hidden" }, ambient: CINE_PRESETS.cover, clock: { ...CINE_PRESETS.clock, bg: "amoled" } }[String(o.cinematicMode ?? "tv")] ?? CINE_BASE;
  const defined = Object.fromEntries(Object.entries({
    bg: o.cinematicBg === "mono" ? "gradient" : o.cinematicBg, color: o.cinematicStaticColor, align: o.cinematicMode === "lyrics" || o.cinematicMode === "tv" || !o.cinematicMode ? o.cinematicAlign : undefined, font: o.cinematicFontSize, lineHeight: o.cinematicLineHeight,
    inactive: o.cinematicInactiveOpacity, idleSec: o.cinematicIdleSec, brightness: o.cinematicBrightness, blur: o.cinematicBlur, artSize: o.cinematicMode === "clock" || o.cinematicMode === "lyrics" ? undefined : o.cinematicArtSize, artist: o.cinematicShowArtist,
    surface: o.cinematicIslandStyle, surfaceOpacity: o.cinematicIslandOpacity, clock12: o.cinematicClockFormat === undefined ? undefined : o.cinematicClockFormat === "12h", clockSeconds: o.cinematicClockSeconds, clockDate: o.cinematicClockDate, clockSize: o.cinematicClockSize,
  }).filter(([, v]) => v !== undefined));
  return validateCine({ ...base, ...defined }, CINE_BASE);
}

/** Obsidian Radar (Beta). There is no background scanning: Radar reads only while it is open. */
export interface RadarCfg {
  enabled: boolean;
  /** The button on artist pages. */
  entry: boolean;
  /** Keeps the last answers on this computer. */
  cache: boolean;
  /** Loads details and more merchandise only when asked for. */
  lazy: boolean;
  /** The refresh button. */
  refresh: boolean;
  ttlMin: number;
  external: boolean;
  notifications: boolean;
  region: "worldwide" | "nearby";
}
export const RADAR_TTLS = [5, 15, 30, 60, 180, 720] as const;
export const DEFAULT_RADAR: RadarCfg = { enabled: true, entry: true, cache: true, lazy: true, refresh: true, ttlMin: 30, external: false, notifications: false, region: "worldwide" };
export function validateRadar(raw: unknown): RadarCfg {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = (k: "enabled" | "entry" | "cache" | "lazy" | "refresh" | "external" | "notifications") => (typeof o[k] === "boolean" ? (o[k] as boolean) : DEFAULT_RADAR[k]);
  const ttl = Number(o.ttlMin);
  return { enabled: b("enabled"), entry: b("entry"), cache: b("cache"), lazy: b("lazy"), refresh: b("refresh"), external: b("external"), notifications: b("notifications"),
    ttlMin: Number.isFinite(ttl) && ttl > 0 ? Math.round(Math.min(1440, Math.max(5, ttl))) : DEFAULT_RADAR.ttlMin, region: o.region === "nearby" ? "nearby" : "worldwide" };
}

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
  radiusPreset: E<"radiusPreset">;
  radii: Radii;
  /** Space between the main surfaces and to the window edge, px. */
  panelGap: number;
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
  centerSections: PanelSection[];
  centerNextCount: number;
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
  /** Obsidian's library panel instead of Spotify's. */
  libraryOwn: boolean;
  libraryRail: boolean;
  librarySort: E<"librarySort">;
  libraryArtwork: number;
  hidePodcasts: boolean;
  artistHeader: E<"headerStyle">;
  albumHeader: E<"headerStyle">;
  playlistHeader: E<"headerStyle">;
  pageViews: Record<PageView, boolean>;
  listLayouts: Record<ListKind, ListLayout>;
  listColumns: Record<TrackColumn, boolean>;
  listColumnOrder: TrackColumn[];
  listDensity: E<"listDensity">;
  searchLayout: E<"searchLayout">;
  searchSections: SearchSection[];
  /** Obsidian's search field and drop-down instead of Spotify's. */
  searchOwn: boolean;
  // single-row playback dock
  dockEnabled: boolean;
  dockLayout: E<"dockLayout">;
  dockMode: E<"dockMode">;
  dockBackground: E<"dockBackground">;
  dockOpacity: number;
  /** -1 follows the radius of floating surfaces. */
  dockRadius: number;
  dockSlots: DockSlots;
  dockExtra: DockExtra;
  dockCustomPresets: Record<string, DockLook>;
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
  cine: CineLook;
  cineCustomPresets: Record<string, CineLook>;
  /** Each scene as the user left it. */
  cineScenes: Partial<Record<CineScene, CineLook>>;
  cinematicOffsetMs: number;
  cinematicFullscreen: boolean;
  sidebarFullHeight: E<"sidebarFullHeight">;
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
  /** Shortcuts that differ from the defaults, per action. */
  keys: KeyMap;
  macros: Macro[];
  palettePreview: boolean;
  topbar: TopbarCfg;
  islands: IslandsCfg;
  lib: LibCfg;
  video: VideoCfg;
  /** Tokens and effects of the user's own themes; the nine base colours stay in customPresets. */
  themeExtras: Record<string, ThemeExtra>;
  themeFavourites: string[];
  themeRules: ThemeRule[];
  uiProfiles: Record<string, UiProfile>;
  radar: RadarCfg;
  unknown: Record<string, unknown>;
}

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
  hidden: false,
  showName: true,
  showMessage: true,
  showStreak: true,
  size: "m",
  align: "left",
  compact: false,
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
  radiusPreset: "balanced",
  radii: RADIUS_PRESETS.balanced,
  panelGap: 8,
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
  centerSections: DEFAULT_PANEL_SECTIONS,
  centerNextCount: 3,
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
  libraryOwn: true,
  libraryRail: false,
  librarySort: "recent",
  libraryArtwork: 48,
  hidePodcasts: false,
  artistHeader: "cinematic",
  albumHeader: "dynamic",
  playlistHeader: "dynamic",
  pageViews: { playlist: true, liked: true, album: true, artist: true, search: true, browse: true, profile: true, show: true },
  listLayouts: { playlist: "classic", liked: "classic", album: "classic" },
  listColumns: { index: true, cover: true, artist: true, album: true, added: true, addedBy: false, year: false, playcount: true, plays: false, lastPlayed: false, offline: false, lists: true, like: true, duration: true },
  listColumnOrder: [...TRACK_COLUMNS],
  listDensity: "normal",
  searchLayout: "cards",
  searchSections: [...SEARCH_SECTIONS],
  searchOwn: true,
  dockEnabled: true,
  ...DOCK_PRESETS.signature,
  dockCustomPresets: {},
  timeDisplay: "total",
  artworkClickAction: "navigate",
  centerEnabled: true,
  centerDefaultTab: "now",
  centerLyricsSize: 19,
  cine: CINE_PRESETS.cover,
  cineCustomPresets: {},
  cineScenes: {},
  cinematicOffsetMs: 0,
  cinematicFullscreen: false,
  sidebarFullHeight: "none",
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
  keys: {},
  macros: [],
  palettePreview: true,
  topbar: DEFAULT_TOPBAR,
  islands: DEFAULT_ISLANDS,
  lib: DEFAULT_LIB,
  video: DEFAULT_VIDEO,
  themeExtras: {},
  themeFavourites: [],
  themeRules: [],
  uiProfiles: {},
  radar: DEFAULT_RADAR,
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
  7: (s) => {
    const o: Record<string, unknown> = { ...s };
    if (typeof o.radius === "number" && !o.radii) {
      o.radii = radiiFromRadius(clamp(o.radius, 0, 20, 10));
      o.radiusPreset = "custom";
    }
    delete o.radius;
    if (!o.centerSections) o.centerSections = PANEL_SECTIONS.map((id) => ({ id, on: !((id === "artist" || id === "bio") && o.centerShowArtist === false) && !(id === "album" && o.centerShowAlbum === false) && !(id === "next" && o.centerShowNext === false) }));
    for (const k of ["centerShowArtist", "centerShowAlbum", "centerShowNext", "nowPlayingSections"]) delete o[k]; // the statistics blocks moved to Insights
    if (!o.listLayouts) {
      const l = ({ compact: "compact", expanded: "detailed", grid: "gallery" } as Record<string, string>)[String(o.playlistLayout)] ?? "classic";
      o.listLayouts = { playlist: l, liked: l, album: "classic" };
      o.listColumns = { album: o.showAlbumColumn !== false, added: o.showDateAddedColumn !== false };
    }
    for (const k of ["playlistLayout", "showAlbumColumn", "showDateAddedColumn"]) delete o[k];
    // "compact" was the same arrangement with fixed smaller sizes
    if (o.dockLayout === "compact") { o.dockHeight = 68; o.dockArtwork = 44; }
    if (o.dockLayout === "compact" || o.dockLayout === "standard") o.dockLayout = "stacked";
    const cine = o.cine ? null : cineFromFlat(o);
    if (cine) o.cine = cine;
    for (const k of Object.keys(o)) if (/^cinematic(Mode|Bg|StaticColor|Align|FontSize|LineHeight|InactiveOpacity|IdleSec|Brightness|Blur|ArtSize|ShowArtist|Island(Style|Opacity)|Clock\w+)$/.test(k)) delete o[k];
    o.schemaVersion = 8;
    return o;
  },
  8: (s) => {
    const o: Record<string, unknown> = { ...s };
    // One shortcut per name became any number per action; only changed ones are carried over, so new defaults still reach everybody.
    const was: Record<string, [string, string]> = { palette: ["palette.toggle", "Ctrl+K"], settings: ["open.settings", "Alt+O"], cinematic: ["cinematic.toggle", "Alt+L"], history: ["open.history", "Alt+H"], insights: ["open.insights", "Alt+I"], center: ["panel.show", "Alt+P"], focus: ["focus.toggle", "Alt+F"], shuffle: ["shuffle.preview", "Alt+S"] };
    const sc = (o.shortcuts && typeof o.shortcuts === "object" ? o.shortcuts : {}) as Record<string, unknown>;
    if (!o.keys) o.keys = Object.fromEntries(Object.entries(was).filter(([k, [, def]]) => typeof sc[k] === "string" && sc[k] !== def).map(([k, [id]]) => [id, sc[k] ? [String(sc[k])] : []]));
    delete o.shortcuts;
    // dockItems and dockVolume are read by validateDockLook
    if (!o.dockSlots && (o.dockItems !== undefined || o.dockVolume !== undefined)) { o.dockSlots = slotsFromItems(o.dockItems, o.dockVolume); o.dockExtra = { time: (o.dockItems as Record<string, unknown> | undefined)?.time !== false }; }
    delete o.dockItems;
    delete o.dockVolume;
    o.schemaVersion = 9;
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
  const lib = validateLib(s.lib);
  const names = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(customPresets)];
  const w = (s.shuffleWeights && typeof s.shuffleWeights === "object" ? s.shuffleWeights : {}) as Record<string, unknown>;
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
    ...(() => {
      const preset = pick(s.radiusPreset, ENUMS.radiusPreset, d.radiusPreset);
      if (preset !== "custom") return { radiusPreset: preset, radii: { ...RADIUS_PRESETS[preset] } };
      const o = (s.radii && typeof s.radii === "object" ? s.radii : {}) as Record<string, unknown>;
      return { radiusPreset: preset, radii: Object.fromEntries(RADIUS_KEYS.map((k) => [k, Math.round(clamp(o[k], 0, 32, d.radii[k]))])) as unknown as Radii };
    })(),
    panelGap: Math.round(clamp(s.panelGap, 0, 32, d.panelGap)),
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
    centerSections: (() => {
      const seen = new Map<PanelSectionId, PanelSection>();
      for (const r of Array.isArray(s.centerSections) ? (s.centerSections as unknown[]) : []) {
        const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>, id = o.id as PanelSectionId;
        if (PANEL_SECTIONS.includes(id) && !seen.has(id)) seen.set(id, { id, on: bool(o.on, true) });
      }
      for (const id of PANEL_SECTIONS) if (!seen.has(id)) seen.set(id, { id, on: true });
      return [...seen.values()];
    })(),
    centerNextCount: Math.round(clamp(s.centerNextCount, 1, 10, d.centerNextCount)),
    centerArtMax: Math.round(clamp(s.centerArtMax, 200, 480, d.centerArtMax)),
    fontScale: clamp(s.fontScale, 85, 125, d.fontScale),
    sidebarSwap: bool(s.sidebarSwap, d.sidebarSwap),
    leftCollapsed: bool(s.leftCollapsed, d.leftCollapsed),
    rightCollapsed: bool(s.rightCollapsed, d.rightCollapsed),
    leftWidth: Math.round(clamp(s.leftWidth, lib.min, lib.max, d.leftWidth)),
    rightWidth: Math.round(clamp(s.rightWidth, 260, 640, d.rightWidth)),
    density: pick(s.density, ENUMS.density, d.density),
    gridGap: clamp(s.gridGap, 12, 24, d.gridGap),
    libraryMode: pick(s.libraryMode, ENUMS.libraryMode, d.libraryMode),
    libraryOwn: bool(s.libraryOwn, d.libraryOwn),
    libraryRail: bool(s.libraryRail, d.libraryRail),
    librarySort: pick(s.librarySort, ENUMS.librarySort, d.librarySort),
    libraryArtwork: clamp(s.libraryArtwork, 24, 96, d.libraryArtwork),
    hidePodcasts: bool(s.hidePodcasts, d.hidePodcasts),
    artistHeader: pick(s.artistHeader, ENUMS.headerStyle, d.artistHeader),
    albumHeader: pick(s.albumHeader, ENUMS.headerStyle, d.albumHeader),
    playlistHeader: pick(s.playlistHeader, ENUMS.headerStyle, d.playlistHeader),
    pageViews: flags(PAGE_VIEWS, s.pageViews, d.pageViews),
    listLayouts: Object.fromEntries(LIST_KINDS.map((k) => [k, pick((s.listLayouts as any)?.[k], ENUMS.listLayout, d.listLayouts[k])])) as Config["listLayouts"],
    listColumns: flags(TRACK_COLUMNS, s.listColumns, d.listColumns),
    listColumnOrder: columnOrder(s.listColumnOrder),
    listDensity: pick(s.listDensity, ENUMS.listDensity, d.listDensity),
    searchLayout: pick(s.searchLayout, ENUMS.searchLayout, d.searchLayout),
    searchSections: Array.isArray(s.searchSections) ? [...new Set(s.searchSections as unknown[])].filter((k): k is SearchSection => SEARCH_SECTIONS.includes(k as SearchSection)) : [...d.searchSections],
    searchOwn: bool(s.searchOwn, d.searchOwn),
    dockEnabled: bool(s.dockEnabled, d.dockEnabled),
    ...validateDockLook(s),
    dockCustomPresets: (() => {
      const out: Record<string, DockLook> = {};
      if (s.dockCustomPresets && typeof s.dockCustomPresets === "object") for (const [k, v] of Object.entries(s.dockCustomPresets as object).slice(0, 30)) {
        const name = sanitizePresetName(k);
        if (name && !DOCK_PRESETS[name]) out[name] = validateDockLook(v);
      }
      return out;
    })(),
    timeDisplay: pick(s.timeDisplay, ENUMS.timeDisplay, d.timeDisplay),
    artworkClickAction: pick(s.artworkClickAction === "fullscreen" ? "cinematic" : s.artworkClickAction, ENUMS.artworkClickAction, d.artworkClickAction),
    centerEnabled: bool(s.centerEnabled, d.centerEnabled),
    centerDefaultTab: pick(s.centerDefaultTab, ENUMS.centerTab, d.centerDefaultTab),
    centerLyricsSize: clamp(s.centerLyricsSize, 14, 30, d.centerLyricsSize),
    cine: validateCine(s.cine, d.cine),
    cineScenes: Object.fromEntries(CINE_SCENES.filter((n) => s.cineScenes && typeof s.cineScenes === "object" && (s.cineScenes as Record<string, unknown>)[n]).map((n) => [n, { ...validateCine((s.cineScenes as Record<string, unknown>)[n], CINE_PRESETS[n]), scene: n }])),
    cineCustomPresets: Object.fromEntries(Object.entries((s.cineCustomPresets && typeof s.cineCustomPresets === "object" ? s.cineCustomPresets : {}) as Record<string, unknown>).slice(0, 24).map(([n, v]) => [sanitizePresetName(n), validateCine(v)] as const).filter(([n]) => n && !CINE_PRESETS[n])),
    cinematicOffsetMs: Math.round(clamp(s.cinematicOffsetMs, -3000, 3000, d.cinematicOffsetMs)),
    cinematicFullscreen: bool(s.cinematicFullscreen, d.cinematicFullscreen),
    sidebarFullHeight: pick(s.sidebarFullHeight, ENUMS.sidebarFullHeight, d.sidebarFullHeight),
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
        hidden: bool(dh.hidden, false), showName: bool(dh.showName, true), showMessage: bool(dh.showMessage, true), showStreak: bool(dh.showStreak, true), compact: bool(dh.compact, false),
        size: pick(dh.size, ["s", "m", "l"] as const, "m"), align: pick(dh.align, ["left", "center", "right"] as const, "left"),
      };
    })(),
    insightsDefaultPeriod: pick(s.insightsDefaultPeriod, ENUMS.insightsDefaultPeriod, d.insightsDefaultPeriod),
    pins: validatePins(s.pins),
    textContrast: pick(s.textContrast, ENUMS.textContrast, d.textContrast),
    focusRing: pick(s.focusRing, ENUMS.focusRing, d.focusRing),
    scrollbarStyle: pick(s.scrollbarStyle, ENUMS.scrollbarStyle, d.scrollbarStyle),
    performanceMode: pick(s.performanceMode, ENUMS.performanceMode, d.performanceMode),
    profiling: bool(s.profiling, d.profiling),
    keys: validateKeys(s.keys),
    macros: validateMacros(s.macros),
    palettePreview: bool(s.palettePreview, d.palettePreview),
    topbar: validateTopbar(s.topbar),
    islands: validateIslands(s.islands),
    lib,
    video: validateVideo(s.video),
    radar: validateRadar(s.radar),
    themeExtras: Object.fromEntries(Object.entries((s.themeExtras && typeof s.themeExtras === "object" ? s.themeExtras : {}) as Record<string, unknown>).filter(([k]) => k in customPresets).map(([k, v]) => [k, validateThemeExtra(v)])),
    themeFavourites: Array.isArray(s.themeFavourites) ? [...new Set(s.themeFavourites as unknown[])].filter((k): k is string => typeof k === "string" && names.includes(k)) : [],
    themeRules: validateRules(s.themeRules).filter((r) => !r.preset || names.includes(r.preset)),
    uiProfiles: validateProfiles(s.uiProfiles, sanitizePresetName),
    unknown,
  };
}

export const CATEGORY_KEYS: Record<string, (keyof Config)[]> = {
  presets: ["preset"],
  colors: ["accentOverride", "dynamicAccent", "ambientArtwork"],
  shape: ["radiusPreset", "radii"],
  islands: ["islands", "panelGap", "borders"],
  topbar: ["topbar"],
  video: ["video"],
  radar: ["radar"],
  palette: ["palettePreview"],
  typography: ["typography", "fontScale", "customFont", "fontEverywhere", "fontFamily", "fontCssUrl"],
  daynight: ["appearanceMode", "dayPreset", "nightPreset", "dayStartHour", "nightStartHour"],
  panels: ["sidebarSwap", "leftCollapsed", "rightCollapsed", "leftWidth", "rightWidth", "sidebarFullHeight"],
  sidebar: ["sidebarSection"],
  library: ["libraryOwn", "libraryRail", "librarySort", "libraryMode", "libraryArtwork", "hidePodcasts", "density", "lib"],
  pages: ["pageViews"],
  lists: ["listLayouts", "listColumns", "listColumnOrder", "listDensity"],
  headers: ["artistHeader", "albumHeader", "playlistHeader"],
  search: ["searchOwn", "searchLayout", "searchSections"],
  dock: ["dockEnabled", ...DOCK_LOOK_KEYS, "timeDisplay", "artworkClickAction"],
  shuffle: ["shuffleMode", "shuffleWeights"],
  center: ["centerEnabled", "centerDefaultTab", "centerLyricsSize", "centerSections", "centerNextCount", "centerArtMax"],
  cinematic: ["cine", "cineScenes", "cinematicOffsetMs", "cinematicFullscreen"],
  home: ["gridGap", "homeMode", "activeLayoutId", "dashboardDensity", "dashboardBorders", "dashboardFont"],
  greeting: ["dashboardHeader", "homePersonalization"],
  history: ["historyEnabled", "historyRetentionDays", "insightsDefaultPeriod"],
  performance: ["performanceMode", "profiling"],
  accessibility: ["textContrast", "focusRing", "scrollbarStyle"],
  language: ["language"],
  shortcuts: ["keys", "macros"],
  focus: ["focusHide", "focusTimer", "focusLength", "focusBreak", "focusDim"],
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

/** Settings an interface profile carries, copied out of the running configuration. */
export function captureProfile(cfg: Config, parts: ProfilePart[]): UiProfile {
  return { parts, data: vClone(Object.fromEntries(parts.flatMap((p) => PROFILE_PARTS[p]).map((k) => [k, (cfg as unknown as Record<string, unknown>)[k]]))) };
}
/** Everything the profile does not carry stays as it is; the values pass the same checks as an import. */
export const applyProfile = (cfg: Config, p: UiProfile): Config => validateConfig({ ...cfg, ...vClone(p.data) });
