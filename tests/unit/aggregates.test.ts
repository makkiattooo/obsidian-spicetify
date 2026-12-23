import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Emitter } from "../../src/core/lifecycle.ts";
import { HistoryService } from "../../src/history/service.ts";
import { computeAnalytics, computeStreaks, resolveTimeRange } from "../../src/history/analytics.ts";
import { applyEventToEntities, rankEntities, type EntityAgg } from "../../src/history/aggregates.ts";
import { toDayKey, type ListenEvent } from "../../src/history/tracker.ts";

function synth(n: number, nowMs: number, seed = 7): ListenEvent[] {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out: ListenEvent[] = [];
  for (let i = 0; i < n; i++) {
    const startTs = nowMs - Math.floor(rnd() * 120 * 86_400_000);
    const t = Math.floor(rnd() * 60), a = Math.floor(rnd() * 15), al = t % 20, listened = 8_000 + Math.floor(rnd() * 200_000);
    out.push({ id: `e${i}`, uri: `spotify:track:${t}`, trackId: String(t), title: `T${t}`, artists: [{ name: `Artist ${a}`, uri: `spotify:artist:${a}` }], album: `Album ${al}`, albumUri: `spotify:album:${al}`, contextUri: "", durationMs: 220_000, sessionId: `s${Math.floor(startTs / 1_800_000)}`, startTs, endTs: startTs + listened, listenedMs: listened, qualified: listened > 30_000, completed: rnd() > 0.5, skipped: rnd() > 0.85, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", accountHash: "default", dayKey: toDayKey(startTs + listened), schema: 2 });
  }
  return out;
}

/** In-memory stand-in for HistoryDB that maintains the same incremental aggregates. */
function memDb(events: ListenEvent[] = []) {
  const rows = [...events];
  const entities = new Map<string, EntityAgg>();
  const daily = new Map<string, { accountHash: string; dayKey: string; totalEvents: number }>();
  const fold = (e: ListenEvent) => {
    applyEventToEntities(entities, e, e.accountHash || "default", e.dayKey!);
    const k = `${e.accountHash || "default"}:${e.dayKey}`;
    const d = daily.get(k) ?? { accountHash: e.accountHash || "default", dayKey: e.dayKey!, totalEvents: 0 };
    d.totalEvents++; daily.set(k, d);
  };
  events.forEach(fold);
  const calls = { query: 0, entities: 0, daily: 0 };
  return {
    rows, calls, supported: true,
    entityIdsBefore: async (acct: string, kind: string, day: string) => new Set([...entities.values()].filter((e) => e.accountHash === acct && e.kind === kind && e.dayKey < day).map((e) => e.id)),
    query: async (q: { from?: number; to?: number; accountHash?: string } = {}) => { calls.query++; return rows.filter((e) => (q.from === undefined || e.endTs >= q.from) && (q.to === undefined || e.startTs <= q.to) && (!q.accountHash || (e.accountHash ?? "default") === q.accountHash)); },
    queryDailyAggregates: async (from?: string, to?: string) => { calls.daily++; return [...daily.values()].filter((d) => (!from || d.dayKey >= from) && (!to || d.dayKey <= to)); },
    queryEntities: async (acct: string, from: string, to: string, kind?: string) => { calls.entities++; return [...entities.values()].filter((r) => r.accountHash === acct && r.dayKey >= from && r.dayKey <= to && (!kind || r.kind === kind)); },
    earliest: async () => (rows.length ? Math.min(...rows.map((e) => e.startTs)) : null),
    put: async (evs: ListenEvent[]) => { rows.push(...evs); evs.forEach(fold); return evs.length; },
    getMeta: async () => null, rebuildAggregates: async () => 0, deleteBefore: async () => 0, existing: async () => new Set<string>(),
  };
}
function svcOf(db: ReturnType<typeof memDb>) {
  const platform: any = { events: new Emitter<any>(), snapshot: () => ({ track: null, isPaused: true }), progress: () => 0, duration: () => 200_000, accountIdentifier: () => "" };
  const store: any = { get: () => ({ historyEnabled: true, historyRetentionDays: 0 }), events: new Emitter<any>() };
  const svc = new HistoryService(platform, store, db as any);
  svc.init();
  return svc;
}

describe("incremental entity aggregates", () => {
  it("per-day entity rows give exactly the same rankings as a full recomputation (tracks, artists, albums, both sort orders)", () => {
    const now = Date.now();
    const evs = synth(4000, now);
    const entities = new Map<string, EntityAgg>();
    for (const e of evs) applyEventToEntities(entities, e, "default", e.dayKey!);
    const win = resolveTimeRange("all", now, undefined, Math.min(...evs.map((e) => e.startTs)));
    for (const sortBy of ["listenedMs", "qualifiedPlays"] as const) {
      const full = computeAnalytics(evs, win, { sortBy });
      for (const [kind, ref] of [["track", full.topTracks], ["artist", full.topArtists], ["album", full.topAlbums]] as const) {
        const fast = rankEntities(entities.values(), kind, sortBy, 25);
        assert.deepEqual(fast.map((x) => [x.id, x.listenedMs, x.qualifiedPlays, x.totalEvents]), ref.slice(0, 25).map((x) => [x.id, x.listenedMs, x.qualifiedPlays, x.totalEvents]), `${kind}/${sortBy}`);
      }
    }
  });

  it("incremental updates (event by event) equal a one-shot build", () => {
    const evs = synth(500, Date.now());
    const a = new Map<string, EntityAgg>(), b = new Map<string, EntityAgg>();
    for (const e of evs) applyEventToEntities(a, e, "default", e.dayKey!);
    for (const half of [evs.slice(0, 250), evs.slice(250)]) for (const e of half) applyEventToEntities(b, e, "default", e.dayKey!);
    assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
  });

  it("large windows use the entity aggregates (no raw-event scan) and the live session still advances the ranking", async () => {
    const now = Date.now();
    const db = memDb(synth(3000, now));
    const svc = svcOf(db);
    HistoryService.FAST_PATH_EVENTS = 100;
    try {
      const top = await svc.getRankings("30d", "artist", "listenedMs", 5);
      assert.equal(db.calls.query, 0, "no raw events were read");
      assert.ok(db.calls.entities >= 1 && top.length === 5);
      const exactTop = computeAnalytics((await db.query({ from: resolveTimeRange("30d", now).from })) as ListenEvent[], resolveTimeRange("30d", now), {}).topArtists.slice(0, 5);
      assert.deepEqual(top.map((x) => [x.id, x.listenedMs]), exactTop.map((x) => [x.id, x.listenedMs]));
      // live: a brand-new artist listened to for a minute enters the ranking without any persisted write
      svc.tracker.start({ uri: "spotify:track:live", trackId: "live", title: "Live", artists: [{ name: "Brand New Artist", uri: "spotify:artist:new" }], album: "L", albumUri: "spotify:album:l", contextUri: "", durationMs: 400_000, kind: "music" }, 0, true, now, 1000);
      let p = 0, m = 1000;
      for (let i = 0; i < 90; i++) { p += 1000; m += 1000; svc.tracker.progress(p, now + i * 1000, m); }
      const withLive = await svc.getRankings("30d", "artist", "listenedMs", 5000);
      assert.equal(withLive.find((x) => x.name === "Brand New Artist")?.listenedMs, 90_000);
    } finally { HistoryService.FAST_PATH_EVENTS = 5000; }
  });

  it("small windows keep the exact path (identical numbers across modules)", async () => {
    const now = Date.now();
    const db = memDb(synth(60, now));
    const svc = svcOf(db);
    const r = await svc.getRankings("30d", "track", "listenedMs", 3);
    assert.ok(db.calls.query >= 1 && r.length === 3);
  });

  it("header stats come from daily aggregates only and match the full streak computation", async () => {
    const now = Date.now();
    const evs = synth(800, now, 11);
    const db = memDb(evs);
    const svc = svcOf(db);
    const hs = await svc.getHeaderStats();
    assert.equal(db.calls.query, 0, "no raw event scan");
    const ref = computeStreaks([...new Set(evs.map((e) => e.dayKey!))].sort(), toDayKey(now));
    assert.equal(hs.currentStreak, ref.current);
    assert.equal(hs.longestStreak, ref.longest?.days ?? 0);
    assert.equal(hs.hasHistory, true);
  });
});
