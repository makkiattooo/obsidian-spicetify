import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Scope, counters } from "../../src/core/lifecycle.ts";

describe("Scope timer counter lifecycle (regression for negative timers)", () => {
  it("never decrements counters.timers below zero when timeouts fire before dispose", async () => {
    const startTimers = counters.timers;
    const scope = new Scope("test:timers");
    let fired = 0;

    for (let i = 0; i < 10; i++) {
      scope.timeout(() => { fired++; }, 5);
    }
    assert.equal(counters.timers, startTimers + 10);

    await new Promise((r) => setTimeout(r, 35));
    assert.equal(fired, 10);
    assert.equal(counters.timers, startTimers);

    // Disposing after timeouts already fired must NOT decrement counters.timers again.
    scope.dispose();
    assert.equal(counters.timers, startTimers);
  });

  it("cleans up pending timeouts on dispose without firing them or leaking counters", async () => {
    const startTimers = counters.timers;
    const scope = new Scope("test:pending-timers");
    let fired = 0;

    scope.timeout(() => { fired++; }, 50);
    assert.equal(counters.timers, startTimers + 1);

    scope.dispose();
    assert.equal(counters.timers, startTimers);

    await new Promise((r) => setTimeout(r, 70));
    assert.equal(fired, 0);
    assert.equal(counters.timers, startTimers);
  });

  it("tracks interval creation and explicit/dispose cleanup accurately", () => {
    const startTimers = counters.timers;
    const scope = new Scope("test:intervals");
    const stop1 = scope.interval(() => {}, 1000);
    scope.interval(() => {}, 1000);
    assert.equal(counters.timers, startTimers + 2);

    stop1();
    stop1(); // idempotent
    assert.equal(counters.timers, startTimers + 1);

    scope.dispose();
    assert.equal(counters.timers, startTimers);
  });
});
