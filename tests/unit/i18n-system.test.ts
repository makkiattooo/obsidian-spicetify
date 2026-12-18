import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DICTS, detectLocale, normalizeLocale, setLocale, SUPPORTED_LOCALES, t, tp } from "../../src/i18n/index.ts";
import { en } from "../../src/i18n/en.ts";
import { validateConfig } from "../../src/state/config.ts";

function placeholders(str: string): string[] {
  return [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("Complete 15-language i18n System", () => {
  it("supports all 15 required locales with zero missing keys", () => {
    assert.equal(SUPPORTED_LOCALES.length, 15);
    const enKeys = Object.keys(en);
    for (const loc of SUPPORTED_LOCALES) {
      const dict = DICTS[loc];
      assert.ok(dict, `Missing dictionary for ${loc}`);
      for (const k of enKeys) {
        assert.equal(typeof dict[k], "string", `Missing key "${k}" in ${loc}`);
        assert.ok(dict[k].length > 0, `Empty translation for "${k}" in ${loc}`);
      }
    }
  });

  it("preserves interpolation placeholder consistency across all 15 locales", () => {
    for (const loc of SUPPORTED_LOCALES) {
      const dict = DICTS[loc];
      for (const [k, enVal] of Object.entries(en)) {
        const expected = placeholders(enVal);
        const actual = placeholders(dict[k]);
        assert.deepEqual(actual, expected, `Placeholder mismatch for "${k}" in ${loc}`);
      }
    }
  });

  it("follows Spotify's active interface language by default (not OS language) and normalizes regional variants", () => {
    // Spotify locale takes precedence; OS navLang is ignored
    assert.equal(detectLocale("auto", "de-AT", "pl-PL"), "de-DE");
    assert.equal(detectLocale("auto", "pt_BR", "en-US"), "pt-BR");
    assert.equal(detectLocale("auto", "pt-PT", "en-US"), "pt-BR");
    assert.equal(detectLocale("auto", "zh-Hans", "en-US"), "zh-CN");
    assert.equal(detectLocale("auto", "zh_SG", "en-US"), "zh-CN");
    assert.equal(detectLocale("auto", "es-419", "en-US"), "es-ES");
    assert.equal(detectLocale("auto", "fr-CA", "en-US"), "fr-FR");
    assert.equal(detectLocale("auto", "in-ID", "en-US"), "id-ID");
    assert.equal(detectLocale("auto", "uk", "en-US"), "uk-UA");
    assert.equal(detectLocale("auto", "ja", "en-US"), "ja-JP");
    assert.equal(detectLocale("auto", "ko-KR", "en-US"), "ko-KR");

    // When Spotify locale is null/unsupported, falls back to English (never OS navLang)
    assert.equal(detectLocale("auto", null, "pl-PL"), "en-US");
    assert.equal(detectLocale("auto", "sv-SE", "pl-PL"), "en-US");

    // Manual override wins over Spotify locale
    assert.equal(detectLocale("ja-JP", "de-DE", "pl-PL"), "ja-JP");
    assert.equal(normalizeLocale("cs"), "cs-CZ");
    assert.equal(normalizeLocale("nl-BE"), "nl-NL");
    assert.equal(normalizeLocale("tr"), "tr-TR");
  });

  it("migrates legacy or regional language config values safely", () => {
    assert.equal(validateConfig({ language: "auto" }).language, "auto");
    assert.equal(validateConfig({ language: "pl" }).language, "pl-PL");
    assert.equal(validateConfig({ language: "de-AT" }).language, "de-DE");
    assert.equal(validateConfig({ language: "zh-Hans" }).language, "zh-CN");
    assert.equal(validateConfig({ language: "unsupported-XX" }).language, "en-US");
  });

  it("supports runtime language switching with German long strings and CJK text", () => {
    setLocale("de-DE");
    assert.equal(t("opt_lang_auto"), "Automatisch (Spotify)");
    setLocale("ja-JP");
    assert.equal(t("home.addModule"), "モジュールを追加");
    setLocale("zh-CN");
    assert.equal(t("insights.tab.rankings"), "排行榜");
    setLocale("en-US");
    assert.ok(t("center_monthly", { n: 5 }).includes("5"));
  });
});
