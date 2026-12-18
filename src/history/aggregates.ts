/**
 * Incremental per-day entity aggregates (track / artist / album) kept in IndexedDB store "entity_agg".
 * They answer "top N for a long window" by reading (window days x entities) rows instead of every raw event, and are
 * updated in the same transaction that stores a new event, so they never need a full scan to stay current.
 * Keys and ranking rules mirror computeAnalytics (track = uri, artist = lower-case name, album = albumUri), and
 * tests assert that fast rankings equal the full recomputation.
 */
import type { RankedItem } from "./analytics.ts";
import { isQualifiedPlay, type ListenEvent } from "./tracker.ts";

export type EntityKind = "track" | "artist" | "album";

export interface EntityAgg {
  key: string; // `${accountHash}|${kind}|${dayKey}|${id}` (kind before day: one contiguous key range per kind and window)
  accountHash: string;
  dayKey: string;
  kind: EntityKind;
  id: string;
  name: string;
  subtitle: string;
  uri: string;
  listenedMs: number;
  qualifiedPlays: number;
  events: number;
  skips: number;
  completions: number;
  firstPlayed: number;
  lastPlayed: number;
}

export const entityKey = (acct: string, day: string, kind: EntityKind, id: string): string => `${acct}|${kind}|${day}|${id}`;
/** Key range covering every entity row of one kind for an account between two day keys (inclusive). */
export const entityRange = (acct: string, kind: EntityKind, fromDay: string, toDay: string): [string, string] => [`${acct}|${kind}|${fromDay}|`, `${acct}|${kind}|${toDay}|\uffff`];

function fold(map: Map<string, EntityAgg>, acct: string, day: string, kind: EntityKind, id: string, base: Pick<EntityAgg, "name" | "subtitle" | "uri">, e: ListenEvent, qual: boolean): void {
  const key = entityKey(acct, day, kind, id);
  let a = map.get(key);
  if (!a) {
    a = { key, accountHash: acct, dayKey: day, kind, id, ...base, listenedMs: 0, qualifiedPlays: 0, events: 0, skips: 0, completions: 0, firstPlayed: e.endTs, lastPlayed: e.endTs };
    map.set(key, a);
  }
  a.listenedMs += e.listenedMs;
  if (qual) a.qualifiedPlays++;
  a.events++;
  if (e.skipped) a.skips++;
  if (e.completed) a.completions++;
  a.firstPlayed = Math.min(a.firstPlayed, e.endTs);
  a.lastPlayed = Math.max(a.lastPlayed, e.endTs);
  if (!a.uri && base.uri) a.uri = base.uri;
}

/** Folds one event into a (possibly pre-loaded) row map. Returns the same map. */
export function applyEventToEntities(map: Map<string, EntityAgg>, e: ListenEvent, acct: string, day: string): Map<string, EntityAgg> {
  const qual = e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs);
  const primary = e.artists[0]?.name || "Unknown";
  fold(map, acct, day, "track", e.uri || `${e.title}::${primary}`, { name: e.title, subtitle: e.artists.map((a) => a.name).join(", "), uri: e.uri }, e, qual);
  for (const a of e.artists.length ? e.artists : [{ name: "Unknown Artist", uri: "" }]) fold(map, acct, day, "artist", a.name.toLowerCase(), { name: a.name, subtitle: "", uri: a.uri }, e, qual);
  if (e.album) fold(map, acct, day, "album", e.albumUri || `${e.album}::${primary}`, { name: e.album, subtitle: primary, uri: e.albumUri }, e, qual);
  return map;
}

/** Merges per-day rows of ONE kind into ranked items (sums across days), exactly like the full computation. */
export function rankEntities(rows: Iterable<EntityAgg>, kind: EntityKind, sortBy: "listenedMs" | "qualifiedPlays" = "listenedMs", limit = 50): RankedItem[] {
  const m = new Map<string, RankedItem>();
  for (const r of rows) {
    if (r.kind !== kind) continue;
    const cur = m.get(r.id);
    if (!cur) {
      m.set(r.id, { id: r.id, name: r.name, subtitle: r.subtitle, uri: r.uri, listenedMs: r.listenedMs, qualifiedPlays: r.qualifiedPlays, totalEvents: r.events, skips: r.skips, completions: r.completions, firstPlayed: r.firstPlayed, lastPlayed: r.lastPlayed });
    } else {
      cur.listenedMs += r.listenedMs; cur.qualifiedPlays += r.qualifiedPlays; cur.totalEvents += r.events; cur.skips += r.skips; cur.completions += r.completions;
      cur.firstPlayed = Math.min(cur.firstPlayed, r.firstPlayed); cur.lastPlayed = Math.max(cur.lastPlayed, r.lastPlayed);
      if (!cur.uri && r.uri) cur.uri = r.uri;
    }
  }
  const sorter = (a: RankedItem, b: RankedItem) => (sortBy === "qualifiedPlays" ? b.qualifiedPlays - a.qualifiedPlays || b.listenedMs - a.listenedMs : b.listenedMs - a.listenedMs);
  return [...m.values()].sort(sorter).slice(0, limit);
}
