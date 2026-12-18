import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DICTS, detectLocale, normalizeLocale, setLocale, SUPPORTED_LOCALES, t } from "../../src/i18n/index.ts";
import { en } from "../../src/i18n/en.ts";
import { validateConfig } from "../../src/state/config.ts";

function placeholders(str: string): string[] {
  return [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("Complete 15-language i18n System (Strict Raw Dictionary Verification)", () => {
  it("supports all 15 required locales with exact 100% raw key parity (no missing or extra keys)", () => {
    assert.equal(SUPPORTED_LOCALES.length, 15);
    const enKeys = Object.keys(en).sort();
    const enKeySet = new Set(enKeys);
    for (const loc of SUPPORTED_LOCALES) {
      const rawDict = DICTS[loc] as Record<string, string>;
      assert.ok(rawDict, `Missing raw dictionary for ${loc}`);
      const locKeys = Object.keys(rawDict);
      const missing = enKeys.filter((k) => !(k in rawDict));
      assert.deepEqual(missing, [], `Missing keys in raw dictionary for ${loc}`);
      // Extra keys are only allowed for language-specific CLDR plural categories (*_few, *_many, *_zero, *_two)
      const invalidExtra = locKeys.filter((k) => {
        if (enKeySet.has(k)) return false;
        const m = /^(.+)_(few|many|zero|two)$/.exec(k);
        return !(m && enKeySet.has(`${m[1]}_other`));
      });
      assert.deepEqual(invalidExtra, [], `Unexpected extra keys in raw dictionary for ${loc}`);
      for (const k of enKeys) {
        assert.equal(typeof rawDict[k], "string", `Non-string value for "${k}" in ${loc}`);
        assert.ok(rawDict[k].trim().length > 0, `Empty translation for "${k}" in ${loc}`);
      }
    }
  });

  it("verifies high genuine translation coverage for every non-English locale (no English fallback substitution)", () => {
    const enKeys = Object.keys(en);
    for (const loc of SUPPORTED_LOCALES) {
      if (loc === "en-US") continue;
      const rawDict = DICTS[loc] as Record<string, string>;
      let translatedCount = 0;
      for (const k of enKeys) {
        if (rawDict[k] !== (en as Record<string, string>)[k]) translatedCount++;
      }
      const ratio = translatedCount / enKeys.length;
      // Allow universal proper nouns (Obsidian, Spotify, AMOLED, TV, Ambient, Pomodoro, etc.) ~10-15% max
      assert.ok(ratio >= 0.85, `${loc} has too many untranslated strings: ${(ratio * 100).toFixed(1)}% translated (${translatedCount}/${enKeys.length})`);
    }
  });

  it("preserves interpolation placeholder consistency across all 15 locales", () => {
    for (const loc of SUPPORTED_LOCALES) {
      const rawDict = DICTS[loc] as Record<string, string>;
      for (const [k, enVal] of Object.entries(en)) {
        const expected = placeholders(enVal);
        const actual = placeholders(rawDict[k]);
        assert.deepEqual(actual, expected, `Placeholder mismatch for "${k}" in ${loc}`);
      }
    }
  });

  it("follows Spotify's active interface language by default (not OS language) and normalizes regional variants", () => {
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
    assert.equal(detectLocale("auto", null, "pl-PL"), "en-US");
    assert.equal(detectLocale("auto", "sv-SE", "pl-PL"), "en-US");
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
    assert.ok(t("opt_lang_auto").toLowerCase().includes("spotify"));
    setLocale("ja-JP");
    assert.ok(t("home.addModule").length > 0);
    setLocale("zh-CN");
    assert.ok(t("insights.tab.rankings").length > 0);
    setLocale("en-US");
    assert.ok(t("center_monthly", { n: 5 }).includes("5"));
  });
});
