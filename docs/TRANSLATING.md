# Translating Obsidian

Obsidian bundles all translations locally with zero external translation APIs or runtime network requests.

## Supported Locales (15)

| Code | Language | Source |
|---|---|---|
| `en-US` | English (base) | `src/i18n/en.ts` |
| `pl-PL` | Polski | `src/i18n/pl.ts` |
| `de-DE` | Deutsch | `src/i18n/catalog.ts` |
| `fr-FR` | Français | `src/i18n/catalog.ts` |
| `es-ES` | Español | `src/i18n/catalog.ts` |
| `it-IT` | Italiano | `src/i18n/catalog.ts` |
| `pt-BR` | Português (Brasil) | `src/i18n/catalog.ts` |
| `uk-UA` | Українська | `src/i18n/catalog.ts` |
| `cs-CZ` | Čeština | `src/i18n/catalog.ts` |
| `nl-NL` | Nederlands | `src/i18n/catalog.ts` |
| `tr-TR` | Türkçe | `src/i18n/catalog.ts` |
| `ja-JP` | 日本語 | `src/i18n/catalog.ts` |
| `ko-KR` | 한국어 | `src/i18n/catalog.ts` |
| `zh-CN` | 简体中文 | `src/i18n/catalog.ts` |
| `id-ID` | Bahasa Indonesia | `src/i18n/catalog.ts` |

## How Language Detection Works

By default, Obsidian uses **Automatic (Spotify)** (`language: "auto"`), which reads Spotify's active interface locale via `Spicetify.Locale.getLocale()`, `Spicetify.Platform.Translations.locale`, and `<html lang="...">`. It intentionally does **not** use the operating system's language. Regional variants (e.g. `de-AT`, `pt-PT`, `zh-Hans`, `es-419`) are normalized automatically; unsupported locales fall back to `en-US`.

## Contributing or Improving Translations

1. Find the key in `src/i18n/en.ts` (the canonical source of truth).
2. Edit or add the corresponding key in `src/i18n/pl.ts` or `src/i18n/catalog.ts`.
3. **Preserve all `{placeholder}` tokens** (e.g. `{n}`, `{name}`) verbatim.
4. **Never translate** track titles, artist names, album names, or user-generated content.
5. Run `npm run check` — automated tests verify key parity, interpolation placeholder consistency, and bundle hygiene.
