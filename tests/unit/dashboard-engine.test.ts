import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampModuleBounds,
  collides,
  compactLayout,
  findNextOpenSlot,
  projectLayoutForColumns,
  resolveCollisions,
  responsiveColumns,
  UndoRedoStack,
  validateAndMigrateLayout,
} from "../../src/dashboard/grid.ts";
import { BUILTIN_DASHBOARD_PRESETS, createPresetLayout } from "../../src/dashboard/presets.ts";
import { createDefaultRegistry } from "../../src/dashboard/modules/index.ts";
import type { ModuleInstance } from "../../src/dashboard/types.ts";

describe("Modular Dashboard Engine", () => {
  const registry = createDefaultRegistry();

  it("registers all 59 production modules across all 5 categories", () => {
    assert.equal(registry.all().length, 59);
    assert.equal(registry.byCategory("playback").length, 12);
    assert.equal(registry.byCategory("library").length, 13);
    assert.equal(registry.byCategory("discovery").length, 8);
    assert.equal(registry.byCategory("utility").length, 6);
    assert.equal(registry.byCategory("analytics").length, 20);
    assert.ok(registry.search("heatmap").some((m) => m.type === "listening-heatmap"));
  });

  it("creates multiple independent instances of the same module", () => {
    const a = registry.createInstance("clock", { x: 0, y: 0 }, { format: "24h" });
    const b = registry.createInstance("clock", { x: 4, y: 0 }, { format: "12h" });
    assert.ok(a && b);
    assert.notEqual(a.id, b.id);
    assert.equal(a.config.format, "24h");
    assert.equal(b.config.format, "12h");
  });

  it("builds all 6 built-in presets with valid module types and no overlaps", () => {
    for (const presetId of BUILTIN_DASHBOARD_PRESETS) {
      const layout = createPresetLayout(presetId);
      assert.ok(layout.modules.length > 0, `Preset ${presetId} should have modules`);
      for (const m of layout.modules) {
        assert.ok(registry.has(m.type), `Preset ${presetId} references unknown module ${m.type}`);
      }
      for (let i = 0; i < layout.modules.length; i++) {
        for (let j = i + 1; j < layout.modules.length; j++) {
          assert.equal(collides(layout.modules[i], layout.modules[j]), false, `Preset ${presetId} has overlap`);
        }
      }
    }
  });

  it("resolves collisions deterministically without leaving overlaps", () => {
    const items: ModuleInstance[] = [
      { id: "a", type: "clock", x: 0, y: 0, w: 4, h: 2, config: {} },
      { id: "b", type: "now-playing", x: 0, y: 0, w: 6, h: 3, config: {} },
      { id: "c", type: "queue", x: 2, y: 1, w: 4, h: 2, config: {} },
    ];
    const resolved = resolveCollisions(items, "b", 12);
    const b = resolved.find((m) => m.id === "b")!;
    assert.equal(b.y, 0, "anchor module stays in place");
    for (let i = 0; i < resolved.length; i++) {
      for (let j = i + 1; j < resolved.length; j++) {
        assert.equal(collides(resolved[i], resolved[j]), false);
      }
    }
  });

  it("compacts vertical gaps and finds next open slot", () => {
    const items: ModuleInstance[] = [
      { id: "a", type: "clock", x: 0, y: 5, w: 4, h: 2, config: {} },
      { id: "b", type: "date", x: 4, y: 8, w: 4, h: 2, config: {} },
    ];
    const compacted = compactLayout(items, 12);
    assert.equal(compacted.find((m) => m.id === "a")!.y, 0);
    assert.equal(compacted.find((m) => m.id === "b")!.y, 0);
    const slot = findNextOpenSlot(compacted, 4, 2, 12);
    assert.deepEqual(slot, { x: 8, y: 0 });
  });

  it("clamps resizing and projects layouts gracefully onto narrow viewports", () => {
    assert.equal(responsiveColumns(1400), 12);
    assert.equal(responsiveColumns(900), 8);
    assert.equal(responsiveColumns(600), 4);
    assert.equal(responsiveColumns(380), 2);

    const def = registry.get("now-playing")!;
    const clamped = clampModuleBounds({ id: "x", type: "now-playing", x: 11, y: -3, w: 99, h: 0, config: {} }, def, 12);
    assert.equal(clamped.y, 0);
    assert.ok(clamped.w <= 12 && clamped.w >= def.minSize.w);
    assert.ok(clamped.x + clamped.w <= 12);

    const analytics = createPresetLayout("analytics");
    for (const cols of [8, 4, 2]) {
      const proj = projectLayoutForColumns(analytics.modules, cols, 12);
      for (const m of proj) {
        assert.ok(m.x >= 0 && m.w >= 1 && m.x + m.w <= cols, `Module ${m.id} out of bounds for ${cols} cols`);
      }
    }
  });

  it("supports undo and redo stack", () => {
    const stack = new UndoRedoStack<number>(10);
    stack.push(1);
    stack.push(2);
    assert.equal(stack.canUndo, true);
    assert.equal(stack.undo(3), 2);
    assert.equal(stack.undo(2), 1);
    assert.equal(stack.canRedo, true);
    assert.equal(stack.redo(1), 2);
  });

  it("validates imported layouts, strips prototype pollution, and rejects malformed JSON", () => {
    const bad = validateAndMigrateLayout("not-an-object");
    assert.equal(bad.ok, false);

    const malicious = JSON.parse(
      '{"id":"imp","name":"Imported","columns":12,"modules":[{"id":"m1","type":"clock","x":0,"y":0,"w":4,"h":2,"config":{"__proto__":{"polluted":true},"format":"24h"}}]}',
    );
    const res = validateAndMigrateLayout(malicious, registry.types());
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(({} as any).polluted, undefined);
      assert.equal(res.layout.modules.length, 1);
      assert.equal(res.layout.modules[0].config.format, "24h");
    }
  });
});
