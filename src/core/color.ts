export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeHex(val: unknown, fallback: string): string {
  if (typeof val !== "string") return fallback;
  const s = val.trim();
  const h = s.startsWith("#") ? s : `#${s}`;
  if (/^#[0-9a-fA-F]{3}$/.test(h)) return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toLowerCase();
  return HEX_RE.test(h) ? h.toLowerCase() : fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const int = parseInt(normalizeHex(hex, "#000000").slice(1), 16);
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function onColor(bg: string): string {
  return contrastRatio(bg, "#0a0a0c") >= contrastRatio(bg, "#fafafa") ? "#0a0a0c" : "#fafafa";
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

export function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100, ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** Pick a vivid, legible accent from RGBA pixel data (pure; testable). */
export function dominantAccent(data: ArrayLike<number>): string | null {
  let best: { r: number; g: number; b: number } | null = null;
  let bestScore = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const { s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const score = s * (1 - Math.abs(l - 55) / 60);
    if (score > bestScore) {
      bestScore = score;
      best = { r: data[i], g: data[i + 1], b: data[i + 2] };
    }
  }
  if (!best) return null;
  const hsl = rgbToHsl(best.r, best.g, best.b);
  if (hsl.s < 12) return hslToHex(hsl.h, 0, 72);
  return hslToHex(hsl.h, Math.max(45, Math.min(80, hsl.s)), Math.max(58, Math.min(72, hsl.l)));
}

// ---- perceptual colour (OKLCH), alpha and text formats

export interface Lch { l: number; c: number; h: number }
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const gam = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function hexToOklch(hex: string): Lch {
  const { r, g, b } = hexToRgb(hex.slice(0, 7)), R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, c = Math.hypot(a, bb);
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c, h: c < 0.0005 ? 0 : (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360 };
}
const raw = (o: Lch): number[] => {
  const a = o.c * Math.cos(o.h * Math.PI / 180), b = o.c * Math.sin(o.h * Math.PI / 180);
  const l = (o.l + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (o.l - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (o.l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
/** The nearest colour a screen can show: chroma gives way, lightness and hue stay. */
export function oklchToHex(o: Lch): string {
  const l = Math.max(0, Math.min(1, o.l)), fits = (c: number) => raw({ l, c, h: o.h }).every((v) => v >= -0.0005 && v <= 1.0005);
  let c = Math.max(0, o.c);
  if (!fits(c)) { let lo = 0, hi = c; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; } c = lo; }
  const [r, g, b] = raw({ l, c, h: o.h }).map((v) => gam(Math.max(0, Math.min(1, v))));
  return rgbToHex(r, g, b);
}
export const shiftLch = (hex: string, d: Partial<Lch>): string => { const o = hexToOklch(hex); return oklchToHex({ l: o.l + (d.l ?? 0), c: Math.max(0, o.c + (d.c ?? 0)), h: (o.h + (d.h ?? 0) + 360) % 360 }); };
export const alphaOf = (c: string): number => (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1);
export const withAlpha = (hex: string, a: number): string => hex.slice(0, 7) + (a >= 0.998 ? "" : Math.round(Math.max(0, a) * 255).toString(16).padStart(2, "0"));
/** What is seen when a colour with alpha lies on a solid one. */
export const over = (c: string, under: string): string => (c.length === 9 ? mix(under.slice(0, 7), c.slice(0, 7), alphaOf(c)) : c.slice(0, 7));

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const { r, g, b } = hexToRgb(hex.slice(0, 7)), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  return { h: rgbToHsl(r, g, b).h, s: max ? d / max : 0, v: max / 255 };
}
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return rgbToHex(f(5), f(3), f(1));
}
export const COLOR_FORMATS = ["hex", "rgb", "hsl", "oklch"] as const;
export type ColorFormat = (typeof COLOR_FORMATS)[number];
export function formatColor(c: string, f: ColorFormat): string {
  const a = alphaOf(c), end = a < 1 ? ` / ${Math.round(a * 100)}%` : "", { r, g, b } = hexToRgb(c.slice(0, 7));
  if (f === "rgb") return `rgb(${r} ${g} ${b}${end})`;
  if (f === "hsl") { const x = rgbToHsl(r, g, b); return `hsl(${Math.round(x.h)} ${Math.round(x.s)}% ${Math.round(x.l)}%${end})`; }
  if (f === "oklch") { const x = hexToOklch(c); return `oklch(${(x.l * 100).toFixed(1)}% ${x.c.toFixed(3)} ${x.h.toFixed(1)}${end})`; }
  return c;
}
/** Reads what people paste: #abc, #aabbcc(dd), rgb(), hsl(), oklch(), with commas or spaces. */
export function parseColor(text: string): string | null {
  const s = text.trim().toLowerCase();
  const x = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (x) { const v = x[1].length === 3 ? [...x[1]].map((c) => c + c).join("") : x[1]; return withAlpha(`#${v.slice(0, 6)}`, v.length === 8 ? parseInt(v.slice(6), 16) / 255 : 1); }
  const m = /^(rgb|hsl|oklch)a?\(([^)]{3,60})\)$/.exec(s);
  if (!m) return null;
  const part = m[2].split(/[\s,/]+/).filter(Boolean), n = part.map((p) => parseFloat(p));
  if (n.length < 3 || n.length > 4 || n.some((v) => !Number.isFinite(v))) return null;
  const a = part[3] ? (part[3].endsWith("%") ? n[3] / 100 : n[3]) : 1;
  const hex = m[1] === "rgb" ? rgbToHex(n[0], n[1], n[2]) : m[1] === "hsl" ? hslToHex(((n[0] % 360) + 360) % 360, Math.max(0, Math.min(100, n[1])), Math.max(0, Math.min(100, n[2]))) : oklchToHex({ l: part[0].endsWith("%") ? n[0] / 100 : n[0], c: part[1].endsWith("%") ? n[1] / 250 : n[1], h: ((n[2] % 360) + 360) % 360 });
  return withAlpha(hex, Math.min(1, Math.max(0, a)));
}
/** The most frequent clearly different colours of an image, strongest first. */
export function paletteOf(data: ArrayLike<number>, count = 6): string[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4), e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += data[i]; e.g += data[i + 1]; e.b += data[i + 2];
    bins.set(k, e);
  }
  const all = [...bins.values()].map((e) => { const hex = rgbToHex(e.r / e.n, e.g / e.n, e.b / e.n), o = hexToOklch(hex); return { hex, o, w: e.n * (0.35 + o.c * 6) }; }).sort((a, b) => b.w - a.w);
  const out: typeof all = [];
  for (const x of all) { if (out.every((y) => Math.hypot((x.o.l - y.o.l) * 1.5, (x.o.c * Math.cos(x.o.h / 57.3) - y.o.c * Math.cos(y.o.h / 57.3)) * 3, (x.o.c * Math.sin(x.o.h / 57.3) - y.o.c * Math.sin(y.o.h / 57.3)) * 3) > 0.2)) out.push(x); if (out.length >= count) break; }
  return out.map((x) => x.hex);
}
