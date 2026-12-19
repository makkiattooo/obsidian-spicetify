import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeLayoutGeometry, LAYOUT_BOUNDS } from "../../src/layout/geometry.ts";
import { decodeEntities } from "../../src/platform/spotify.ts";
import { DEFAULT_CONFIG, validateConfig, resetCategory } from "../../src/state/config.ts";

describe("5.3.0 layout: native icon rail", () => {
  it("shrinks the library track to the icon rail and gives the space to the main view (conservation holds)", () => {
    for (const vw of [900, 1280, 1920, 2560]) {
      const g = computeLayoutGeometry({ viewportWidth: vw, swap: false, leftState: "expanded", rightState: "expanded", leftWidth: 400, rightWidth: 340, leftIconOnly: true });
      assert.equal(g.leftWidth, LAYOUT_BOUNDS.ICON_ONLY);
      assert.equal(g.leftWidth + g.leftGap + g.mainWidth + g.rightGap + g.rightWidth, vw - LAYOUT_BOUNDS.OUTER_PAD * 2, `vw=${vw}`);
      assert.ok(g.mainWidth >= LAYOUT_BOUNDS.MIN_MAIN || vw < 900);
    }
  });
  it("icon rail never applies to a collapsed library", () => {
    const g = computeLayoutGeometry({ viewportWidth: 1600, swap: false, leftState: "collapsed", rightState: "expanded", leftWidth: 300, rightWidth: 340, leftIconOnly: true });
    assert.equal(g.leftWidth, 0);
    assert.equal(g.leftGap, 0);
  });
});

describe("5.3.0 configuration: new fields are backward compatible", () => {
  it("fills defaults for configs saved by 5.1/5.2", () => {
    const cfg = validateConfig({ schemaVersion: 7, preset: "Graphite" });
    assert.equal(cfg.focusTimer, DEFAULT_CONFIG.focusTimer);
    assert.equal(cfg.sidebarFullHeight, "none");
    assert.equal(cfg.cinematicIslandStyle, DEFAULT_CONFIG.cinematicIslandStyle);
    assert.equal(cfg.fontEverywhere, true);
    assert.equal(cfg.centerShowNext, true);
  });
  it("Cascadia Code is the default typeface everywhere; rev-1 cleared defaults restore cleanly while explicit choices are kept", () => {
    assert.equal(validateConfig({ schemaVersion: 7 }).fontFamily, "Cascadia Code");
    assert.equal(DEFAULT_CONFIG.fontFamily, "Cascadia Code");
    assert.equal(DEFAULT_CONFIG.fontEverywhere, true);
    const restored = validateConfig({ schemaVersion: 7, fontFamily: "", fontEverywhere: false, typographyRev: 1 });
    assert.equal(restored.fontFamily, "Cascadia Code");
    assert.equal(restored.fontEverywhere, true);
    assert.equal(restored.typographyRev, 2);
    const explicitClear = validateConfig({ ...restored, fontFamily: "", fontEverywhere: false });
    assert.equal(explicitClear.fontFamily, "", "after rev 2 an explicit system-sans choice is respected");
    assert.equal(validateConfig({ schemaVersion: 7, fontFamily: "JetBrains Mono", typographyRev: 1 }).fontFamily, "JetBrains Mono");
  });
  it("clamps / rejects invalid values", () => {
    const cfg = validateConfig({ schemaVersion: 7, focusLength: 9999, focusBreak: -3, cinematicClockSize: 1, cinematicArtSize: 99999, customFont: 'Bad";}<script>', focusTimer: "nope", sidebarFullHeight: "diagonal" });
    assert.equal(cfg.focusLength, 180);
    assert.equal(cfg.focusBreak, 1);
    assert.equal(cfg.cinematicClockSize, 56);
    assert.equal(cfg.cinematicArtSize, 560);
    assert.ok(!/[";<>}]/.test(cfg.customFont), cfg.customFont);
    assert.equal(cfg.focusTimer, DEFAULT_CONFIG.focusTimer);
    assert.equal(cfg.sidebarFullHeight, "none");
  });
  it("resetting the layout category also resets full-height columns", () => {
    const changed = validateConfig({ schemaVersion: 7, sidebarFullHeight: "both", leftWidth: 400 });
    const reset = resetCategory(changed, "layout");
    assert.equal(reset.sidebarFullHeight, "none");
    assert.equal(reset.leftWidth, DEFAULT_CONFIG.leftWidth);
  });
});

describe("artist biography text", () => {
  it("decodes HTML entities as plain text", () => {
    assert.equal(decodeEntities("R&amp;B, Pop &amp; hip-hop &#39;x&#39; &quot;y&quot; &lt;b&gt; &#x41;"), "R&B, Pop & hip-hop 'x' \"y\" <b> A");
    assert.equal(decodeEntities("&unknown; &#99999999;"), "&unknown; &#99999999;");
  });
});
