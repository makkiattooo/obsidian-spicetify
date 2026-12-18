/**
 * Developer benchmark: builds a DISPOSABLE IndexedDB ("obsidian-bench-<time>", never the user's history), fills it with
 * synthetic events and measures cold/warm queries, incremental-update cost, memory, database size and main-thread
 * blocking (Long Tasks API). Exposed as window.__OBSIDIAN__.bench(n). Nothing is sent anywhere; the database is deleted.
 */
import { HistoryDB } from "./db.ts";
import { computeStreaks } from "./analytics.ts";
import { rankEntities } from "./aggregates.ts";
import { AnalyticsWorker } from "./workerClient.ts";
import { toDayKey, type ListenEvent } from "./tracker.ts";

const heapMb = (): number | null => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? Math.round(m.usedJSHeapSize / 1048576) : null;
};

export async function runBench(n: number, onLog: (s: string) => void = () => {}): Promise<Record<string, unknown>> {
  const name = `obsidian-bench-${Date.now()}`;
  const db = new HistoryDB(undefined, name);
  const worker = new AnalyticsWorker();
  const out: Record<string, unknown> = { events: n, db: name, workerAvailable: worker.available() };
  let longTasks = 0, longMs = 0, longMax = 0;
  const po = typeof PerformanceObserver !== "undefined" ? new PerformanceObserver((l) => { for (const e of l.getEntries()) { longTasks++; longMs += e.duration; longMax = Math.max(longMax, e.duration); } }) : null;
  try { po?.observe({ entryTypes: ["longtask"] }); } catch { /* unsupported */ }
  const now = Date.now();
  let seed = 99;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const mk = (i: number): ListenEvent => {
    const startTs = now - Math.floor(rnd() * 365 * 86_400_000);
    const t = Math.floor(rnd() * 8000), a = Math.floor(rnd() * 900), al = t % 1200, listened = 8_000 + Math.floor(rnd() * 200_000);
    return { id: `b${i}`, uri: `spotify:track:${t}`, trackId: String(t), title: `Track ${t}`, artists: [{ name: `Artist ${a}`, uri: `spotify:artist:${a}` }], album: `Album ${al}`, albumUri: `spotify:album:${al}`, contextUri: "", durationMs: 220_000, sessionId: `s${Math.floor(startTs / 1_800_000)}`, startTs, endTs: startTs + listened, listenedMs: listened, qualified: listened > 30_000, completed: rnd() > 0.5, skipped: rnd() > 0.85, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", accountHash: "bench", dayKey: toDayKey(startTs + listened), schema: 2 };
  };
  try {
    const heap0 = heapMb();
    const t0 = performance.now();
    const CHUNK = 20_000;
    for (let i = 0; i < n; i += CHUNK) {
      const evs = Array.from({ length: Math.min(CHUNK, n - i) }, (_, k) => mk(i + k));
      await db.put(evs, { batchSize: 2000 });
      if (i % 100_000 === 0) onLog(`inserted ${i + evs.length}/${n}`);
    }
    out.insertTotalMs = Math.round(performance.now() - t0);
    out.insertPerEventUs = Math.round(((performance.now() - t0) * 1000) / n);
    const stats = await db.storageStats();
    out.dbEstimatedMB = Math.round(stats.estimatedBytes / 1048576);
    out.dailyRows = stats.dailyAggregateCount;
    longTasks = 0; longMs = 0; longMax = 0;

    const timed = async <T>(f: () => Promise<T>): Promise<[number, T]> => { const s = performance.now(); const r = await f(); return [Math.round((performance.now() - s) * 10) / 10, r]; };
    // header stats: daily aggregates only
    const [hdr] = await timed(async () => { const rows = await db.queryDailyAggregates(undefined, undefined, "bench"); return computeStreaks([...new Set(rows.map((r) => r.dayKey))].sort(), toDayKey(now)); });
    out.headerStatsMs = hdr;
    // rankings from incremental entity aggregates (cold = first read, warm = repeat)
    const rank = async (days: number) => { const from = toDayKey(now - days * 86_400_000), to = toDayKey(now); const [ms, rows] = await timed(() => db.queryEntities("bench", from, to, "artist")); const [rms] = await timed(async () => rankEntities(rows, "artist", "listenedMs", 20)); return { readMs: ms, rankMs: rms, rows: rows.length }; };
    out.rankings30d_cold = await rank(30); out.rankings30d_warm = await rank(30); out.rankingsAll_cold = await rank(400); out.rankingsAll_warm = await rank(400);
    // the same all-time ranking, read and merged in the worker (what the dashboard actually does for big windows)
    if (worker.available()) {
      const rr = { dbName: name, account: "bench", kind: "artist" as const, fromDay: toDayKey(now - 400 * 86_400_000), toDay: toDayKey(now), limit: 20, extraRows: [] };
      const [c] = await timed(() => worker.rankings(rr).promise); const [wm] = await timed(() => worker.rankings(rr).promise);
      out.workerRankingsAll_cold_ms = c; out.workerRankingsAll_warm_ms = wm;
    }
    // full analytics for the all-time window in the worker (off the main thread)
    if (worker.available()) {
      const req = { dbName: name, account: "bench", preset: "all" as const, withPrev: false, extra: [], nowMs: now, earliest: now - 365 * 86_400_000 };
      const [cold] = await timed(() => worker.run(req).promise); const [warm] = await timed(() => worker.run(req).promise);
      out.workerAllCold_ms = cold; out.workerAllWarm_ms = warm;
      const [c30] = await timed(() => worker.run({ ...req, preset: "30d" }).promise); out.worker30dCold_ms = c30;
    }
    // incremental cost of ONE new event (events + daily + entity rows in one transaction)
    const [inc] = await timed(() => db.put([mk(n + 1)]));
    out.incrementalOneEventMs = inc;
    out.mainThreadLongTasks = { count: longTasks, totalMs: Math.round(longMs), maxMs: Math.round(longMax) };
    const heap1 = heapMb();
    out.mainHeapMB = { before: heap0, after: heap1 };
  } finally {
    po?.disconnect();
    worker.dispose();
    await db.destroy();
  }
  return out;
}
