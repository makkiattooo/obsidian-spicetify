import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeLayoutGeometry, LAYOUT_BOUNDS, type PanelState } from "../../src/layout/geometry.ts";

describe("Layout Engine Geometry & Overlap Regression Tests", () => {
  it("never overlaps panels or clips central content across continuous viewport widths (600px..2560px)", () => {
    const states: [PanelState, PanelState][] = [
      ["expanded", "expanded"],
      ["collapsed", "expanded"],
      ["expanded", "collapsed"],
      ["collapsed", "collapsed"],
      ["maximized", "expanded"],
      ["expanded", "maximized"],
    ];

    for (const swap of [false, true]) {
      for (const [leftState, rightState] of states) {
        for (let vw = 600; vw <= 2560; vw += 23) {
          const g = computeLayoutGeometry({
            viewportWidth: vw,
            swap,
            leftState,
            rightState,
            leftWidth: 320,
            rightWidth: 380,
          });

          // 1. Central content must never be crushed below MIN_MAIN (when viewport permits)
          assert.ok(g.mainWidth >= LAYOUT_BOUNDS.MIN_MAIN, `mainWidth ${g.mainWidth} < MIN_MAIN at vw=${vw}`);

          // 2. Exact width conservation (zero unexplained gaps or overflow)
          const usable = vw - LAYOUT_BOUNDS.OUTER_PAD * 2;
          assert.equal(g.leftWidth + g.leftGap + g.mainWidth + g.rightGap + g.rightWidth, usable, `conservation failed at vw=${vw}`);

          // 3. Zero gap for collapsed panels
          if (g.leftWidth === 0) assert.equal(g.leftGap, 0);
          if (g.rightWidth === 0) assert.equal(g.rightGap, 0);

          // 4. Physical non-overlap invariant: left-most rect ends <= main starts, main ends <= right-most starts
          const ordered = swap ? [g.columns.right, g.columns.main, g.columns.left] : [g.columns.left, g.columns.main, g.columns.right];
          assert.ok(ordered[0].x + ordered[0].w <= ordered[1].x, `first panel overlaps main at vw=${vw}`);
          assert.ok(ordered[1].x + ordered[1].w <= ordered[2].x, `main overlaps last panel at vw=${vw}`);
          assert.ok(ordered[2].x + ordered[2].w <= vw - LAYOUT_BOUNDS.OUTER_PAD + 1, `right edge clips viewport at vw=${vw}`);
        }
      }
    }
  });

  it("auto-collapses right then left smoothly as viewport shrinks, and restores when widened", () => {
    const wide = computeLayoutGeometry({ viewportWidth: 1440, swap: false, leftState: "expanded", rightState: "expanded", leftWidth: 300, rightWidth: 360 });
    assert.equal(wide.leftState, "expanded");
    assert.equal(wide.rightState, "expanded");
    assert.equal(wide.leftWidth, 300);
    assert.equal(wide.rightWidth, 360);

    // Narrow enough that right must auto-collapse, left stays expanded
    const medium = computeLayoutGeometry({ viewportWidth: 880, swap: false, leftState: "expanded", rightState: "expanded", leftWidth: 300, rightWidth: 360 });
    assert.equal(medium.rightState, "collapsed");
    assert.equal(medium.autoCollapsedRight, true);
    assert.equal(medium.leftState, "expanded");
    assert.equal(medium.rightGap, 0);

    // Very narrow: both auto-collapse so main gets full width
    const narrow = computeLayoutGeometry({ viewportWidth: 640, swap: false, leftState: "expanded", rightState: "expanded", leftWidth: 300, rightWidth: 360 });
    assert.equal(narrow.leftState, "collapsed");
    assert.equal(narrow.rightState, "collapsed");
    assert.equal(narrow.leftGap, 0);
    assert.equal(narrow.rightGap, 0);
    assert.equal(narrow.mainWidth, 640 - LAYOUT_BOUNDS.OUTER_PAD * 2);
  });

  it("handles rapid continuous resizing across min/max boundaries without NaN or negative dimensions", () => {
    for (let w = 0; w <= 800; w += 17) {
      const g = computeLayoutGeometry({ viewportWidth: 1366, swap: false, leftState: "expanded", rightState: "expanded", leftWidth: w, rightWidth: 800 - w });
      assert.ok(Number.isFinite(g.leftWidth) && g.leftWidth >= 0);
      assert.ok(Number.isFinite(g.rightWidth) && g.rightWidth >= 0);
      assert.ok(Number.isFinite(g.mainWidth) && g.mainWidth >= LAYOUT_BOUNDS.MIN_MAIN);
    }
  });
});
