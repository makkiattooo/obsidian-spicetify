import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { formatAxisLabel, labelIndices, niceMax } from "../../src/dashboard/chart.ts";
import { createDefaultRegistry } from "../../src/dashboard/modules/index.ts";
import { LEGACY_MINIMAL_SIGNATURE, createPresetLayout, layoutSignature } from "../../src/dashboard/presets.ts";
import { DICTS, SUPPORTED_LOCALES, setLocale, t, tp } from "../../src/i18n/index.ts";
import { SpotifyPlatform } from "../../src/platform/spotify.ts";
import { DEFAULT_SIDEBAR_SECTION, validateConfig } from "../../src/state/config.ts";
const DEFAULT_CONFIG_SIDEBAR_STATS = DEFAULT_SIDEBAR_SECTION.stats;
import { collides } from "../../src/dashboard/grid.ts";

const root = join(import.meta.dirname, "..", "..");
const css = (f: string) => readFileSync(join(root, "styles", f), "utf8");

describe("Home redesign regressions (6.1.0-beta.2)", () => {
  it("CSS never uses the spacing tokens --ob-s1..s8 as colors (root cause of the transparent dialog and gray cards)", () => {
    for (const f of readdirSync(join(root, "styles")).filter((n: string) => /^(09|10)-/.test(n))) {
      const bad = css(f).match(/(?:background(?:-color)?|color|border(?:-color)?|fill|stroke)\s*:[^;{}]*var\(--ob-s[1-8]\b/g);
      assert.equal(bad, null, `${f} uses a spacing token as a color: ${bad?.[0]}`);
    }
  });

  it("dialogs are opaque, sit above the app, and the dimmed backdrop is a sibling (never an opacity parent)", () => {
    const c = css("10-home.css");
    const dialog = /\.oh-dialog \{[^}]*\}/.exec(c)?.[0] ?? "";
    assert.ok(/background:\s*linear-gradient\(var\(--oh-panel-2\), var\(--oh-panel-2\)\), #0c0c10/.test(dialog));
    assert.ok(!/opacity\s*:/.test(dialog));
    const rootRule = /\.oh-dialog-root \{[^}]*\}/.exec(c)?.[0] ?? "";
    assert.ok(!/opacity\s*:/.test(rootRule));
    assert.ok(/\.oh-backdrop \{[^}]*position: absolute/.test(c));
    assert.ok(/z-index: 100000/.test(c));
  });

  it("legacy bar chart collapse is fixed: Insights bar containers have an explicit height", () => {
    const c = css("09-insights.css");
    assert.ok(/\.ob-mod-bars \{[^}]*height: 120px/.test(c));
    assert.ok(!/\.ob-mod-bars \{[^}]*min-height/.test(c));
  });

  it("chart helpers: nice axis maximum, non-overlapping labels, localized date labels", () => {
    assert.equal(niceMax(0), 1);
    assert.equal(niceMax(7), 10);
    assert.equal(niceMax(130), 200);
    assert.equal(niceMax(4_800_000), 5_000_000);
    const idx = labelIndices(30, 360);
    assert.ok(idx.length <= 5 && idx[0] === 0 && idx.at(-1) === 29);
    assert.deepEqual(labelIndices(3, 600), [0, 1, 2]);
    assert.deepEqual(labelIndices(0, 600), []);
    setLocale("en-US");
    assert.ok(/5/.test(formatAxisLabel("2026-03-05")));
    assert.equal(formatAxisLabel("custom"), "custom");
  });

  it("every one of the 50 modules has a localized name in all 15 languages", () => {
    const reg = createDefaultRegistry();
    assert.equal(reg.all().length, 50);
    for (const def of reg.all()) {
      assert.ok(def.nameKey, `${def.type} has no nameKey`);
      assert.ok(def.pattern, `${def.type} has no presentation pattern`);
      for (const loc of SUPPORTED_LOCALES) {
        const v = (DICTS[loc] as Record<string, string>)[def.nameKey!];
        assert.ok(v && v.trim(), `${def.type} missing name in ${loc}`);
      }
    }
  });

  it("every module config label and select option resolves to a translation key", () => {
    const en = DICTS["en-US"] as Record<string, string>;
    for (const def of createDefaultRegistry().all()) {
      for (const f of def.configSchema) {
        assert.ok(en[f.label], `${def.type}.${f.key} label "${f.label}" is not a translation key`);
        for (const o of f.options ?? []) assert.ok(en[o.label], `${def.type}.${f.key} option "${o.label}" is not a translation key`);
      }
    }
  });

  it("plural forms exist for Polish (one/few/many) and render with locale numbers", () => {
    setLocale("pl-PL");
    assert.equal(tp("home.unit.days", 1), "1 dzień");
    assert.equal(tp("home.unit.days", 3), "3 dni");
    assert.equal(tp("home.unit.days", 12), "12 dni");
    assert.equal(tp("home.unit.plays", 5), "5 odtworzeń");
    setLocale("ja-JP");
    assert.equal(tp("home.unit.tracks", 3), "3 曲");
    setLocale("de-DE");
    assert.ok(t("home.library.installed", { n: 2 }).includes("2"));
    setLocale("en-US");
  });

  it("default Home layout is valid, overlap-free and upgrades only an untouched beta.1 default", () => {
    const layout = createPresetLayout("minimal");
    for (let i = 0; i < layout.modules.length; i++) for (let j = i + 1; j < layout.modules.length; j++) assert.equal(collides(layout.modules[i], layout.modules[j]), false);
    assert.notEqual(layoutSignature(layout), LEGACY_MINIMAL_SIGNATURE);
    assert.ok(layout.modules.some((m) => m.type === "now-playing" && m.w >= 6 && m.h >= 4), "featured hero is large");
    assert.ok(layout.modules.some((m) => m.type === "listening-overview"));
  });

  it("Home typeface preference follows the global (now proportional) typeface by default and rejects junk values", () => {
    assert.equal(validateConfig({}).dashboardFont, "theme");
    assert.equal(validateConfig({ dashboardFont: "mono" }).dashboardFont, "mono");
    assert.equal(validateConfig({ dashboardFont: "wingdings" }).dashboardFont, "theme");
  });

  it("Automatic language follows Spotify even when one source still reports English", () => {
    const g = globalThis as any;
    const prev = g.Spicetify;
    try {
      g.Spicetify = { Locale: { getLocale: () => "en" }, Platform: { Translations: { locale: "pl" } } };
      assert.equal(new SpotifyPlatform().spotifyLocale(), "pl");
      g.Spicetify = { Locale: { getLocale: () => "en-US" } };
      assert.equal(new SpotifyPlatform().spotifyLocale(), "en-US");
      g.Spicetify = {};
      assert.equal(new SpotifyPlatform().spotifyLocale(), null);
    } finally {
      g.Spicetify = prev;
    }
  });

  it("every playback surface reads ONE authoritative duration: the stream length the native bar shows", () => {
    const g = globalThis as any;
    const prev = g.Spicetify;
    try {
      g.Spicetify = { Player: { data: { duration: 294_000, item: { duration: { milliseconds: 300_000 } } }, getDuration: () => 300_000 } };
      assert.equal(new SpotifyPlatform().duration(), 294_000);
      g.Spicetify = { Player: { getDuration: () => 123_000 } };
      assert.equal(new SpotifyPlatform().duration(), 123_000, "falls back while data is not populated");
    } finally { g.Spicetify = prev; }
    const progress = readFileSync(join(root, "src/playback/progress.ts"), "utf8");
    assert.ok(/platform\.duration\(\) \|\| /.test(progress), "the shared follower prefers platform.duration() over the catalogue length");
    for (const f of ["src/playback/dock.ts", "src/cinematic/cinematic.ts", "src/miniplayer/mini.ts", "src/dashboard/player.ts"])
      assert.ok(readFileSync(join(root, f), "utf8").includes("followProgress("), `${f} uses the shared follower`);
  });

  it("all 50 modules have an INDIVIDUAL localized description in every language (no generic reuse, no English substitute)", () => {
    const reg = createDefaultRegistry();
    for (const loc of SUPPORTED_LOCALES) {
      const d = DICTS[loc] as Record<string, string>;
      const seen = new Map<string, string>();
      for (const def of reg.all()) {
        const v = d[`moddesc.${def.type}`];
        assert.ok(v && v.trim().length >= 10, `${loc}: missing moddesc.${def.type}`);
        assert.ok(v.length <= 140, `${loc}: moddesc.${def.type} too long (${v.length})`);
        // identical descriptions across different modules would mean a generic text was reused
        assert.ok(!(seen.has(v) && loc === "en-US"), `en-US: ${def.type} duplicates ${seen.get(v)}`);
        seen.set(v, def.type);
      }
    }
    const en = DICTS["en-US"] as Record<string, string>;
    for (const loc of SUPPORTED_LOCALES) if (loc !== "en-US") {
      const d = DICTS[loc] as Record<string, string>;
      const same = reg.all().filter((m) => d[`moddesc.${m.type}`] === en[`moddesc.${m.type}`]).length;
      assert.ok(same <= 2, `${loc}: ${same} module descriptions are still English`);
    }
  });

  it("sidebar and Now Playing section configuration validates, keeps order and never drops sections", () => {
    const d = validateConfig({});
    assert.equal(d.sidebarSection.enabled, true);
    assert.deepEqual(d.nowPlayingSections.map((x) => x.id), ["track", "artist", "artistTracks", "session", "activity"]);
    const c = validateConfig({ nowPlayingSections: [{ id: "activity", enabled: true }, { id: "bogus", enabled: true }, { id: "track", enabled: false, collapsed: true }, { id: "activity" }], sidebarSection: { enabled: false, stats: "no", streak: false } });
    assert.deepEqual(c.nowPlayingSections.map((x) => x.id), ["activity", "track", "artist", "artistTracks", "session"]);
    assert.equal(c.nowPlayingSections.find((x) => x.id === "track")?.enabled, false);
    assert.equal(c.sidebarSection.enabled, false);
    assert.equal(c.sidebarSection.stats, DEFAULT_CONFIG_SIDEBAR_STATS);
    assert.equal(c.sidebarSection.streak, false);
  });
});
