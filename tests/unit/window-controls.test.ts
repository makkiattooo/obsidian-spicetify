import { it as test } from "node:test";
import assert from "node:assert/strict";
import { LAYER_KEEPS, coloursOf, nativeCanMatch, zoomFactor } from "../../src/navigation/windowControls.ts";
import { validateTopbar } from "../../src/state/studio.ts";

test("dodging the bar cancels what Spotify's layer takes away, for every colour it is used with", () => {
  for (let c = 0; c <= LAYER_KEEPS; c++) {
    const dodged = Math.min(255, Math.round(c / (1 - 135 / 255)));
    assert.equal(Math.round(dodged * LAYER_KEEPS / 255), c);
  }
});

test("Spotify's buttons stay only while their area can match the bar", () => {
  assert.equal(nativeCanMatch("rgb(26, 27, 38)", ["none"]), true);
  assert.equal(nativeCanMatch("rgb(120, 120, 120)", ["none"]), true);
  assert.equal(nativeCanMatch("rgb(121, 0, 0)", ["none"]), false);
  assert.equal(nativeCanMatch("rgb(244, 246, 249)", ["none"]), false);
  assert.equal(nativeCanMatch("rgb(0, 0, 0)", ["linear-gradient(90deg, rgb(20, 33, 61), rgb(224, 170, 255))"]), false);
  assert.equal(nativeCanMatch("rgb(0, 0, 0)", ["linear-gradient(90deg, rgb(20, 33, 61), rgb(90, 30, 77))"]), true);
  assert.equal(nativeCanMatch("rgba(0, 0, 0, 0.5)", []), false, "a bar that lets the page through has no colour of its own");
  assert.equal(nativeCanMatch("oklch(0.3 0.1 20)", []), false, "a colour that is not understood is never guessed");
});

test("colours are read from computed values", () => {
  assert.deepEqual(coloursOf("color(srgb 0.2 0.4 1)"), [[51, 102, 255, 1]]);
  assert.deepEqual(coloursOf("none"), []);
});

test("zoom and settings", () => {
  assert.equal(zoomFactor(0), 1);
  assert.ok(Math.abs(zoomFactor(-100) - 1 / 1.2) < 1e-9);
  assert.equal(zoomFactor(Number.NaN), 1);
  assert.equal(validateTopbar({}).controls, "auto");
  assert.equal(validateTopbar({ controls: "own" }).controls, "own");
  assert.equal(validateTopbar({ controls: "x" }).controls, "auto");
});
