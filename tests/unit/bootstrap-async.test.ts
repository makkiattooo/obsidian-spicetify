import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ObsidianApp, type LifecycleState } from "../../src/main.ts";
import { counters } from "../../src/core/lifecycle.ts";

function withMockEnv(fn: (env: {
  attrs: Map<string, string>;
  vars: Map<string, string>;
  scheduled: Map<number, () => void>;
  flushRaf: () => void;
  setCssReady: (ready: boolean) => void;
}) => void | Promise<void>) {
  const origRaf = (globalThis as any).requestAnimationFrame;
  const origCancel = (globalThis as any).cancelAnimationFrame;
  const origDoc = (globalThis as any).document;
  const origWin = (globalThis as any).window;
  const origGcs = (globalThis as any).getComputedStyle;

  const attrs = new Map<string, string>();
  const vars = new Map<string, string>();
  const scheduled = new Map<number, () => void>();
  let nextId = 1;
  let cssReady = true;

  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    const id = nextId++;
    scheduled.set(id, cb);
    return id;
  };
  (globalThis as any).cancelAnimationFrame = (id: number) => {
    scheduled.delete(id);
  };
  (globalThis as any).getComputedStyle = () => ({
    getPropertyValue: (prop: string) => (prop === "--ob-css-ready" && cssReady ? "1" : ""),
  });
  (globalThis as any).document = {
    documentElement: {
      setAttribute(k: string, v: string) { attrs.set(k, v); },
      removeAttribute(k: string) { attrs.delete(k); },
      getAttribute(k: string) { return attrs.get(k) ?? null; },
      style: {
        setProperty(k: string, v: string) { vars.set(k, v); },
        removeProperty(k: string) { vars.delete(k); },
        getPropertyValue(k: string) { return vars.get(k) ?? ""; },
      },
      classList: { toggle() {}, add() {}, remove() {} },
    },
    head: { appendChild() {} },
    body: { append() {}, querySelector: () => null },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    visibilityState: "visible",
  };
  (globalThis as any).window = {
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 1440,
    innerHeight: 900,
  };

  const flushRaf = () => {
    let guard = 0;
    while (scheduled.size > 0 && guard++ < 20) {
      const batch = [...scheduled.entries()];
      scheduled.clear();
      for (const [, cb] of batch) cb();
    }
  };

  const restore = () => {
    (globalThis as any).requestAnimationFrame = origRaf;
    (globalThis as any).cancelAnimationFrame = origCancel;
    (globalThis as any).document = origDoc;
    (globalThis as any).window = origWin;
    (globalThis as any).getComputedStyle = origGcs;
  };

  const res = fn({
    attrs,
    vars,
    scheduled,
    flushRaf,
    setCssReady: (r) => { cssReady = r; },
  });
  if (res && typeof (res as Promise<void>).then === "function") {
    return (res as Promise<void>).finally(restore);
  }
  restore();
}

describe("ObsidianApp lifecycle, CSS readiness, cancellation & teardown", () => {
  it("transitions idle -> preparing -> initializing -> ready -> disposing -> idle and cleans up DOM/styles", () => {
    withMockEnv(({ attrs, vars, flushRaf }) => {
      const baseScopes = counters.scopes;
      const baseTimers = counters.timers;
      const baseListeners = counters.listeners;

      const states: LifecycleState[] = [];
      const app = new ObsidianApp({ requireCss: true });
      assert.equal(app.state, "idle");
      app.onStateChange((s) => states.push(s));

      app.start();
      assert.equal(app.state, "initializing");
      assert.equal(attrs.get("data-ob-state"), "initializing");

      // Idempotent second start() does nothing
      app.start();
      flushRaf();
      assert.equal(app.state, "ready");
      assert.equal(attrs.get("data-ob-state"), "ready");
      assert.ok(vars.size > 0, "ThemeEngine should have applied CSS variables");
      assert.ok(attrs.has("data-ob-preset"), "ThemeEngine should have set data-ob-preset");

      app.dispose();
      // Idempotent second dispose() does nothing
      app.dispose();

      assert.deepEqual(states, ["preparing", "initializing", "ready", "disposing", "idle"]);
      assert.equal(attrs.has("data-ob-state"), false, "data-ob-state must be removed on dispose");
      assert.equal(attrs.has("data-ob-route"), false, "data-ob-route must be removed on dispose");
      assert.equal(attrs.has("data-ob-preset"), false, "data-ob-preset must be removed on dispose");
      assert.equal(vars.size, 0, `all inline CSS variables must be removed on dispose, remaining: ${[...vars.keys()].join(", ")}`);
      assert.equal(counters.scopes, baseScopes, "no leaked scopes");
      assert.equal(counters.timers, baseTimers, "no leaked timers");
      assert.equal(counters.listeners, baseListeners, "no leaked listeners");
    });
  });

  it("finishes starting in a covered window that gets no animation frames", async () => {
    await withMockEnv(async ({ scheduled }) => {
      const app = new ObsidianApp({ requireCss: true });
      app.start();
      assert.equal(app.state, "initializing");
      for (let i = 0; i < 30 && app.state !== "ready"; i++) await new Promise((r) => setTimeout(r, 50));
      assert.equal(app.state, "ready");
      app.dispose();
      assert.equal(scheduled.size, 0, "frames that never came are cancelled");
    });
  });

  it("waits in preparing state until CSS is ready before mounting UI", () => {
    withMockEnv(({ attrs, vars, flushRaf, setCssReady }) => {
      setCssReady(false);
      const app = new ObsidianApp({ requireCss: true, cssTimeoutMs: 5000 });
      app.start();

      assert.equal(app.state, "preparing");
      assert.equal(vars.size, 0, "must not apply theme vars before CSS is ready");
      assert.equal(attrs.has("data-ob-preset"), false, "must not mount UI before CSS is ready");

      // Simulate stylesheet becoming effective
      setCssReady(true);
      flushRaf();

      assert.equal(app.state, "ready");
      assert.ok(vars.size > 0, "theme vars applied once CSS is ready");
      app.dispose();
    });
  });

  it("transitions to failed cleanly when CSS never loads", async () => {
    await withMockEnv(async ({ vars, setCssReady }) => {
      const baseScopes = counters.scopes;
      const baseTimers = counters.timers;
      setCssReady(false);

      const app = new ObsidianApp({ requireCss: true, cssTimeoutMs: 30 });
      app.start();
      assert.equal(app.state, "preparing");

      await new Promise((r) => setTimeout(r, 60));
      assert.equal(app.state, "failed");
      assert.equal(vars.size, 0, "failed boot must leave native Spotify untouched");

      app.dispose();
      assert.equal(app.state, "idle");
      assert.equal(counters.scopes, baseScopes);
      assert.equal(counters.timers, baseTimers);
    });
  });

  it("cancels deferred RAF slices cleanly across 5x rapid start/dispose cycles", () => {
    withMockEnv(({ scheduled }) => {
      const baseScopes = counters.scopes;
      const baseTimers = counters.timers;
      const baseListeners = counters.listeners;

      for (let i = 0; i < 5; i++) {
        const app = new ObsidianApp();
        app.start();
        assert.ok(scheduled.size >= 1, "start() should schedule deferred slices via RAF");
        app.dispose();
        assert.equal(scheduled.size, 0, "dispose() must cancel all pending RAF callbacks");
      }

      assert.equal(counters.scopes, baseScopes, "no leaked scopes");
      assert.equal(counters.timers, baseTimers, "no leaked timers");
      assert.equal(counters.listeners, baseListeners, "no leaked listeners");
    });
  });

  it("restores pre-existing Spotify/Marketplace CSS variables instead of deleting them on dispose", () => {
    withMockEnv(({ vars, flushRaf }) => {
      vars.set("--spice-main", "#121212");
      vars.set("--left-sidebar-width", "280px");

      const app = new ObsidianApp({ requireCss: true });
      app.start();
      flushRaf();

      assert.notEqual(vars.get("--spice-main"), "#121212", "Obsidian overrides --spice-main while active");
      app.dispose();

      assert.equal(vars.get("--spice-main"), "#121212", "--spice-main must be restored to prior value");
      assert.equal(vars.get("--left-sidebar-width"), "280px", "--left-sidebar-width must be restored to prior value");
      assert.equal(vars.has("--ob-bg"), false, "Obsidian-only vars must be removed");
      assert.equal(vars.has("--ob-left-w"), false, "Obsidian-only layout vars must be removed");
    });
  });

  it("auto-disposes when Marketplace removes or replaces style.marketplaceCSS.marketplaceUserCSS", () => {
    const origMo = (globalThis as any).MutationObserver;
    const observers: Array<{ cb: () => void; disconnected: boolean }> = [];
    (globalThis as any).MutationObserver = class {
      rec: { cb: () => void; disconnected: boolean };
      constructor(cb: () => void) {
        this.rec = { cb, disconnected: false };
        observers.push(this.rec);
      }
      observe() {}
      disconnect() { this.rec.disconnected = true; }
    };
    try {
      withMockEnv(({ flushRaf, setCssReady }) => {
        let hasMpStyle = true;
        (globalThis as any).document.querySelector = (sel: string) =>
          sel === "style.marketplaceCSS.marketplaceUserCSS" && hasMpStyle ? {} : null;

        const app = new ObsidianApp({ requireCss: true });
        app.start();
        flushRaf();
        assert.equal(app.state, "ready");
        assert.ok(observers.length >= 1, "Marketplace teardown observer must be registered");

        // Simulate Marketplace removing Obsidian's stylesheet
        hasMpStyle = false;
        setCssReady(false);
        for (const o of observers) {
          if (!o.disconnected) o.cb();
        }
        assert.equal(app.state, "idle", "Obsidian must auto-dispose when Marketplace removes its stylesheet");
      });
    } finally {
      (globalThis as any).MutationObserver = origMo;
    }
  });
});
