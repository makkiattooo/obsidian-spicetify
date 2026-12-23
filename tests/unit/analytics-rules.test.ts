import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeAnalytics, previousWindow, resolveTimeRange } from "../../src/history/analytics.ts";
import type { ListenEvent } from "../../src/history/tracker.ts";

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const ev = (endTs: number, listenedMs: number, o: Partial<ListenEvent> = {}): ListenEvent => ({
  uri: "spotify:track:1", title: "T", artists: [{ name: "A", uri: "" }], album: "Al", albumUri: "", contextUri: "", durationMs: listenedMs, listenedMs, startTs: endTs - listenedMs, endTs,
  source: "observed", qualified: true, completed: true, skipped: false, replay: false, sessionId: "s", dayKey: "", ...o,
} as ListenEvent);
const MIN = 60_000;

describe("Analytics rules", () => {
  it("compares a running month with the same part of the previous one", () => {
    const now = at(2024, 3, 10, 15), p = previousWindow(resolveTimeRange("thisMonth", now), now)!;
    assert.equal(p.from, at(2024, 2, 1, 0));
    assert.equal(p.to, at(2024, 2, 10, 15));
  });
  it("never lets the previous month run into the current one", () => {
    const now = at(2023, 3, 31, 15), w = resolveTimeRange("thisMonth", now), p = previousWindow(w, now)!;
    assert.equal(p.to, w.from - 1);
  });
  it("compares a finished year with a whole one, and all time with nothing", () => {
    const now = at(2024, 6, 1), p = previousWindow(resolveTimeRange("prevYear", now), now)!;
    assert.deepEqual([p.from, new Date(p.to).getFullYear(), new Date(p.to).getMonth()], [at(2022, 1, 1, 0), 2022, 11]);
    assert.equal(previousWindow(resolveTimeRange("all", now), now), null);
  });
  it("gives no comparison when history starts too late for it", () => {
    const now = at(2024, 5, 20), w = resolveTimeRange("7d", now), previousEvents = [ev(at(2024, 5, 12), 5 * MIN)];
    const run = (earliest: number) => computeAnalytics([ev(now - MIN, 10 * MIN)], w, { nowMs: now, previousEvents, earliest });
    assert.equal(run(at(2024, 5, 12)).previousDaily.length, 0);
    assert.ok(run(at(2024, 1, 1)).previousDaily.length > 0);
  });
  it("spreads a listen over the hours it really covered, keeping the total", () => {
    const now = at(2024, 5, 20, 20), a = computeAnalytics([ev(at(2024, 5, 20, 14, 10), 30 * MIN)], resolveTimeRange("today", now), { nowMs: now });
    assert.equal(a.hourlyDistribution[13], 20 * MIN);
    assert.equal(a.hourlyDistribution[14], 10 * MIN);
    assert.equal(a.hourlyDistribution.reduce((x, y) => x + y, 0), 30 * MIN);
  });
  it("does not call a track that made no sound a listen or a discovery, but counts the skip", () => {
    const now = at(2024, 5, 20, 20), a = computeAnalytics([ev(now - MIN, 2 * MIN), ev(now, 0, { uri: "spotify:track:2", title: "U", artists: [{ name: "B", uri: "" }], album: "Bl", qualified: false, completed: false, skipped: true })], resolveTimeRange("today", now), { nowMs: now });
    assert.deepEqual([a.overview.uniqueTracks, a.overview.uniqueArtists, a.overview.uniqueAlbums, a.overview.skippedPlays], [1, 1, 1, 1]);
    assert.deepEqual([a.recentlyDiscoveredTracks.length, a.topArtists.length], [1, 1]);
  });
  it("applies source, subject and text filters to every total", () => {
    const now = at(2024, 5, 20, 20), t = now - 60 * MIN;
    const events = [ev(t, MIN), ev(t, 2 * MIN, { source: "imported" }), ev(t, 4 * MIN, { artists: [{ name: "B", uri: "" }, { name: "A", uri: "" }], uri: "u2", title: "Other" })];
    const total = (filter: object) => computeAnalytics(events, resolveTimeRange("today", now), { nowMs: now, filter }).overview.totalListenedMs / MIN;
    assert.equal(total({ source: "imported" }), 2);
    assert.equal(total({ kind: "artist", id: "a" }), 7);
    assert.equal(total({ kind: "artist", id: "b" }), 4);
    assert.equal(total({ text: "other" }), 4);
  });
});
