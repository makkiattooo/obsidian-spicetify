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
