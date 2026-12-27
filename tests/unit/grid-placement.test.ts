import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { placementFree, projectLayoutForColumns, settleModule, validateAndMigrateLayout } from "../../src/dashboard/grid.ts";

const mod = (id: string, x: number, y: number, w = 4, h = 2) => ({ id, type: "clock", x, y, w, h, config: {} });
const at = (list: { id: string; x: number; y: number }[]) => list.map((m) => `${m.id}:${m.x},${m.y}`).join(" ");
// gaps on purpose, one card in the eighth row with everything above its column empty; saved by a build that packed by default
const saved = { id: "l", name: "l", columns: 12, autoCompact: true, modules: [mod("a", 0, 1), mod("b", 8, 7), mod("c", 4, 4)] };
const load = (raw: unknown) => { const r = validateAndMigrateLayout(raw); assert.ok(r.ok); return r.layout; };

describe("widgets stay where the user put them", () => {
  it("keeps every coordinate through loading, saving and loading again", () => {
    const once = load(saved);
    assert.equal(once.autoCompact, false);
    assert.equal(at(once.modules), "a:0,1 b:8,7 c:4,4");
    assert.equal(at(load(JSON.parse(JSON.stringify(once))).modules), "a:0,1 b:8,7 c:4,4");
  });
  it("keeps the rows in a narrower window", () => {
    assert.deepEqual(projectLayoutForColumns(load(saved).modules, 8, 12).map((m) => m.y).sort(), [1, 4, 7]);
  });
  it("refuses a taken place, and moves only the module that grew", () => {
    const l = load(saved).modules;
    assert.equal(placementFree(l, "a", { x: 8, y: 7, w: 4, h: 2 }), false);
    assert.equal(placementFree(l, "a", { x: 0, y: 7, w: 4, h: 2 }), true);
    const grown = settleModule(l.map((m) => (m.id === "a" ? { ...m, w: 8, h: 4 } : m)), "a");
    assert.equal(at(grown.filter((m) => m.id !== "a")), "b:8,7 c:4,4");
    assert.ok(placementFree(grown, "a", grown.find((m) => m.id === "a")!));
  });
});
