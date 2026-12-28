/**
 * What Radar keeps on this computer: the last answer per artist (cache) and what it has seen (snapshot and changes).
 * Both are bounded, and both live in storage that is read only when Radar opens.
 */
import type { KV } from "../state/store.ts";
import { detect, record, type Observation } from "./changes.ts";
import type { RadarChange, RadarOverview, RadarSnapshot } from "./types.ts";

const CACHE = "obsidian:radar:cache:v1", SEEN = "obsidian:radar:seen:v1";
const MAX_CACHED = 8, MAX_CACHE_CHARS = 500_000, MAX_ARTISTS = 40, MAX_SEEN_CHARS = 700_000;

export interface Cached { uri: string; locale: string; at: number; data: RadarOverview }
export interface Seen { uri: string; at: number; snapshot: RadarSnapshot; events: RadarChange[] }

export class RadarStore {
  private kv: KV;
  constructor(kv: KV) { this.kv = kv; }

  private read<T>(key: string): T[] {
    try { const v = JSON.parse(this.kv.get(key) ?? "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.uri === "string") : []; }
    catch { return []; }
  }
  /** Newest first; the oldest are dropped until count and size fit. */
  private write<T>(key: string, list: T[], max: number, chars: number): void {
    let l = list.slice(0, max), json = JSON.stringify(l);
    while (json.length > chars && l.length > 1) { l = l.slice(0, -1); json = JSON.stringify(l); }
    try { this.kv.set(key, json); } catch { /* storage full: Radar works without it */ }
  }

  cached(uri: string, locale: string): Cached | null {
    const c = this.read<Cached>(CACHE).find((x) => x.uri === uri && x.locale === locale);
    return c?.data?.uri && Array.isArray(c.data.releases) ? c : null;
  }
  cache(entry: Cached): void {
    this.write(CACHE, [entry, ...this.read<Cached>(CACHE).filter((x) => x.uri !== entry.uri)], MAX_CACHED, MAX_CACHE_CHARS);
  }
  clearCache(): void { this.kv.remove(CACHE); }

  seen(uri: string): Seen | null {
    const s = this.read<Seen>(SEEN).find((x) => x.uri === uri);
    return s?.snapshot?.releases && Array.isArray(s.events) ? s : null;
  }
  /** Compares a real read with what was seen before and stores both. Returns how many changes are new. */
  observe(uri: string, obs: Observation, now: number): number {
    const all = this.read<Seen>(SEEN), had = this.seen(uri);
    const { snapshot, found } = detect(had?.snapshot ?? null, obs, now);
    const { events, fresh } = record(had?.events ?? [], found, uri, now);
    this.write(SEEN, [{ uri, at: now, snapshot, events }, ...all.filter((x) => x.uri !== uri)], MAX_ARTISTS, MAX_SEEN_CHARS);
    return fresh;
  }
  markRead(uri: string): void {
    this.write(SEEN, this.read<Seen>(SEEN).map((s) => (s.uri === uri ? { ...s, events: s.events.map((e) => ({ ...e, read: true })) } : s)), MAX_ARTISTS, MAX_SEEN_CHARS);
  }
}
