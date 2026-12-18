import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DICTS, detectLocale, setLocale, t, tp } from "../../src/i18n/index.ts";
import { contrastRatio, dominantAccent, hexToRgb, hslToHex, normalizeHex, onColor, rgbToHsl } from "../../src/core/color.ts";
import { formatClock, formatDuration, formatPercent } from "../../src/core/format.ts";
import { findConflicts, fuzzyScore, matches, normalizeChord } from "../../src/core/keys.ts";
import { safeImageUrl, sanitizeText } from "../../src/core/dom.ts";
import { parseLyrics } from "../../src/platform/spotify.ts";
import { activeLineIndex, activeSyllable, isInstrumental } from "../../src/playback/lyricsSync.ts";

describe("Localization parity & formatting", () => {
  it("has complete key parity between en-US and pl-PL", () => {
    const enKeys = new Set(Object.keys(DICTS["en-US"]));
    const plKeys = new Set(Object.keys(DICTS["pl-PL"]));
    const missingInPl = [...enKeys].filter((k) => !plKeys.has(k));
    // Polish legitimately adds _few and _many plural forms
    const extraInPl = [...plKeys].filter((k) => !enKeys.has(k) && !/_(few|many)$/.test(k));
    assert.deepEqual(missingInPl, []);
    assert.deepEqual(extraInPl, []);
  });

  it("interpolates and pluralizes in Polish and English", () => {
    setLocale("pl-PL");
    assert.equal(tp("tracks", 1), "1 utwór");
    assert.equal(tp("tracks", 3), "3 utwory");
    assert.equal(tp("tracks", 5), "5 utworów");
    setLocale("en-US");
    assert.equal(tp("tracks", 1), "1 track");
    assert.equal(tp("tracks", 4), "4 tracks");
    assert.equal(t("shuffle_applied", { n: 12 }), "Added 12 tracks to your queue");
    assert.equal(detectLocale("auto", "pl"), "pl-PL");
    assert.equal(detectLocale("auto", "en-GB"), "en-US");
  });

  it("computes colors, contrast, and dominant accents accurately", () => {
    assert.equal(normalizeHex("#abc", "#000000"), "#aabbcc");
    assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
    assert.ok(contrastRatio("#ffffff", "#000000") > 20);
    assert.equal(onColor("#000000"), "#fafafa");
    assert.equal(onColor("#ffffff"), "#0a0a0c");
    const hsl = rgbToHsl(96, 165, 250);
    assert.equal(hslToHex(hsl.h, hsl.s, hsl.l).length, 7);
    const vivid = dominantAccent(new Uint8ClampedArray([20, 20, 20, 255, 220, 40, 90, 255]));
    assert.ok(vivid && vivid.startsWith("#"));
  });

  it("formats clocks, durations and percentages", () => {
    assert.equal(formatClock(0), "0:00");
    assert.equal(formatClock(185_000), "3:05");
    assert.equal(formatClock(3_661_000), "1:01:01");
    assert.ok(formatDuration(90 * 60_000, "en-US").includes("1"));
    assert.equal(formatPercent(0.75, "en-US"), "75%");
    assert.equal(formatPercent(NaN, "en-US"), "—");
  });
});

describe("Keys, sanitization & lyrics sync", () => {
  it("matches shortcuts, detects Spotify conflicts, and fuzzy-scores", () => {
    assert.equal(normalizeChord("ctrl + k"), "Ctrl+K");
    assert.equal(matches({ ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, key: "k", code: "KeyK" }, "Ctrl+K"), true);
    const conflicts = findConflicts({ a: "Ctrl+F", b: "Alt+O", c: "Alt+O" });
    assert.ok(conflicts.some((c) => c.action === "a" && c.with === "spotify"));
    assert.ok(conflicts.some((c) => c.action === "c" && c.with === "b"));
    assert.ok(fuzzyScore("set", "Open Settings") > 0);
    assert.equal(fuzzyScore("zzz", "Open Settings"), -1);
  });

  it("sanitizes untrusted text and image URLs", () => {
    assert.equal(sanitizeText("Hello\u0000\u0007World"), "HelloWorld");
    assert.equal(safeImageUrl("javascript:alert(1)"), "");
    assert.equal(safeImageUrl("https://evil.example/a.png"), "");
    assert.equal(safeImageUrl("https://i.scdn.co/image/abc123"), "https://i.scdn.co/image/abc123");
    assert.equal(safeImageUrl("spotify:image:ab67616d"), "https://i.scdn.co/image/ab67616d");
  });

  it("parses and synchronizes synced, syllable, and unsynced lyrics", () => {
    const res = parseLyrics({
      lyrics: {
        syncType: "SYLLABLE_SYNCED",
        provider: "Musixmatch",
        lines: [
          { startTimeMs: "5000", endTimeMs: "9000", words: "Hello world", syllables: [{ startTimeMs: "5000", chars: "Hello " }, { startTimeMs: "7000", chars: "world" }] },
          { startTimeMs: "18000", endTimeMs: "21000", words: "Second line" },
        ],
      },
    });
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(activeLineIndex(res.lines, 2000), -1);
      assert.equal(activeLineIndex(res.lines, 6000), 0);
      assert.equal(activeLineIndex(res.lines, 18500), 1);
      assert.equal(activeSyllable(res.lines[0], 7500), 1);
      assert.equal(isInstrumental(res.lines, 0, 12000), true);
    }
    const unsynced = parseLyrics({ lyrics: { syncType: "UNSYNCED", lines: [{ startTimeMs: "0", words: "Line" }] } });
    assert.equal(unsynced.status, "unsynced");
  });
});
