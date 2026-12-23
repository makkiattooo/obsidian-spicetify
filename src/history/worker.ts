/**
 * Analytics Web Worker (bundled to a string by scripts/build.mjs and started from a Blob URL).
 * It opens the same IndexedDB itself, so raw events never cross the thread boundary: only the finished,
 * small FullAnalytics object comes back. Window event lists are cached here until the main thread says the
 * history changed ("invalidate"), which makes warm queries compute-only.
 */
import { HistoryDB } from "./db.ts";
import { computeAnalytics, previousWindow, resolveTimeRange, type AnalyticsFilter, type FullAnalytics, type TimeRangePreset } from "./analytics.ts";
import { rankEntities, type EntityAgg, type EntityKind } from "./aggregates.ts";
import type { RankedItem } from "./analytics.ts";
import { toDayKey, type ListenEvent } from "./tracker.ts";

interface Req {
  id: number;
  op: "analytics" | "rankings" | "invalidate" | "cancel";
  kind?: EntityKind;
  fromDay?: string;
  toDay?: string;
  limit?: number;
  extraRows?: EntityAgg[];
  dbName?: string;
  account?: string;
  preset?: TimeRangePreset;
  custom?: { from: number; to: number };
  sortBy?: "listenedMs" | "qualifiedPlays";
  withPrev?: boolean;
  extra?: ListenEvent[];
  nowMs?: number;
  filter?: AnalyticsFilter;
  earliest?: number | null;
  target?: number;
}

const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<Req>) => void) | null };
const cache = new Map<string, { events: ListenEvent[]; prev?: ListenEvent[]; tracks: Set<string>; artists: Set<string> }>();
const entityCache = new Map<string, EntityAgg[]>();
const cancelled = new Set<number>();
let db: HistoryDB | null = null;
let dbName = "";

async function rankings(r: Req): Promise<RankedItem[]> {
  if (!db || dbName !== r.dbName) { db = new HistoryDB(undefined, r.dbName); dbName = r.dbName ?? ""; cache.clear(); entityCache.clear(); }
  const key = `${r.account}:${r.kind}:${r.fromDay}:${r.toDay}`;
  let rows = entityCache.get(key);
  if (!rows) {
    rows = await db.queryEntities(r.account ?? "default", r.fromDay ?? "0000-00-00", r.toDay ?? "9999-99-99", r.kind ?? "artist");
    entityCache.set(key, rows);
    if (entityCache.size > 6) entityCache.delete(entityCache.keys().next().value as string);
  }
  if (cancelled.has(r.id)) throw new Error("cancelled");
  return rankEntities([...rows, ...(r.extraRows ?? [])], r.kind ?? "artist", r.sortBy ?? "listenedMs", r.limit ?? 50);
}

async function analytics(r: Req): Promise<FullAnalytics> {
  if (!db || dbName !== r.dbName) { db = new HistoryDB(undefined, r.dbName); dbName = r.dbName ?? ""; cache.clear(); }
  const win = resolveTimeRange(r.preset ?? "30d", r.nowMs ?? Date.now(), r.custom, r.earliest ?? null);
  const key = `${r.account}:${win.from}:${win.to}:${r.withPrev}`;
  let base = cache.get(key);
  if (!base) {
    const events = await db.query({ from: win.from, to: win.to, accountHash: r.account });
    let prev: ListenEvent[] | undefined;
    if (r.withPrev) { const p = previousWindow(win, r.nowMs); if (p) prev = await db.query({ from: p.from, to: p.to, accountHash: r.account }); }
    const day = toDayKey(win.from), acct = r.account ?? "default";
    const [tracks, artists] = await Promise.all([db.entityIdsBefore(acct, "track", day), db.entityIdsBefore(acct, "artist", day)]);
    base = { events, prev, tracks, artists };
    cache.set(key, base);
    if (cache.size > 8) cache.delete(cache.keys().next().value as string);
  }
  if (cancelled.has(r.id)) throw new Error("cancelled");
  const merged = new Map<string, ListenEvent>();
  for (const e of base.events) merged.set(e.id, e);
  for (const e of r.extra ?? []) if (e.endTs >= win.from && e.startTs <= win.to) merged.set(e.id, e);
  return computeAnalytics([...merged.values()], win, { previousEvents: base.prev, sortBy: r.sortBy, filter: r.filter, nowMs: r.nowMs, earliest: r.earliest, priorTrackUris: base.tracks, priorArtistNames: base.artists });
}

ctx.onmessage = async (ev) => {
  const r = ev.data;
  if (r.op === "invalidate") { cache.clear(); entityCache.clear(); return; }
  if (r.op === "cancel") { if (r.target !== undefined) cancelled.add(r.target); return; }
  const t0 = performance.now();
  try {
    const data = r.op === "rankings" ? await rankings(r) : await analytics(r);
    ctx.postMessage({ id: r.id, ok: true, data, ms: Math.round((performance.now() - t0) * 10) / 10 });
  } catch (err) {
    ctx.postMessage({ id: r.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  } finally { cancelled.delete(r.id); }
};
