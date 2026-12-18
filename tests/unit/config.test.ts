import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_KEY, BUILTIN_PRESETS, DEFAULT_CONFIG, SCHEMA_VERSION, STORAGE_KEY, effectivePresetName, migrate, resetCategory, validateConfig } from "../../src/state/config.ts";
import { ConfigStore, loadConfig, type KV } from "../../src/state/store.ts";

function memKV(init: Record<string, string> = {}): KV & { map: Map<string, string> } {
  const map = new Map(Object.entries(init));
  return { map, get: (k) => map.get(k) ?? null, set: (k, v) => { map.set(k, v); }, remove: (k) => { map.delete(k); } };
}

describe("Config validation & migrations", () => {
  it("clamps invalid numbers and rejects invalid enums", () => {
    const cfg = validateConfig({
      schemaVersion: SCHEMA_VERSION,
      radius: 999,
      gridGap: -5,
      dockLayout: "nonsense",
      preset: "DoesNotExist",
      accentOverride: "not-a-hex",
      shuffleWeights: { randomness: 5, artistSeparation: -2, queueLength: 500 },
    });
    assert.equal(cfg.radius, 24);
    assert.equal(cfg.gridGap, 12);
    assert.equal(cfg.dockLayout, DEFAULT_CONFIG.dockLayout);
    assert.equal(cfg.preset, "Obsidian");
    assert.equal(cfg.accentOverride, "");
    assert.equal(cfg.shuffleWeights.randomness, 1);
    assert.equal(cfg.shuffleWeights.artistSeparation, 0);
    assert.equal(cfg.shuffleWeights.queueLength, 100);
  });

  it("migrates v3 -> v4 -> v5 -> v6 preserving user preferences", () => {
    const v3 = {
      schemaVersion: 3,
      language: "pl-PL",
      preset: "TokyoNight",
      playerLayout: "docked",
      cinematicShortcut: "Alt+C",
      cinematicAmoled: true,
      animationSpeed: "smooth",
      performanceMode: true,
      fontSize: 16,
      customPresets: { MyDark: { bg: "#111111", accent: "#ff5500" } },
      futureCustomFlag: "keep-me",
    };
    const { from } = migrate(v3);
    assert.equal(from, 3);
    const cfg = validateConfig(v3);
    assert.equal(cfg.schemaVersion, 6);
    assert.equal(cfg.language, "pl-PL");
    assert.equal(cfg.preset, "TokyoNight");
    assert.equal(cfg.dockLayout, "integrated");
    assert.equal(cfg.shortcuts.cinematic, "Alt+C");
    assert.equal(cfg.cinematicBg, "amoled");
    assert.equal(cfg.performanceMode, "maximum");
    assert.equal(cfg.fontScale, 114);
    assert.ok(cfg.customPresets.MyDark);
    assert.equal(cfg.customPresets.MyDark.accent, "#ff5500");
    assert.equal(cfg.unknown.futureCustomFlag, "keep-me");
  });

  it("migrates v5 from legacy storage key and writes recoverable backup", () => {
    const legacy = JSON.stringify({ schemaVersion: 5, preset: "AMOLED", borderRadius: 10, language: "pl-PL", accentColor: "#22d3ee" });
    const kv = memKV({ "obsidian:config:v5": legacy });
    const res = loadConfig(kv);
    assert.equal(res.source, "legacy");
    assert.equal(res.migratedFrom, 5);
    assert.equal(res.config.preset, "AMOLED");
    assert.equal(res.config.radius, 10);
    assert.equal(res.config.accentOverride, "#22d3ee");
    assert.equal(kv.get(BACKUP_KEY), legacy);
    assert.ok(kv.get(STORAGE_KEY));
  });

  it("recovers from corrupted current config using backup", () => {
    const kv = memKV({
      [STORAGE_KEY]: "{broken json",
      [BACKUP_KEY]: JSON.stringify({ schemaVersion: 6, preset: "Aurora", language: "pl-PL" }),
    });
    const res = loadConfig(kv);
    assert.equal(res.source, "recovered");
    assert.equal(res.config.preset, "Aurora");
    assert.equal(res.config.language, "pl-PL");
  });

  it("resolves day/night and system presets accurately", () => {
    const cfg = validateConfig({ appearanceMode: "daynight", dayPreset: "Arctic", nightPreset: "AMOLED", dayStartHour: 7, nightStartHour: 19 });
    assert.equal(effectivePresetName(cfg, 12, null), "Arctic");
    assert.equal(effectivePresetName(cfg, 22, null), "AMOLED");
    const sys = validateConfig({ appearanceMode: "system", dayPreset: "Arctic", nightPreset: "Obsidian" });
    assert.equal(effectivePresetName(sys, 12, true), "Arctic");
    assert.equal(effectivePresetName(sys, 12, false), "Obsidian");
  });

  it("resets single category without disturbing other categories", () => {
    const cfg = validateConfig({ preset: "Aurora", dockHeight: 112, cinematicFontSize: 72 });
    const next = resetCategory(cfg, "dock");
    assert.equal(next.dockHeight, DEFAULT_CONFIG.dockHeight);
    assert.equal(next.preset, "Aurora");
    assert.equal(next.cinematicFontSize, 72);
  });

  it("ConfigStore emits diffed keys and flushes cleanly", () => {
    const kv = memKV();
    const store = new ConfigStore(validateConfig({}), kv);
    const seen: string[][] = [];
    store.events.on("change", ({ keys }) => seen.push(keys));
    store.update({ preset: "AMOLED" });
    store.update({ preset: "AMOLED" }); // no-op
    assert.deepEqual(seen, [["preset"]]);
    store.flush();
    assert.equal(JSON.parse(kv.get(STORAGE_KEY)!).preset, "AMOLED");
    assert.equal(Object.keys(BUILTIN_PRESETS).length, 8);
  });
});
