/** Settings added with schema 9: shortcuts, top bar, islands, player modules, library panel, video, theme tokens and interface profiles. Pure. */
import { HEX_RE } from "../core/color.ts";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const flag = (v: unknown, fb: boolean): boolean => (typeof v === "boolean" ? v : fb);
const num = (v: unknown, min: number, max: number, fb: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fb);
const int = (v: unknown, min: number, max: number, fb: number): number => Math.round(num(v, min, max, fb));
const one = <T extends string>(v: unknown, list: readonly T[], fb: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : fb);
const text = (v: unknown, max: number, fb = ""): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) || fb : fb);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const flagsOf = <T extends object>(raw: unknown, d: T): T => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === "boolean" ? flag(obj(raw)[k], v) : v])) as T;

// ---------------------------------------------------------------- shortcuts

/** An action, optionally with a value: "theme.set:TokyoNight". */
export const ACTION_REF = /^[a-z][a-zA-Z0-9.-]{1,48}(:[^\u0000-\u001f<>]{1,120})?$/;
export const isRef = (v: unknown): v is string => typeof v === "string" && ACTION_REF.test(v);
export type KeyMap = Record<string, string[]>;
/** Only what differs from the defaults; an empty list means the action has no shortcut. */
export function validateKeys(raw: unknown): KeyMap {
  const out: KeyMap = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 400)) if (isRef(k) && Array.isArray(v)) out[k] = [...new Set(v.map((x) => text(x, 60)).filter(Boolean))].slice(0, 6);
  return out;
}
export interface Macro { id: string; name: string; steps: string[] }
export const validateMacros = (raw: unknown): Macro[] => list(raw, 40).map((r) => ({ id: text(obj(r).id, 24).replace(/[^a-z0-9-]/g, ""), name: text(obj(r).name, 40), steps: list(obj(r).steps, 12).filter(isRef).filter((s) => !s.startsWith("macro.")) })).filter((m) => m.id && m.name);

// ---------------------------------------------------------------- top bar

export const TOP_ITEMS = ["back", "forward", "home", "search", "browse", "marketplace", "library", "panel", "palette", "insights", "history", "downloads", "cinematic", "profiles", "theme", "settings", "notifications", "friends", "account"] as const;
export interface TopbarCfg { own: boolean; left: string[]; center: string[]; right: string[]; icon: number; gap: number; compact: boolean; controls: "auto" | "native" | "own"; priority: Record<string, TopPriority>; rev: number }
/** How long an item stays in a narrowing bar; "menu" means it lives in the "…" menu by the user's choice. */
export const TOP_PRIORITIES = ["critical", "high", "normal", "low", "menu"] as const;
export type TopPriority = (typeof TOP_PRIORITIES)[number];
/** Basic navigation: outside the hiding mechanism altogether, whatever a saved priority says. The search field and window buttons are too. */
export const TOP_FIXED: readonly string[] = ["back", "forward", "home", "browse", "more"];
const PRIORITY: Record<string, TopPriority> = { account: "high", downloads: "high", settings: "high", library: "low", panel: "low", cinematic: "low", theme: "low", profiles: "low", history: "low", insights: "low" };
export const topPriority = (c: Pick<TopbarCfg, "priority">, id: string): TopPriority => (TOP_FIXED.includes(id) ? "critical" : c.priority[id] ?? PRIORITY[id] ?? "normal");
export const DEFAULT_TOPBAR: TopbarCfg = { own: true, left: ["back", "forward", "marketplace"], center: ["home", "search"], right: ["palette", "cinematic", "sep", "notifications", "friends", "settings", "account"], icon: 20, gap: 2, compact: false, controls: "auto", priority: {}, rev: 2 };
const OLD_RIGHT = "library,panel,sep,palette,cinematic,sep,notifications,friends,settings,account";
/** "sep" and "space" may repeat; "do:<action>" is a button of the user's own. */
const topItem = (v: unknown): v is string => v === "sep" || v === "space" || (TOP_ITEMS as readonly unknown[]).includes(v) || (typeof v === "string" && v.startsWith("do:") && isRef(v.slice(3)));
export function placeOnce(zones: unknown[][], ok: (v: unknown) => v is string, max = 24): string[][] {
  const seen = new Set<string>();
  return zones.map((z) => z.filter(ok).filter((v) => v === "sep" || v === "space" || (!seen.has(v) && !!seen.add(v))).slice(0, max));
}
export function validateTopbar(raw: unknown): TopbarCfg {
  const o = obj(raw), d = DEFAULT_TOPBAR, has = ["left", "center", "right"].some((k) => Array.isArray(o[k]));
  const [left, center, right] = has ? placeOnce([list(o.left, 40), list(o.center, 40), list(o.right, 40)], topItem) : [d.left, d.center, d.right].map((x) => [...x]);
  // the two width buttons left the default bar; only an untouched old default is moved along, once
  if (Number(o.rev ?? 0) < 2 && right.join() === OLD_RIGHT) right.splice(0, 3);
  const priority = Object.fromEntries(Object.entries(obj(o.priority)).filter(([k, v]) => topItem(k) && (TOP_PRIORITIES as readonly unknown[]).includes(v))) as Record<string, TopPriority>;
  // the search field is anchored to the middle of the bar
  for (const z of [left, right]) { const i = z.indexOf("search"); if (i >= 0) { z.splice(i, 1); center.push("search"); } }
  // the search field has a Browse button of its own
  if (center.includes("search")) for (const z of [left, center, right]) { const i = z.indexOf("browse"); if (i >= 0) z.splice(i, 1); }
  return { own: flag(o.own, d.own), left, center, right, icon: int(o.icon, 16, 24, d.icon), gap: int(o.gap, 0, 12, d.gap), compact: flag(o.compact, d.compact), controls: one(o.controls, ["auto", "native", "own"], d.controls), priority, rev: 2 };
}

// ---------------------------------------------------------------- islands

export interface IslandsCfg { left: boolean; right: boolean; dock: boolean; top: boolean; outer: number; border: number; shadow: number; seam: boolean; back: string }
export const DEFAULT_ISLANDS: IslandsCfg = { left: false, right: false, dock: false, top: false, outer: -1, border: 1, shadow: 0, seam: true, back: "" };
export const ISLAND_MODES: Record<string, Pick<IslandsCfg, "left" | "right" | "dock" | "top">> = {
  separate: { left: false, right: false, dock: false, top: false },
  left: { left: true, right: false, dock: false, top: false },
  right: { left: false, right: true, dock: false, top: false },
  panels: { left: true, right: true, dock: false, top: false },
  dock: { left: true, right: true, dock: true, top: false },
  unified: { left: true, right: true, dock: true, top: true },
};
export const islandMode = (i: IslandsCfg): string => Object.entries(ISLAND_MODES).find(([, m]) => (["left", "right", "dock", "top"] as const).every((k) => m[k] === i[k]))?.[0] ?? "custom";
export function validateIslands(raw: unknown): IslandsCfg {
  const o = obj(raw), d = DEFAULT_ISLANDS;
  return { ...flagsOf(o, d), outer: int(o.outer, -1, 32, d.outer), border: int(o.border, 0, 3, d.border), shadow: int(o.shadow, 0, 3, d.shadow), back: typeof o.back === "string" && HEX_RE.test(o.back) ? o.back.toLowerCase() : "" };
}

// ---------------------------------------------------------------- player modules

export const DOCK_MODULES = ["cover", "info", "like", "add", "details", "shuffle", "prev", "play", "next", "repeat", "back15", "fwd15", "volume", "lyrics", "queue", "video", "cinematic", "mini", "connect", "sleep", "focus", "download", "radio", "share", "more"] as const;
export interface DockSlots { left: string[]; center: string[]; right: string[] }
export const DEFAULT_SLOTS: DockSlots = { left: ["cover", "info", "like", "add"], center: ["shuffle", "prev", "play", "next", "repeat"], right: ["volume", "video", "lyrics", "queue", "cinematic", "mini", "connect", "more"] };
const dockModule = (v: unknown): v is string => v === "sep" || v === "space" || (DOCK_MODULES as readonly unknown[]).includes(v) || (typeof v === "string" && v.startsWith("do:") && isRef(v.slice(3)));
export function validateSlots(raw: unknown, fb: DockSlots = DEFAULT_SLOTS): DockSlots {
  const o = obj(raw);
  if (!["left", "center", "right"].some((k) => Array.isArray(o[k]))) return { left: [...fb.left], center: [...fb.center], right: [...fb.right] };
  const [left, center, right] = placeOnce([list(o.left, 40), list(o.center, 40), list(o.right, 40)], dockModule);
  // playback can always be started and stopped from the bar
  if (![...left, ...center, ...right].includes("play")) center.push("play");
  return { left, center, right };
}
/** Slots for a player described by the on/off switches used before schema 9. */
export function slotsFromItems(items: unknown, volume: unknown): DockSlots {
  const o = obj(items), on = (k: string) => o[k] !== false;
  return {
    left: ["cover", "info", ...(on("like") ? ["like"] : []), "add"],
    center: [...(on("shuffle") ? ["shuffle"] : []), "prev", "play", "next", ...(on("repeat") ? ["repeat"] : []), ...(volume === "transport" ? ["volume"] : [])],
    right: [...(volume === "transport" || volume === "hidden" ? [] : ["volume"]), "video", ...["lyrics", "queue", "cinematic", "mini", "connect", "more"].filter(on)],
  };
}
export const DOCK_GESTURES = ["coverDouble", "coverMiddle", "infoDouble", "barDouble", "barMiddle"] as const;
export interface DockExtra {
  position: "bottom" | "top"; width: number; margin: number; border: number; blur: number; buttons: number; gap: number; thickness: number; thumb: "hover" | "always" | "none";
  art: "square" | "round" | "vinyl"; gradient: string; accent: boolean; time: boolean; labels: boolean; wheel: "none" | "volume" | "seek" | "track"; gestures: Record<string, string>;
}
export const DEFAULT_DOCK_EXTRA: DockExtra = { position: "bottom", width: 100, margin: 0, border: 1, blur: 24, buttons: 36, gap: 4, thickness: 4, thumb: "hover", art: "square", gradient: "", accent: false, time: true, labels: false, wheel: "none", gestures: {} };
export function validateDockExtra(raw: unknown, d: DockExtra = DEFAULT_DOCK_EXTRA): DockExtra {
  const o = obj(raw);
  return {
    position: one(o.position, ["bottom", "top"], d.position), width: int(o.width, 40, 100, d.width), margin: int(o.margin, 0, 24, d.margin), border: int(o.border, 0, 3, d.border), blur: int(o.blur, 0, 60, d.blur), buttons: int(o.buttons, 28, 48, d.buttons), gap: int(o.gap, 0, 16, d.gap),
    thickness: int(o.thickness, 2, 12, d.thickness), thumb: one(o.thumb, ["hover", "always", "none"], d.thumb), art: one(o.art, ["square", "round", "vinyl"], d.art), gradient: isGradient(o.gradient) ? o.gradient : d.gradient, accent: flag(o.accent, d.accent), time: flag(o.time, d.time), labels: flag(o.labels, d.labels),
    wheel: one(o.wheel, ["none", "volume", "seek", "track"], d.wheel), gestures: Object.fromEntries(DOCK_GESTURES.map((k) => [k, obj(o.gestures)[k]]).filter(([, v]) => isRef(v))) as Record<string, string>,
  };
}

// ---------------------------------------------------------------- library panel

export const LIB_SECTIONS = ["pinned", "recent", "added", "playlists", "albums", "artists", "podcasts", "audiobooks", "downloaded", "local", "folders", "collections"] as const;
export type LibSectionId = (typeof LIB_SECTIONS)[number];
export interface LibSection { id: LibSectionId; on: boolean; collapsed: boolean; limit: number }
export const LIB_VARIANTS = ["icons", "compact", "standard", "extended", "covers", "big", "tree", "custom"] as const;
export interface LibFilter { name: string; tab: string; text: string; smart: string }
export interface LibCollection { id: string; name: string; uris: string[] }
export interface LibCfg {
  variant: (typeof LIB_VARIANTS)[number]; row: number; font: number; cover: number;
  owner: boolean; type: boolean; downloaded: boolean; pins: boolean; header: boolean; search: boolean; filters: boolean; play: boolean; foot: boolean;
  min: number; max: number; autoRail: number; grouped: boolean; hover: boolean; overlay: boolean; remember: boolean;
  sections: LibSection[]; saved: LibFilter[]; collections: LibCollection[];
}
export const DEFAULT_LIB: LibCfg = {
  variant: "custom", row: 0, font: 100, cover: 118, owner: true, type: true, downloaded: true, pins: true, header: true, search: true, filters: true, play: true, foot: false,
  min: 220, max: 460, autoRail: 0, grouped: false, hover: false, overlay: false, remember: true, sections: LIB_SECTIONS.map((id) => ({ id, on: true, collapsed: false, limit: 0 })), saved: [], collections: [],
};
export const LIB_SMART = ["", "never", "month", "top", "forgotten", "downloaded", "own"] as const;
const URI = /^spotify:(track|album|artist|playlist|show|episode|audiobook|folder|user:[^:]{1,64}:folder):[A-Za-z0-9]{1,64}$/;
export function validateLib(raw: unknown): LibCfg {
  const o = obj(raw), d = DEFAULT_LIB, seen = new Map<string, LibSection>();
  for (const r of list(o.sections, 40)) { const x = obj(r), id = x.id as LibSectionId; if (LIB_SECTIONS.includes(id) && !seen.has(id)) seen.set(id, { id, on: flag(x.on, true), collapsed: flag(x.collapsed, false), limit: int(x.limit, 0, 100, 0) }); }
  for (const s of d.sections) if (!seen.has(s.id)) seen.set(s.id, { ...s });
  const min = int(o.min, 160, 460, d.min);
  return {
    ...flagsOf(o, d), variant: one(o.variant, LIB_VARIANTS, d.variant), row: int(o.row, 0, 120, d.row), font: int(o.font, 80, 140, d.font), cover: int(o.cover, 72, 260, d.cover), min, max: Math.max(min + 40, int(o.max, 260, 900, d.max)), autoRail: int(o.autoRail, 0, 2400, d.autoRail),
    sections: [...seen.values()],
    saved: list(o.saved, 30).map((r) => ({ name: text(obj(r).name, 40), tab: text(obj(r).tab, 20, "all"), text: text(obj(r).text, 80), smart: one(obj(r).smart, LIB_SMART, "") })).filter((x) => x.name),
    collections: list(o.collections, 60).map((r) => ({ id: text(obj(r).id, 24).replace(/[^a-z0-9-]/g, ""), name: text(obj(r).name, 60), uris: [...new Set(list(obj(r).uris, 500).filter((u): u is string => typeof u === "string" && URI.test(u)))] })).filter((x) => x.id && x.name),
  };
}

// ---------------------------------------------------------------- video

export interface VideoCfg { panel: boolean; auto: boolean; openCinematic: boolean; fit: "contain" | "cover" }
export const DEFAULT_VIDEO: VideoCfg = { panel: true, auto: false, openCinematic: false, fit: "contain" };
export const validateVideo = (raw: unknown): VideoCfg => ({ ...flagsOf(obj(raw), DEFAULT_VIDEO), fit: one(obj(raw).fit, ["contain", "cover"], DEFAULT_VIDEO.fit) });

// ---------------------------------------------------------------- theme tokens

/** Colour tokens in groups. The generated value of each is in design-system/tokens.ts; a theme stores only what the user changed. */
export const TOKEN_GROUPS = {
  surfaces: ["bg", "topbar", "sidebar", "main", "panel", "dock", "card", "cardHover", "raised", "menu", "dialog", "input", "tooltip"],
  text: ["text", "textSecondary", "textMuted", "textDisabled", "link", "icon", "iconActive"],
  accents: ["accent", "accentHover", "accentPressed", "accentText", "accentSoft", "progress", "progressTrack", "play", "playIcon", "like"],
  states: ["hover", "pressed", "selected", "selectedText", "focus", "disabled"],
  semantic: ["success", "warning", "danger", "info", "badge", "downloaded", "explicit"],
  borders: ["border", "borderStrong", "divider", "panelBorder", "shadow", "scrollbar"],
  charts: ["chart1", "chart2", "chart3", "chart4", "chart5", "chart6"],
} as const;
export type TokenGroup = keyof typeof TOKEN_GROUPS;
export const TOKENS: readonly string[] = Object.values(TOKEN_GROUPS).flat();
/** Surfaces that may carry a gradient. */
export const GRADIENT_TOKENS: readonly string[] = ["bg", "topbar", "sidebar", "main", "panel", "dock", "card", "play", "progress"];
export const COLOR_RE = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const STOP = "#[0-9a-f]{6}(?:[0-9a-f]{2})? (?:100|\\d{1,2})%";
const GRADIENT_RE = new RegExp(`^(?:linear-gradient\\(\\d{1,3}deg|radial-gradient\\((?:circle|ellipse) at (?:center|top|bottom|left|right|top left|top right|bottom left|bottom right))(?:, ${STOP}){2,8}\\)$`, "i");
/** Only the exact shape the gradient editor writes, so an imported theme cannot carry anything else into the page's CSS. */
export const isGradient = (v: unknown): v is string => typeof v === "string" && v.length < 400 && GRADIENT_RE.test(v);
export type TokenMap = Record<string, string>;
export function validateTokens(raw: unknown): TokenMap {
  const o = obj(raw), out: TokenMap = {};
  for (const k of TOKENS) { const v = o[k]; if (typeof v !== "string") continue; if (COLOR_RE.test(v)) out[k] = v.toLowerCase(); else if (GRADIENT_TOKENS.includes(k) && isGradient(v)) out[k] = v.toLowerCase(); }
  return out;
}
export interface ThemeFx { shadow: number; blur: number; glass: number; cover: number; fade: number }
export const DEFAULT_FX: ThemeFx = { shadow: 1, blur: 0, glass: 1, cover: 0, fade: 1 };
export const validateFx = (raw: unknown): ThemeFx => { const o = obj(raw), d = DEFAULT_FX; return { shadow: num(o.shadow, 0, 2, d.shadow), blur: int(o.blur, 0, 40, d.blur), glass: num(o.glass, 0.3, 1, d.glass), cover: num(o.cover, 0, 1, d.cover), fade: num(o.fade, 0, 3, d.fade) }; };
/** What a theme adds to its nine base colours. */
export interface ThemeExtra { tokens: TokenMap; fx: ThemeFx; desc: string; parent: string; prev: { base: Raw; tokens: TokenMap } | null }
export const validateThemeExtra = (raw: unknown): ThemeExtra => {
  const o = obj(raw), p = obj(o.prev);
  return { tokens: validateTokens(o.tokens), fx: validateFx(o.fx), desc: text(o.desc, 200), parent: text(o.parent, 32), prev: o.prev && typeof o.prev === "object" ? { base: Object.fromEntries(Object.entries(obj(p.base)).filter(([, v]) => typeof v === "string" && COLOR_RE.test(v)).slice(0, 12)), tokens: validateTokens(p.tokens) } : null };
};
export const RULE_WHEN = ["hours", "system", "cover", "view", "playing"] as const;
export interface ThemeRule { id: string; on: boolean; when: (typeof RULE_WHEN)[number]; from: number; to: number; light: boolean; view: string; preset: string; groups: TokenGroup[] }
export const RULE_VIEWS = ["home", "insights", "cinematic", "focus", "playlist", "album", "artist", "search"] as const;
export const validateRules = (raw: unknown): ThemeRule[] => list(raw, 20).map((r) => { const o = obj(r); return { id: text(o.id, 24), on: flag(o.on, true), when: one(o.when, RULE_WHEN, "hours"), from: int(o.from, 0, 23, 19), to: int(o.to, 0, 23, 7), light: flag(o.light, true), view: one(o.view, RULE_VIEWS, "home"), preset: text(o.preset, 32), groups: list(o.groups, 10).filter((g): g is TokenGroup => typeof g === "string" && g in TOKEN_GROUPS) }; }).filter((r) => r.id && (r.preset || r.when === "cover"));

// ---------------------------------------------------------------- interface profiles

/** Parts of the interface a profile may carry, and the settings behind each. */
export const PROFILE_PARTS = {
  theme: ["preset", "appearanceMode", "accentOverride", "dynamicAccent", "ambientArtwork"],
  shape: ["radiusPreset", "radii", "panelGap", "borders", "islands"],
  home: ["homeMode", "activeLayoutId", "dashboardDensity", "dashboardBorders", "dashboardHeader"],
  dock: ["dockEnabled", "dockLayout", "dockMode", "dockHeight", "dockArtwork", "dockBackground", "dockOpacity", "dockRadius", "dockSlots", "dockExtra", "progressStyle"],
  topbar: ["topbar"],
  library: ["libraryOwn", "libraryRail", "libraryMode", "libraryArtwork", "lib", "leftWidth", "rightWidth", "leftCollapsed", "rightCollapsed", "sidebarSwap"],
  keys: ["keys", "macros"],
  cinematic: ["cine", "cineScenes", "video"],
  performance: ["performanceMode"],
} as const;
export type ProfilePart = keyof typeof PROFILE_PARTS;
export interface UiProfile { parts: ProfilePart[]; data: Raw }
/** The values are checked by validateConfig when the profile is applied; here only the shape and the keys count. */
export function validateProfiles(raw: unknown, name: (v: unknown) => string): Record<string, UiProfile> {
  const out: Record<string, UiProfile> = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 24)) {
    const n = name(k), parts = list(obj(v).parts, 12).filter((p): p is ProfilePart => typeof p === "string" && p in PROFILE_PARTS);
    const keys = new Set<string>(parts.flatMap((p) => [...PROFILE_PARTS[p]]));
    if (n && parts.length) out[n] = { parts, data: Object.fromEntries(Object.entries(obj(obj(v).data)).filter(([key]) => keys.has(key))) };
  }
  return out;
}
