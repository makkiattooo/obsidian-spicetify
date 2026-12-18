import { en } from "./en.ts";
import { pl } from "./pl.ts";

export type Locale = "en-US" | "pl-PL";
export type Dict = Record<string, string>;
export const DICTS: Record<Locale, Dict> = { "en-US": en, "pl-PL": pl };

let current: Locale = "en-US";
const missing = new Set<string>();

export function detectLocale(override: string, spotifyLocale?: string | null, navLang?: string | null): Locale {
  if (override === "pl-PL" || override === "en-US") return override;
  const cand = (spotifyLocale || navLang || "en").toLowerCase();
  return cand.startsWith("pl") ? "pl-PL" : "en-US";
}

export function setLocale(l: Locale): void {
  current = l;
}

export function locale(): Locale {
  return current;
}

/** Translate with {name} interpolation. Falls back to en-US, then the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key];
  if (s === undefined) {
    missing.add(`${current}:${key}`);
    s = en[key] ?? key;
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  return s;
}

/** Plural-aware translate: looks up key_one / key_few / key_many / key_other via Intl.PluralRules. */
export function tp(key: string, n: number, vars?: Record<string, string | number>): string {
  const cat = new Intl.PluralRules(current).select(n);
  const k = DICTS[current][`${key}_${cat}`] !== undefined ? `${key}_${cat}` : `${key}_other`;
  return t(k, { n: new Intl.NumberFormat(current).format(n), ...vars });
}

export function missingKeys(): string[] {
  return [...missing];
}
