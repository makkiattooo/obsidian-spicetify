/** Track rows of a page: pure sorting, filtering and summaries (unit tested, no DOM). */
import type { Track } from "../platform/track.ts";

export interface Row extends Track {
  /** Position in Spotify's own order. */
  index: number;
  addedAt: number | null;
  addedBy: string;
  year: number | null;
  explicit: boolean;
  playable: boolean;
  video: boolean;
  /** Worldwide play count, only where Spotify gives one (albums, popular tracks). */
  playcount: number | null;
  disc: number;
  no: number;
}
export interface RowStats { plays: number; lastPlayed: number | null; listenedMs: number; skips: number }
export type Stats = ReadonlyMap<string, RowStats>;

export const SORT_KEYS = ["custom", "title", "artist", "album", "added", "duration", "year", "playcount", "plays", "lastPlayed", "rediscover"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort { key: SortKey; desc: boolean }
export const DEFAULT_SORT: Sort = { key: "custom", desc: false };
/** Direction a column starts with: names from A, numbers and dates from the largest. */
export const startsDesc = (k: SortKey): boolean => ["added", "duration", "year", "playcount", "plays", "lastPlayed"].includes(k);

export const FLAGS = ["liked", "unplayed", "played", "duplicates", "explicit", "video", "unavailable"] as const;
export type Flag = (typeof FLAGS)[number];
export interface Filter { text: string; artists: string[]; flags: Flag[] }
export const NO_FILTER: Filter = { text: "", artists: [], flags: [] };
export const isFiltered = (f: Filter): boolean => !!f.text.trim() || f.artists.length > 0 || f.flags.length > 0;

export const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").toLowerCase();
/** The same recording under another label. Live takes, remixes and acoustic versions are different recordings, so their names stay. */
const SAME = "(?!.*\\b(?:live|mix|remix|acoustic|demo)\\b)[^()\\[\\]]*\\bremaster(?:ed)?\\b[^()\\[\\]]*|(?:album|original|single|explicit|clean) version|mono|stereo|explicit";
const RELABEL = new RegExp(`\\s*(?:[([](?:${SAME})[)\\]]|\\s-\\s(?:${SAME}))\\s*$`);
const plainTitle = (s: string): string => fold(s).replace(RELABEL, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Indexes of rows that repeat: the same track, or the same title by the same first artist. */
export function duplicateIndexes(rows: readonly Row[]): Set<number> {
  const groups = new Map<string, number[]>();
  const push = (k: string, i: number) => { const g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]); };
  for (const r of rows) {
    push(r.uri, r.index);
    const title = plainTitle(r.title);
    if (title) push(`${title}|${fold(r.artists[0]?.name ?? "")}`, r.index);
  }
  const out = new Set<number>();
  for (const g of groups.values()) if (g.length > 1) for (const i of g) out.add(i);
  return out;
}

export function filterRows(rows: readonly Row[], f: Filter, stats: Stats, liked: (uri: string) => boolean | null): Row[] {
  if (!isFiltered(f)) return rows.slice();
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  const artists = new Set(f.artists);
  const dups = f.flags.includes("duplicates") ? duplicateIndexes(rows) : null;
  return rows.filter((r) => {
    if (artists.size && !r.artists.some((a) => artists.has(a.name))) return false;
    if (words.length) {
      const hay = fold(`${r.title} ${r.artists.map((a) => a.name).join(" ")} ${r.album}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return f.flags.every((k) => {
      const plays = stats.get(r.uri)?.plays ?? 0;
      switch (k) {
        case "liked": return liked(r.uri) === true;
        case "unplayed": return plays === 0;
        case "played": return plays > 0;
        case "duplicates": return dups!.has(r.index);
        case "explicit": return r.explicit;
        case "video": return r.video;
        case "unavailable": return !r.playable;
      }
    });
  });
}

/** Stable: equal values keep Spotify's order. Missing values always go last, in both directions. */
export function sortRows(rows: readonly Row[], s: Sort, stats: Stats, now = Date.now()): Row[] {
  if (s.key === "custom") return s.desc ? rows.slice().reverse() : rows.slice();
  const coll = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  const text = (r: Row): string => (s.key === "title" ? r.title : s.key === "artist" ? r.artists[0]?.name ?? "" : r.album);
  const num = (r: Row): number | null => {
    const st = stats.get(r.uri);
    switch (s.key) {
      case "added": return r.addedAt;
      case "duration": return r.durationMs || null;
      case "year": return r.year;
      case "playcount": return r.playcount;
      case "plays": return st?.plays ?? 0;
      case "lastPlayed": return st?.lastPlayed ?? null;
      default: return null;
    }
  };
  const dir = s.desc ? -1 : 1;
  if (s.key === "rediscover") {
    // Tracks you liked listening to but have not heard for the longest time; never-played ones follow.
    const score = new Map(rows.map((r) => { const st = stats.get(r.uri); return [r.index, st?.plays && st.lastPlayed ? Math.log2(1 + st.plays) * Math.min(365, (now - st.lastPlayed) / 86_400_000) : -1]; }));
    return rows.slice().sort((a, b) => dir * (score.get(b.index)! - score.get(a.index)!) || a.index - b.index);
  }
  if (s.key === "title" || s.key === "artist" || s.key === "album") {
    return rows.slice().sort((a, b) => {
      const x = text(a), y = text(b);
      if (!x || !y) return x ? -1 : y ? 1 : a.index - b.index;
      return dir * coll.compare(x, y) || (s.key === "artist" ? coll.compare(a.album, b.album) || a.disc - b.disc || a.no - b.no : 0) || a.index - b.index;
    });
  }
  return rows.slice().sort((a, b) => {
    const x = num(a), y = num(b);
    if (x === null || y === null) return x !== null ? -1 : y !== null ? 1 : a.index - b.index;
    return dir * (x - y) || a.index - b.index;
  });
}

export interface Share { name: string; uri: string; count: number; ms: number }
export interface Summary {
  tracks: number; totalMs: number; artists: Share[]; albums: number; decades: { from: number; count: number }[]; withYear: number;
  heard: number; plays: number; listenedMs: number; duplicates: number; unavailable: number; newest: number | null; oldest: number | null;
}

export function summarize(rows: readonly Row[], stats: Stats): Summary {
  const artists = new Map<string, Share>(), albums = new Set<string>(), decades = new Map<number, number>();
  const s: Summary = { tracks: rows.length, totalMs: 0, artists: [], albums: 0, decades: [], withYear: 0, heard: 0, plays: 0, listenedMs: 0, duplicates: duplicateIndexes(rows).size, unavailable: 0, newest: null, oldest: null };
  const seen = new Set<string>();
  for (const r of rows) {
    s.totalMs += r.durationMs;
    if (!r.playable) s.unavailable++;
    if (r.albumUri || r.album) albums.add(r.albumUri || r.album);
    if (r.year) { s.withYear++; const d = Math.floor(r.year / 10) * 10; decades.set(d, (decades.get(d) ?? 0) + 1); }
    if (r.addedAt) { s.newest = Math.max(s.newest ?? 0, r.addedAt); s.oldest = Math.min(s.oldest ?? Infinity, r.addedAt); }
    for (const a of r.artists) {
      const e = artists.get(a.name) ?? { name: a.name, uri: a.uri, count: 0, ms: 0 };
      e.count++; e.ms += r.durationMs;
      artists.set(a.name, e);
    }
    // a repeated track must not count its listens twice
    const st = seen.has(r.uri) ? undefined : stats.get(r.uri);
    seen.add(r.uri);
    if (st && st.plays > 0) { s.heard++; s.plays += st.plays; s.listenedMs += st.listenedMs; }
  }
  s.artists = [...artists.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  s.albums = albums.size;
  s.decades = [...decades].map(([from, count]) => ({ from, count })).sort((a, b) => a.from - b.from);
  return s;
}
