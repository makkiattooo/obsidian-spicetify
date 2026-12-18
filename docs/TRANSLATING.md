# Translating Obsidian

Obsidian bundles all translations locally with zero external translation APIs or runtime network requests. Every supported language has its own dedicated TypeScript file enforcing 100% key parity at compile time via `TranslationDict`.

## Supported Locales (15)

| Code | Language | File |
|---|---|---|
| `en-US` | English (canonical base) | `src/i18n/en.ts` |
| `pl-PL` | Polski | `src/i18n/pl.ts` |
| `de-DE` | Deutsch | `src/i18n/locales/de.ts` |
| `fr-FR` | Français | `src/i18n/locales/fr.ts` |
| `es-ES` | Español | `src/i18n/locales/es.ts` |
| `it-IT` | Italiano | `src/i18n/locales/it.ts` |
| `pt-BR` | Português (Brasil) | `src/i18n/locales/pt-BR.ts` |
| `uk-UA` | Українська | `src/i18n/locales/uk.ts` |
| `cs-CZ` | Čeština | `src/i18n/locales/cs.ts` |
| `nl-NL` | Nederlands | `src/i18n/locales/nl.ts` |
| `tr-TR` | Türkçe | `src/i18n/locales/tr.ts` |
| `ja-JP` | 日本語 | `src/i18n/locales/ja.ts` |
| `ko-KR` | 한국어 | `src/i18n/locales/ko.ts` |
| `zh-CN` | 简体中文 | `src/i18n/locales/zh-CN.ts` |
| `id-ID` | Bahasa Indonesia | `src/i18n/locales/id.ts` |

## How Language Detection Works

By default, Obsidian uses **Automatic (Spotify)** (`language: "auto"`), which reads Spotify's active interface locale via `Spicetify.Locale.getLocale()`, `Spicetify.Platform.Translations.locale`, and `<html lang="...">`. It intentionally does **not** use the operating system's language. Regional variants (e.g. `de-AT`, `pt-PT`, `zh-Hans`, `es-419`) are normalized automatically; unsupported locales fall back to `en-US`.

## Contributing or Improving Translations

1. Open `src/i18n/en.ts` (the canonical key list) and the corresponding locale file in `src/i18n/locales/<lang>.ts` (or `src/i18n/pl.ts`).
2. Every locale file is typed as `TranslationDict` (`Record<keyof typeof en, string>`), so missing or mistyped keys fail `npm run typecheck`.
3. **Never spread `...en`** or leave untranslated English copy in non-English files.
4. **Preserve all `{placeholder}` tokens** (e.g. `{n}`, `{name}`) verbatim.
5. **Never translate** track titles, artist names, album names, or user-generated content.
6. Run `npm run check` — strict tests verify raw dictionary completeness (100% key parity, zero missing/extra keys, placeholder consistency, and non-English translation coverage).

## Module descriptions and sidebar strings (6.1.0-beta.2)

Every module has its own description key `moddesc.<module-type>` (50 keys) and the sidebars use `sb.*`, `np.*`, `set.sb.*`, `set.np.*`. Add translations to `src/i18n/locales/<locale>.ts` (or `en.ts` / `pl.ts`). The parity test fails when a key or `{placeholder}` is missing, and a dedicated test checks that all 50 module descriptions exist in every locale and are not copies of English. Generator data used for the initial drafts lives in `scripts/i18n/`.
