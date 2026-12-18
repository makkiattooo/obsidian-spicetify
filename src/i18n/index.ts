import { en } from "./en.ts";
import { pl } from "./pl.ts";
import { de } from "./locales/de.ts";
import { fr } from "./locales/fr.ts";
import { es } from "./locales/es.ts";
import { it } from "./locales/it.ts";
import { ptBR } from "./locales/pt-BR.ts";
import { uk } from "./locales/uk.ts";
import { cs } from "./locales/cs.ts";
import { nl } from "./locales/nl.ts";
import { tr } from "./locales/tr.ts";
import { ja } from "./locales/ja.ts";
import { ko } from "./locales/ko.ts";
import { zhCN } from "./locales/zh-CN.ts";
import { id } from "./locales/id.ts";
import type { TranslationDict } from "./types.ts";

export type { TranslationDict, TranslationKey } from "./types.ts";

export const SUPPORTED_LOCALES = [
  "en-US",
  "pl-PL",
  "de-DE",
  "fr-FR",
  "es-ES",
  "it-IT",
  "pt-BR",
  "uk-UA",
  "cs-CZ",
  "nl-NL",
  "tr-TR",
  "ja-JP",
  "ko-KR",
  "zh-CN",
  "id-ID",
] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];
export type Dict = Record<string, string>;

export const LOCALE_LABELS: Record<Locale, string> = {
  "en-US": "English",
  "pl-PL": "Polski",
  "de-DE": "Deutsch",
  "fr-FR": "Français",
  "es-ES": "Español",
  "it-IT": "Italiano",
  "pt-BR": "Português (Brasil)",
  "uk-UA": "Українська",
  "cs-CZ": "Čeština",
  "nl-NL": "Nederlands",
  "tr-TR": "Türkçe",
  "ja-JP": "日本語",
  "ko-KR": "한국어",
  "zh-CN": "简体中文",
  "id-ID": "Bahasa Indonesia",
};

/** Compile-time enforced complete dictionaries for all 15 supported locales. */
export const DICTS: Record<Locale, TranslationDict> = {
  "en-US": en,
  "pl-PL": pl as TranslationDict,
  "de-DE": de,
  "fr-FR": fr,
  "es-ES": es,
  "it-IT": it,
  "pt-BR": ptBR,
  "uk-UA": uk,
  "cs-CZ": cs,
  "nl-NL": nl,
  "tr-TR": tr,
  "ja-JP": ja,
  "ko-KR": ko,
  "zh-CN": zhCN,
  "id-ID": id,
};

let current: Locale = "en-US";
const missing = new Set<string>();

/**
 * Normalizes any BCP-47 / POSIX regional locale tag (e.g. "pt_BR", "de-AT",
 * "zh-Hans", "es-419", "in-ID") into one of Obsidian's 15 supported locales,
 * falling back to "en-US" for unsupported languages.
 */
export function normalizeLocale(raw: string | null | undefined): Locale {
  if (!raw || typeof raw !== "string") return "en-US";
  const clean = raw.trim().replace(/_/g, "-").toLowerCase();
  if (!clean) return "en-US";

  for (const loc of SUPPORTED_LOCALES) {
    if (loc.toLowerCase() === clean) return loc;
  }

  const primary = clean.split("-")[0];
  switch (primary) {
    case "pl": return "pl-PL";
    case "de": return "de-DE";
    case "fr": return "fr-FR";
    case "es": return "es-ES";
    case "it": return "it-IT";
    case "pt": return "pt-BR";
    case "uk": return "uk-UA";
    case "cs": return "cs-CZ";
    case "nl": return "nl-NL";
    case "tr": return "tr-TR";
    case "ja": return "ja-JP";
    case "ko": return "ko-KR";
    case "zh": return "zh-CN";
    case "id":
    case "in": return "id-ID";
    case "en":
    default:
      return "en-US";
  }
}

/**
 * Resolves the active locale:
 * - Explicit manual override (when not "auto") is normalized and applied.
 * - "auto" follows Spotify's active interface locale ONLY (never OS navigator.language).
 */
export function detectLocale(override: string, spotifyLocale?: string | null, _unusedNavLang?: string | null): Locale {
  if (override && override !== "auto") {
    return normalizeLocale(override);
  }
  return normalizeLocale(spotifyLocale);
}

export function setLocale(l: Locale): void {
  current = l;
}

export function locale(): Locale {
  return current;
}

/** Translate with {name} interpolation. Falls back to en-US, then the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = (DICTS[current] as Dict)[key];
  if (s === undefined) {
    missing.add(`${current}:${key}`);
    s = (en as Dict)[key] ?? key;
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  return s;
}

/** Plural-aware translate: looks up key_one / key_few / key_many / key_other via Intl.PluralRules. */
export function tp(key: string, n: number, vars?: Record<string, string | number>): string {
  const cat = new Intl.PluralRules(current).select(n);
  const dict = DICTS[current] as Dict;
  const k = dict[`${key}_${cat}`] !== undefined ? `${key}_${cat}` : `${key}_other`;
  return t(k, { n: new Intl.NumberFormat(current).format(n), ...vars });
}

export function missingKeys(): string[] {
  return [...missing];
}
