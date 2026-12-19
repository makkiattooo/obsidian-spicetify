import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_CONFIG, validateConfig } from "../../src/state/config.ts";

describe("Cascadia Code signature typography guard", () => {
  it("keeps Cascadia Code + fontEverywhere enabled by default on clean installs", () => {
    assert.equal(DEFAULT_CONFIG.fontFamily, "Cascadia Code");
    assert.equal(DEFAULT_CONFIG.fontEverywhere, true);
    const clean = validateConfig({});
    assert.equal(clean.fontFamily, "Cascadia Code");
    assert.equal(clean.fontEverywhere, true);
  });

  it("restores Cascadia Code when upgrading from beta.3 rev-1 cleared config while preserving explicit fonts", () => {
    const beta3Cleared = validateConfig({ schemaVersion: 7, fontFamily: "", fontEverywhere: false, typographyRev: 1 });
    assert.equal(beta3Cleared.fontFamily, "Cascadia Code");
    assert.equal(beta3Cleared.fontEverywhere, true);
    assert.equal(beta3Cleared.typographyRev, 2);

    const customFont = validateConfig({ schemaVersion: 7, fontFamily: "Inter", fontEverywhere: true, typographyRev: 1 });
    assert.equal(customFont.fontFamily, "Inter");
    assert.equal(customFont.fontEverywhere, true);
  });

  it("defines --ob-font starting with Cascadia Code on :root and inherits --ob-font in Home CSS", () => {
    const tokens = readFileSync("styles/00-tokens.css", "utf8");
    assert.ok(/--ob-font:\s*"Cascadia Code"/.test(tokens));
    assert.ok(/--encore-body-font-stack:\s*var\(--ob-font\)/.test(tokens));
    const home = readFileSync("styles/10-home.css", "utf8");
    assert.ok(/--oh-font:\s*var\(--ob-font/.test(home));
  });
});
