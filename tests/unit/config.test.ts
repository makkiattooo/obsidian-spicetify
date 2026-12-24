import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_KEY, BUILTIN_PRESETS, DEFAULT_CONFIG, SCHEMA_VERSION, STORAGE_KEY, effectivePresetName, migrate, resetCategory, validateConfig } from "../../src/state/config.ts";
import { ConfigStore, loadConfig, type KV } from "../../src/state/store.ts";

function memKV(init: Record<string, string> = {}): KV & { map: Map<string, string> } {
  const map = new Map(Object.entries(init));
  return { map, get: (k) => map.get(k) ?? null, set: (k, v) => { map.set(k, v); }, remove: (k) => { map.delete(k); } };
}

describe("Config validation & migrations (v3/v4/v5/v6 -> v7)", () => {
  it("clamps invalid numbers and rejects invalid enums", () => {
    const cfg = validateConfig({
      schemaVersion: SCHEMA_VERSION,
      radiusPreset: "custom",
      radii: { panel: 999, card: 8 },
      gridGap: -5,
      leftWidth: 50,
      rightWidth: 999,
      dockLayout: "nonsense",
      preset: "DoesNotExist",
      accentOverride: "not-a-hex",
      shuffleWeights: { randomness: 5, artistSeparation: -2, queueLength: 500 },
    });
    assert.equal(cfg.radii.panel, 32);
    assert.equal(cfg.radii.card, 8);
    assert.equal(cfg.gridGap, 12);
    assert.equal(cfg.leftWidth, 220);
    assert.equal(cfg.rightWidth, 640);
    assert.equal(cfg.dockLayout, DEFAULT_CONFIG.dockLayout);
    assert.equal(cfg.preset, "Obsidian");
    assert.equal(cfg.accentOverride, "");
    assert.equal(cfg.shuffleWeights.randomness, 1);
    assert.equal(cfg.shuffleWeights.artistSeparation, 0);
    assert.equal(cfg.shuffleWeights.queueLength, 100);
  });

  it("migrates v3 -> v7 preserving user preferences", () => {
    const v3 = {
      schemaVersion: 3,
      language: "pl-PL",
      preset: "TokyoNight",
      playerLayout: "compact",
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
    assert.equal(cfg.schemaVersion, SCHEMA_VERSION);
    assert.equal(cfg.language, "pl-PL");
    assert.equal(cfg.preset, "TokyoNight");
    assert.equal(cfg.dockLayout, "stacked");
    assert.equal(cfg.keys["cinematic.toggle"]?.[0].toLowerCase(), "alt+c");
    assert.equal(cfg.cine.bg, "amoled");
    assert.equal(cfg.performanceMode, "maximum");
    assert.equal(cfg.fontScale, 114);
    assert.ok(cfg.customPresets.MyDark);
    assert.equal(cfg.customPresets.MyDark.accent, "#ff5500");
    assert.equal(cfg.unknown.futureCustomFlag, "keep-me");
  });

  it("migrates v6 -> v7 mapping sidebar/center widths and removing statistics fields", () => {
    const v6 = JSON.stringify({
      schemaVersion: 6,
      preset: "AMOLED",
      sidebarWidth: 320,
      centerWidth: 400,
      dockLayout: "floating",
      goalsEnabled: true,
      shortcuts: { palette: "Ctrl+K", analytics: "Alt+A", settings: "Alt+O" },
    });
    const kv = memKV({ "obsidian:config:v6": v6 });
    const res = loadConfig(kv);
    assert.equal(res.source, "legacy");
    assert.equal(res.migratedFrom, 6);
    assert.equal(res.config.schemaVersion, SCHEMA_VERSION);
    assert.equal(res.config.leftWidth, 320);
    assert.equal(res.config.rightWidth, 400);
    assert.equal(res.config.dockLayout, "stacked");
    assert.equal((res.config as any).shortcuts, undefined);
    assert.equal(kv.get(BACKUP_KEY), v6);
    assert.ok(kv.get(STORAGE_KEY));
  });

  it("recovers from corrupted current config using backup", () => {
    const kv = memKV({
      [STORAGE_KEY]: "{broken json",
      [BACKUP_KEY]: JSON.stringify({ schemaVersion: 7, preset: "Aurora", language: "pl-PL" }),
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

  it("resets layout category cleanly without disturbing appearance", () => {
    const cfg = validateConfig({ preset: "Aurora", sidebarSwap: true, leftWidth: 400, rightCollapsed: true });
    const next = resetCategory(cfg, "panels");
    assert.equal(next.sidebarSwap, false);
    assert.equal(next.leftWidth, DEFAULT_CONFIG.leftWidth);
    assert.equal(next.rightCollapsed, false);
    assert.equal(next.preset, "Aurora");
  });

  it("ConfigStore emits diffed keys and flushes cleanly", () => {
    const kv = memKV();
    const store = new ConfigStore(validateConfig({}), kv);
    const seen: string[][] = [];
    store.events.on("change", ({ keys }) => seen.push(keys));
    store.update({ preset: "AMOLED" });
    store.update({ preset: "AMOLED" });
    assert.deepEqual(seen, [["preset"]]);
    store.flush();
    assert.equal(JSON.parse(kv.get(STORAGE_KEY)!).preset, "AMOLED");
    assert.equal(Object.keys(BUILTIN_PRESETS).length, 8);
  });
});
