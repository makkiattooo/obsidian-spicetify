/**
 * Colours by meaning. A theme is nine base colours; every token below follows from them (directly, or by a rule) until the user sets it.
 * Pure: the theme engine writes the result to CSS, Theme Studio shows where each value comes from.
 */
import { contrastRatio, hexToOklch, luminance, mix, oklchToHex, onColor, over, shiftLch, withAlpha } from "../core/color.ts";
import type { Preset } from "../state/config.ts";
import { GRADIENT_TOKENS, TOKENS, TOKEN_GROUPS, isGradient, type ThemeFx, type TokenGroup, type TokenMap } from "../state/studio.ts";

type Get = (k: string) => string;
/** Base colour of the preset, another token as it is, or a rule. */
type Source = { base: keyof Preset } | { from: string } | { rule: (g: Get) => string };
const solid = (v: string): string => (isGradient(v) ? /#[0-9a-f]{6}/i.exec(v)![0] : v);
const readable = (c: string, on: string, min: number): string => { let x = c; for (let i = 0; i < 14 && contrastRatio(x, on) < min; i++) x = mix(x, luminance(on) > 0.4 ? "#000000" : "#ffffff", 0.12); return x; };
const tone = (hue: number, g: Get): string => { const light = luminance(g("main")) > 0.4; return readable(oklchToHex({ l: light ? 0.55 : 0.76, c: 0.16, h: hue }), g("main"), 3.2); };
const chart = (step: number) => ({ rule: (g: Get) => { const o = hexToOklch(g("accent")); return readable(oklchToHex({ l: Math.min(0.8, Math.max(0.55, o.l)), c: Math.max(0.09, o.c), h: (o.h + step) % 360 }), g("main"), 3); } });

export const SOURCES: Record<string, Source> = {
  bg: { base: "bg" }, topbar: { from: "bg" }, raised: { base: "surface1" }, sidebar: { from: "raised" }, main: { from: "raised" }, panel: { from: "raised" }, dock: { from: "raised" },
  card: { base: "surface2" }, cardHover: { base: "surface3" }, menu: { from: "card" }, dialog: { from: "raised" }, input: { from: "card" }, tooltip: { from: "cardHover" },
  text: { base: "text" }, textSecondary: { base: "subtext" }, textMuted: { base: "muted" }, textDisabled: { rule: (g) => mix(g("textMuted"), g("raised"), 0.35) }, link: { from: "text" }, icon: { from: "textSecondary" }, iconActive: { from: "accent" },
  accent: { base: "accent" }, accentHover: { rule: (g) => mix(g("accent"), "#ffffff", 0.16) }, accentPressed: { rule: (g) => mix(g("accent"), "#000000", 0.14) }, accentText: { rule: (g) => onColor(g("accent")) }, accentSoft: { rule: (g) => withAlpha(g("accent"), 0.14) },
  progress: { from: "accent" }, progressTrack: { from: "cardHover" }, play: { from: "accent" }, playIcon: { rule: (g) => onColor(g("play")) }, like: { from: "accent" },
  hover: { from: "cardHover" }, pressed: { rule: (g) => mix(g("hover"), g("text"), 0.08) }, selected: { from: "accentSoft" }, selectedText: { from: "accent" }, focus: { from: "accent" }, disabled: { from: "card" },
  success: { rule: (g) => tone(150, g) }, warning: { rule: (g) => tone(75, g) }, danger: { rule: (g) => tone(25, g) }, info: { rule: (g) => tone(240, g) }, badge: { from: "accent" }, downloaded: { from: "accent" }, explicit: { from: "textMuted" },
  border: { base: "border" }, borderStrong: { rule: (g) => mix(g("border"), g("text"), 0.14) }, divider: { from: "borderStrong" }, panelBorder: { from: "border" }, shadow: { rule: () => "#000000" }, scrollbar: { from: "cardHover" },
  chart1: { from: "accent" }, chart2: chart(60), chart3: chart(140), chart4: chart(200), chart5: chart(270), chart6: chart(320),
};
const VAR: Record<string, string> = {
  bg: "--ob-bg", raised: "--ob-surface-1", card: "--ob-surface-2", cardHover: "--ob-surface-3", text: "--ob-text", textSecondary: "--ob-subtext", textMuted: "--ob-muted", accent: "--ob-accent", accentHover: "--ob-accent-hover", accentText: "--ob-accent-fg", accentSoft: "--ob-accent-soft",
  border: "--ob-border-subtle", borderStrong: "--ob-border-strong",
};
export const cssVar = (k: string): string => VAR[k] ?? `--ob-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/(\d)/, "-$1")}`;

export function computeTokens(base: Preset, own: TokenMap = {}): TokenMap {
  const out: TokenMap = {};
  const get = (k: string): string => solid(raw(k));
  const raw = (k: string): string => {
    if (out[k]) return out[k];
    const s = SOURCES[k], v = own[k] ?? ("base" in s ? base[s.base] : "from" in s ? raw(s.from) : s.rule(get));
    // a gradient passes on only to a surface that can show one
    return (out[k] = isGradient(v) && !GRADIENT_TOKENS.includes(k) ? solid(v) : v);
  };
  for (const k of TOKENS) raw(k);
  return out;
}
export type TokenState = "own" | "base" | "inherited" | "generated";
export const tokenState = (k: string, own: TokenMap): TokenState => (own[k] ? "own" : "base" in SOURCES[k] ? "base" : "from" in SOURCES[k] ? "inherited" : "generated");
export const parentOf = (k: string): string => { const s = SOURCES[k]; return "from" in s ? s.from : ""; };
export const groupOf = (k: string): TokenGroup => (Object.keys(TOKEN_GROUPS) as TokenGroup[]).find((g) => (TOKEN_GROUPS[g] as readonly string[]).includes(k))!;

export function tokenVars(tokens: TokenMap): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of TOKENS) { const v = tokens[k]; out[cssVar(k)] = solid(v); if (GRADIENT_TOKENS.includes(k)) out[`${cssVar(k)}-img`] = isGradient(v) ? v : "none"; }
  return out;
}
export function fxVars(fx: ThemeFx, tokens: TokenMap, calm: boolean): Record<string, string> {
  const sh = (o: number) => `color-mix(in srgb, ${solid(tokens.shadow)} ${Math.round(Math.min(1, o * fx.shadow) * 100)}%, transparent)`;
  const glass = calm ? 1 : fx.glass;
  return {
    "--ob-shadow-sm": `0 2px 8px ${sh(0.28)}`, "--ob-shadow-md": `0 10px 28px ${sh(0.44)}`, "--ob-shadow-lg": `0 20px 56px ${sh(0.62)}`,
    "--ob-glass": `${Math.round(glass * 100)}%`, "--ob-glass-blur": calm || glass >= 1 || !fx.blur ? "none" : `blur(${fx.blur}px)`, "--ob-cover": String(calm ? 0 : fx.cover),
  };
}

// ---- palettes

export const SCHEMES = ["mono", "analogous", "complementary", "split", "triadic", "neutral", "pastel", "amoled", "contrast"] as const;
export type Scheme = (typeof SCHEMES)[number];
/** Nine base colours and a second accent from one colour. Lightness steps are perceptual, so every hue gives the same depth. */
export function makePalette(seed: string, scheme: Scheme, light: boolean): { base: Preset; tokens: TokenMap } {
  const s = hexToOklch(seed), hueOf = { mono: 0, analogous: 30, complementary: 180, split: 150, triadic: 120, neutral: 0, pastel: 0, amoled: 0, contrast: 0 }[scheme];
  const tint = scheme === "neutral" || scheme === "contrast" ? 0 : scheme === "amoled" ? 0.004 : Math.min(scheme === "pastel" ? 0.03 : 0.022, s.c * 0.18), hue = scheme === "analogous" ? s.h - 25 : s.h;
  const L = light ? [0.955, 0.985, 0.94, 0.9] : scheme === "amoled" ? [0, 0, 0.16, 0.215] : scheme === "contrast" ? [0, 0.12, 0.19, 0.26] : scheme === "pastel" ? [0.22, 0.25, 0.29, 0.34] : [0.145, 0.175, 0.21, 0.25];
  const at = (l: number, c = tint) => oklchToHex({ l, c, h: (hue + 360) % 360 });
  const [bg, surface1, surface2, surface3] = L.map((l) => (l === 0 ? "#000000" : at(l)));
  const strong = scheme === "contrast";
  let accent = oklchToHex({ l: light ? 0.55 : scheme === "pastel" ? 0.83 : Math.min(0.86, Math.max(0.7, s.l)), c: scheme === "pastel" ? 0.08 : scheme === "neutral" ? Math.min(s.c, 0.03) : Math.max(0.08, s.c), h: s.h });
  accent = readable(accent, surface3, strong ? 7 : 4.5);
  const text = strong ? (light ? "#000000" : "#ffffff") : at(light ? 0.2 : 0.96, tint / 2);
  const base: Preset = { bg, surface1, surface2, surface3, text, subtext: readable(at(light ? 0.42 : 0.74), surface3, strong ? 7 : 4.6), muted: readable(at(light ? 0.52 : 0.62), surface3, strong ? 4.5 : 3.2), accent, border: at(light ? 0.87 : L[3] + (strong ? 0.2 : 0.02)) };
  if (!hueOf) return { base, tokens: {} };
  const second = (d: number) => readable(oklchToHex({ l: light ? 0.55 : 0.76, c: Math.max(0.09, s.c), h: (s.h + d + 360) % 360 }), surface1, 4.5);
  return { base, tokens: scheme === "split" ? { like: second(150), progress: second(210) } : scheme === "triadic" ? { like: second(120), progress: second(240) } : { like: second(hueOf) } };
}

// ---- checks

export interface Finding { token: string; on: string; ratio: number; need: number; fix: string }
const PAIRS: [string, string[], number][] = [
  ["text", ["bg", "sidebar", "main", "panel", "dock", "card", "cardHover", "menu", "dialog", "input", "tooltip"], 4.5], ["textSecondary", ["sidebar", "main", "panel", "dock", "card", "menu", "dialog"], 4.5], ["textMuted", ["main", "card", "cardHover"], 3],
  ["icon", ["topbar", "sidebar", "main", "panel", "dock", "menu"], 3], ["iconActive", ["topbar", "main", "dock"], 3], ["accentText", ["accent", "accentHover"], 4.5], ["playIcon", ["play"], 3], ["accent", ["main", "card", "dock"], 3], ["like", ["main", "dock"], 3], ["progress", ["progressTrack"], 1.6],
  ["selectedText", ["selected"], 3], ["link", ["main"], 4.5], ["focus", ["bg", "main", "card", "dock", "menu"], 3], ["danger", ["main", "menu"], 3], ["warning", ["main"], 3], ["success", ["main"], 3], ["info", ["main"], 3], ["downloaded", ["main"], 3], ["explicit", ["main"], 3], ["chart1", ["main", "card"], 3],
];
export function diagnose(tokens: TokenMap): Finding[] {
  const out: Finding[] = [];
  for (const [token, grounds, need] of PAIRS) {
    let worst: Finding | null = null;
    for (const on of grounds) {
      const ground = over(solid(tokens[on]), solid(tokens.main)), fg = over(solid(tokens[token]), ground), ratio = contrastRatio(fg, ground);
      if (ratio < need && (!worst || ratio < worst.ratio)) worst = { token, on, ratio, need, fix: fixFor(fg, grounds.map((x) => over(solid(tokens[x]), solid(tokens.main))), need) };
    }
    if (worst) out.push(worst);
  }
  return out.sort((a, b) => a.ratio / a.need - b.ratio / b.need);
}
/** The closest lightness of the same hue that is readable on every one of the grounds. */
function fixFor(c: string, grounds: string[], need: number): string {
  for (let d = 0.02; d <= 1; d += 0.02) for (const s of [d, -d]) { const x = shiftLch(c, { l: s }); if (grounds.every((g) => contrastRatio(x, g) >= need)) return x; }
  return ["#ffffff", "#000000"].sort((a, b) => Math.min(...grounds.map((g) => contrastRatio(b, g))) - Math.min(...grounds.map((g) => contrastRatio(a, g))))[0];
}
/** Colour matrices (Machado et al. 2009, full severity) for the preview filter. */
export const BLINDNESS: Record<string, number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
