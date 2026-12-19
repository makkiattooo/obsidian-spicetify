import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Emitter } from "../../src/core/lifecycle.ts";
import { HistoryService } from "../../src/history/service.ts";
import { ListenTracker, toDayKey, type ListenEvent, type TrackInfo } from "../../src/history/tracker.ts";
import { computeAnalytics, resolveTimeRange } from "../../src/history/analytics.ts";
import { niceDurationMax } from "../../src/dashboard/chart.ts";

const info = (uri = "spotify:track:a", durationMs = 200_000): TrackInfo => ({ uri, trackId: uri.split(":")[2], title: "T", artists: [{ name: "A", uri: "spotify:artist:1" }], album: "Al", albumUri: "spotify:album:1", contextUri: "", durationMs, kind: "music" });

/** Plays `seconds` of real playback in 1 s observation ticks. */
function play(tr: ListenTracker, from: number, seconds: number, startProgress: number): { now: number; progress: number } {
  let now = from, progress = startProgress;
  for (let i = 0; i < seconds; i++) { now += 1000; progress += 1000; tr.progress(progress, now, now); }
  return { now, progress };
}

describe("live listening overlay: tracker.preview", () => {
  it("advances with actual playback, never mutates state, and shares the id of the final event", () => {
    const events: ListenEvent[] = [];
    const tr = new ListenTracker((e) => events.push(e), () => "sess");
    const t0 = new Date(2026, 2, 10, 12, 0, 0).getTime();
    tr.start(info(), 0, true, t0);
    assert.equal(tr.preview(t0 + 1000), null, "below the 5 s recording threshold nothing is shown (same rule as persisted data)");
    const { now } = play(tr, t0, 40, 0);
    const p1 = tr.preview(now)!;
    assert.equal(p1.listenedMs, 40_000);
    assert.equal(p1.qualified, true, "qualified once the 30 s threshold is reached");
    assert.equal(tr.pending?.listenedMs, 40_000, "preview did not change the session");
    assert.equal(events.length, 0, "preview never emits");
    const fin = tr.finish("trackchange", now)!;
    assert.equal(fin.id, p1.id);
    assert.equal(fin.listenedMs, p1.listenedMs);
  });

  it("pause stops counting, resume continues, seeking is not listening", () => {
    const tr = new ListenTracker(() => {}, () => "s");
    let now = new Date(2026, 2, 10, 12, 0, 0).getTime();
    tr.start(info(), 0, true, now);
    let r = play(tr, now, 10, 0);
    tr.playState(false, r.progress, r.now, r.now);
    const paused = tr.preview(r.now)!.listenedMs;
    // 10 minutes of wall clock while paused, progress frozen
    now = r.now + 600_000;
    tr.progress(r.progress, now, now);
    assert.equal(tr.preview(now)!.listenedMs, paused, "paused time never counts");
    tr.playState(true, r.progress, now, now);
    r = play(tr, now, 8, r.progress);
    assert.equal(tr.preview(r.now)!.listenedMs, paused + 8000);
    // seek forward 90 s: progress jumps, listening does not
    const seeked = r.progress + 90_000;
    tr.progress(seeked, r.now + 1000, r.now + 1000);
    assert.equal(tr.preview(r.now + 1000)!.listenedMs, paused + 8000, "seeked-over audio never counts");
  });

  it("repeat-one: the loop becomes a new listen without losing the finished one", () => {
    const events: ListenEvent[] = [];
    const tr = new ListenTracker((e) => events.push(e), (() => { let n = 0; return () => `s${++n}`; })());
    const t0 = new Date(2026, 2, 10, 12, 0, 0).getTime();
    tr.start(info("spotify:track:r", 60_000), 0, true, t0);
    let r = play(tr, t0, 55, 0);
    tr.progress(2000, r.now + 1000, r.now + 1000); // wrapped to the start
    assert.equal(events.length, 1);
    assert.ok(events[0].listenedMs >= 50_000);
    assert.equal(tr.pending?.info.uri, "spotify:track:r");
    r = { now: r.now + 1000, progress: 2000 };
    r = play(tr, r.now, 10, r.progress);
    assert.ok(tr.preview(r.now)!.listenedMs >= 10_000);
  });

  it("midnight rollover: listening that crosses midnight keeps counting, and is attributed by end time", () => {
    const tr = new ListenTracker(() => {}, () => "s");
    const t0 = new Date(2026, 2, 10, 23, 59, 40).getTime();
    tr.start(info(), 0, true, t0);
    const r = play(tr, t0, 40, 0);
    const ev = tr.preview(r.now)!;
    assert.equal(ev.listenedMs, 40_000);
    assert.equal(toDayKey(ev.endTs), "2026-03-11");
  });

  it("sleep/wake: a huge observation gap never inflates listening time", () => {
    const tr = new ListenTracker(() => {}, () => "s");
    const t0 = new Date(2026, 2, 10, 22, 0, 0).getTime();
    tr.start(info(), 0, true, t0);
    const r = play(tr, t0, 10, 0);
    const wake = r.now + 8 * 3600_000;
    tr.progress(r.progress + 1000, wake, wake);
    assert.equal(tr.preview(wake)!.listenedMs, 10_000);
  });
});

/* ---- HistoryService: persisted + inflight + live, deduplicated ---- */
function fakeDb(initial: ListenEvent[] = [], putDelayMs = 0) {
  const rows = [...initial];
  const calls = { query: 0, put: 0 };
  return {
    rows, calls,
    supported: true,
    query: async (q: { from?: number; to?: number; accountHash?: string } = {}) => { calls.query++; return rows.filter((e) => (q.from === undefined || e.endTs >= q.from) && (q.to === undefined || e.startTs <= q.to) && (!q.accountHash || (e.accountHash ?? "default") === q.accountHash)); },
    earliest: async () => (rows.length ? Math.min(...rows.map((e) => e.startTs)) : null),
    put: async (evs: ListenEvent[]) => { calls.put++; if (putDelayMs) await new Promise((r) => setTimeout(r, putDelayMs)); rows.push(...evs); return evs.length; },
    getMeta: async () => null, rebuildAggregates: async () => 0, deleteBefore: async () => 0, existing: async () => new Set<string>(), storageStats: async () => ({}),
  };
}
function setup(db: ReturnType<typeof fakeDb>) {
  const platform: any = { events: new Emitter<any>(), snapshot: () => ({ track: null, isPaused: true }), progress: () => 0, duration: () => 200_000, accountIdentifier: () => "" };
  const store: any = { get: () => ({ historyEnabled: true, historyRetentionDays: 0 }), events: new Emitter<any>() };
  const svc = new HistoryService(platform, store, db as any);
  svc.init();
  return { svc, platform };
}
const ev = (id: string, ms: number, startTs: number, uri = "spotify:track:p"): ListenEvent => ({ id, uri, trackId: "p", title: "P", artists: [{ name: "Z", uri: "spotify:artist:z" }], album: "", albumUri: "", contextUri: "", durationMs: 200_000, sessionId: "s0", startTs, endTs: startTs + ms, listenedMs: ms, qualified: true, completed: false, skipped: false, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", accountHash: "default", dayKey: toDayKey(startTs + ms), schema: 2 });

describe("HistoryService live overlay", () => {
  it("listening time advances during playback, before the track is finalised, and never double counts", async () => {
    const base = Date.now();
    // "earlier today" must really be today: a fixed "one hour ago" lands on yesterday shortly after midnight
    const dayStart = new Date(base); dayStart.setHours(0, 0, 0, 0);
    const oldStart = Math.max(dayStart.getTime(), base - 3600_000 - 120_000);
    const db = fakeDb([ev("old@1", 60_000, oldStart)], 30);
    const { svc } = setup(db);
    const total = async () => (await svc.getAnalytics("today", { includeComparison: false })).overview.totalListenedMs;
    assert.equal(await total(), 60_000);
    const mono = (() => { let m = 1000; return () => (m += 1000); })();
    svc.tracker.start(info("spotify:track:live"), 0, true, base, 1000);
    let progress = 0, last = 1000;
    for (let i = 0; i < 20; i++) { progress += 1000; last = mono(); svc.tracker.progress(progress, base + i * 1000, last); }
    assert.equal(await total(), 60_000 + 20_000, "live seconds are included");
    for (let i = 0; i < 10; i++) { progress += 1000; last = mono(); svc.tracker.progress(progress, base + 20_000 + i * 1000, last); }
    assert.equal(await total(), 60_000 + 30_000, "and keep advancing");
    // finish: event goes to the in-flight bridge while the DB write is slow; total must not dip or double
    svc.tracker.finish("trackchange", base + 31_000);
    assert.equal(await total(), 60_000 + 30_000, "no dip while the write is in flight");
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(await total(), 60_000 + 30_000, "no double count once persisted");
    assert.equal(db.rows.length, 2);
  });

  it("matches a full recomputation of the same events", async () => {
    const base = new Date(); base.setHours(8, 0, 0, 0);
    const evs = Array.from({ length: 25 }, (_, i) => ev(`e${i}`, 40_000 + i * 1000, base.getTime() + i * 60_000, `spotify:track:${i % 7}`));
    const db = fakeDb(evs);
    const { svc } = setup(db);
    const live = await svc.getAnalytics("7d", { includeComparison: false });
    const win = resolveTimeRange("7d", Date.now(), undefined, await db.earliest());
    const full = computeAnalytics(evs, win, {});
    assert.equal(live.overview.totalListenedMs, full.overview.totalListenedMs);
    assert.equal(live.overview.qualifiedPlays, full.overview.qualifiedPlays);
    assert.equal(live.overview.uniqueTracks, full.overview.uniqueTracks);
    assert.deepEqual(live.topTracks.map((t) => t.id), full.topTracks.map((t) => t.id));
  });

  it("de-duplicates concurrent refreshes (one DB read) and caches repeated reads within the same second", async () => {
    const db = fakeDb([ev("c1", 50_000, Date.now() - 1000)]);
    const { svc } = setup(db);
    await Promise.all([1, 2, 3, 4, 5].map(() => svc.getAnalytics("30d", { includeComparison: false })));
    assert.equal(db.calls.query, 1);
    await svc.getAnalytics("30d", { includeComparison: false });
    assert.equal(db.calls.query, 1);
    assert.ok(svc.stats.cacheHits >= 1);
  });

  it("a finished listen invalidates exactly the cached windows (cache invalidation) and 'changed' fires", async () => {
    const db = fakeDb([ev("i1", 50_000, Date.now() - 5000)]);
    const { svc } = setup(db);
    let changed = 0;
    svc.events.on("changed", () => changed++);
    await svc.getAnalytics("today", { includeComparison: false });
    svc.tracker.start(info("spotify:track:n"), 0, true, Date.now(), 1000);
    let p = 0, m = 1000;
    for (let i = 0; i < 12; i++) { p += 1000; m += 1000; svc.tracker.progress(p, Date.now(), m); }
    svc.tracker.finish("trackchange", Date.now());
    assert.equal(changed, 1);
    const a = await svc.getAnalytics("today", { includeComparison: false });
    assert.equal(a.overview.totalListenedMs, 50_000 + 12_000);
  });

  it("account isolation: events of another account never enter the live view", async () => {
    const other = { ...ev("o1", 90_000, Date.now() - 2000), accountHash: "someone-else" };
    const db = fakeDb([ev("m1", 30_000, Date.now() - 4000), other]);
    const { svc } = setup(db);
    const a = await svc.getAnalytics("today", { includeComparison: false });
    assert.equal(a.overview.totalListenedMs, 30_000);
  });

  it("emits at most one 'live' notification per second while playing, none while paused", () => {
    const db = fakeDb();
    const { svc, platform } = setup(db);
    let live = 0;
    svc.events.on("live", () => live++);
    svc.tracker.start(info(), 0, false, Date.now(), 1);
    for (let i = 0; i < 30; i++) platform.events.emit("progress", i * 100);
    assert.equal(live, 0, "paused");
    svc.tracker.playState(true, 0, Date.now(), 2);
    for (let i = 0; i < 30; i++) platform.events.emit("progress", 3000 + i * 10);
    assert.equal(live, 1, "throttled to 1 Hz");
  });

  it("dispose removes subscriptions and ends the session", () => {
    const db = fakeDb();
    const { svc, platform } = setup(db);
    svc.dispose();
    assert.equal(platform.events.count(), 0);
  });
});

describe("live DOM helpers", () => {
  it("duration axis uses clean steps", () => {
    assert.equal(niceDurationMax(9_720_000), 3 * 60 * 60_000);
    assert.equal(niceDurationMax(1), 15 * 60_000);
    assert.equal(niceDurationMax(5 * 3600_000), 6 * 3600_000);
  });

  it("a Connect hand-off mid-track splits the listen by device: two events, tagged, no overlapping time", async () => {
    const base = Date.now() - 600_000;
    const db = fakeDb([], 0);
    const { svc } = setup(db);
    const info = { uri: "spotify:track:handoff", trackId: "handoff", title: "H", artists: [{ name: "Z", uri: "spotify:artist:z" }], album: "", albumUri: "", contextUri: "", durationMs: 200_000, kind: "music" as const };
    svc.tracker.start({ ...info, device: "local", deviceName: "PC" }, 0, true, base, 1000);
    for (let i = 1; i <= 20; i++) svc.tracker.progress(i * 1000, base + i * 1000, 1000 + i * 1000);
    svc.tracker.finish("devicechange", base + 20_000);
    svc.tracker.start({ ...info, device: "remote", deviceName: "Phone" }, 20_000, true, base + 20_000, 21_000);
    for (let i = 1; i <= 10; i++) svc.tracker.progress(20_000 + i * 1000, base + 20_000 + i * 1000, 21_000 + i * 1000);
    svc.tracker.finish("stopped", base + 30_000);
    await new Promise((r) => setTimeout(r, 30));
    const rows = db.rows.filter((r) => r.uri === "spotify:track:handoff");
    assert.equal(rows.length, 2, "one event per device");
    assert.deepEqual(rows.map((r) => r.device), ["local", "remote"]);
    assert.deepEqual(rows.map((r) => r.deviceName), ["PC", "Phone"]);
    assert.equal(rows.reduce((n, r) => n + r.listenedMs, 0), 30_000, "time is split, never counted twice");
    assert.ok(rows[0].endTs <= rows[1].startTs, "the two listens do not overlap");
  });
});
