/**
 * Pure aggregation over listening events. One linear pass builds every
 * metric so the analytics view never re-scans data per widget.
 */
import { dayKey, startOfDay } from "../core/format.ts";
import type { ListenEvent } from "../history/tracker.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "90d" | "month" | "prevMonth" | "year" | "all" | "custom";

export function resolveRange(key: RangeKey, now: number, custom?: { from: number; to: number }): { from: number; to: number } {
  const sod = startOfDay(now);
  const d = new Date(now);
  switch (key) {
    case "today":
      return { from: sod, to: now };
    case "yesterday":
      return { from: startOfDay(sod - 1), to: sod - 1 };
    case "7d":
      return { from: startOfDay(now - 6 * 86_400_000), to: now };
    case "30d":
      return { from: startOfDay(now - 29 * 86_400_000), to: now };
    case "90d":
      return { from: startOfDay(now - 89 * 86_400_000), to: now };
    case "month":
      return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: now };
    case "prevMonth":
      return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), to: new Date(d.getFullYear(), d.getMonth(), 1).getTime() - 1 };
    case "year":
      return { from: new Date(d.getFullYear(), 0, 1).getTime(), to: now };
    case "custom":
      return custom ?? { from: 0, to: now };
    default:
      return { from: 0, to: now };
  }
}

export interface TopItem {
  key: string;
  label: string;
  sub: string;
  ms: number;
  plays: number;
}

export interface Aggregate {
  totalMs: number;
  starts: number;
  completed: number;
  partial: number;
  skips: number;
  replays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  sessions: number;
  avgSessionMs: number;
  longestSessionMs: number;
  completionRate: number;
  skipRate: number;
  repeatRate: number;
  diversity: number; // normalized Shannon entropy of artist listening time, 0..1
  byDay: Map<string, number>; // dayKey → ms
  byHour: number[]; // 24
  byWeekday: number[]; // 7 (0 = Monday)
  topArtists: TopItem[];
  topTracks: TopItem[];
  topAlbums: TopItem[];
  peakHour: number | null;
  peakWeekday: number | null;
  newArtists: number; // first observed inside range
  observedEvents: number;
  importedEvents: number;
}

/**
 * @param events events inside the range
 * @param priorArtists artist keys seen before range start (for "newly observed")
 */
export function aggregate(events: readonly ListenEvent[], priorArtists: Set<string> = new Set(), topN = 10): Aggregate {
  let totalMs = 0, completed = 0, skips = 0, replays = 0, observed = 0, imported = 0;
  const byDay = new Map<string, number>();
  const byHour = new Array(24).fill(0);
  const byWeekday = new Array(7).fill(0);
  const tracks = new Map<string, TopItem>();
  const artists = new Map<string, TopItem>();
  const albums = new Map<string, TopItem>();
  const sessions = new Map<string, { start: number; end: number }>();
  const add = (m: Map<string, TopItem>, key: string, label: string, sub: string, ms: number) => {
    const it = m.get(key);
    if (it) {
      it.ms += ms;
      it.plays++;
    } else m.set(key, { key, label, sub, ms, plays: 1 });
  };
  for (const e of events) {
    const ms = Math.max(0, e.listenedMs);
    totalMs += ms;
    if (e.completed) completed++;
    if (e.skipped) skips++;
    if (e.replay) replays++;
    if (e.source === "imported") imported++;
    else observed++;
    const ts = e.endTs;
    const dk = dayKey(ts);
    byDay.set(dk, (byDay.get(dk) ?? 0) + ms);
    const dt = new Date(ts);
    byHour[dt.getHours()] += ms;
    byWeekday[(dt.getDay() + 6) % 7] += ms;
    const primary = e.artists[0];
    add(tracks, e.uri, e.title || e.uri, e.artists.map((a) => a.name).join(", "), ms);
    for (const a of e.artists) add(artists, a.uri || a.name, a.name, "", ms);
    if (e.album) add(albums, e.albumUri || `${e.album}|${primary?.name ?? ""}`, e.album, primary?.name ?? "", ms);
    const s = sessions.get(e.sessionId);
    if (s) {
      s.start = Math.min(s.start, e.startTs);
      s.end = Math.max(s.end, e.endTs);
    } else sessions.set(e.sessionId, { start: e.startTs, end: e.endTs });
  }
  const starts = events.length;
  const sessionLens = [...sessions.values()].map((s) => s.end - s.start);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const artistMs = [...artists.values()].map((a) => a.ms);
  const totalArtistMs = sum(artistMs);
  let entropy = 0;
  for (const m of artistMs) if (m > 0 && totalArtistMs > 0) entropy -= (m / totalArtistMs) * Math.log(m / totalArtistMs);
  const diversity = artistMs.length > 1 ? entropy / Math.log(artistMs.length) : 0;
  const top = (m: Map<string, TopItem>) => [...m.values()].sort((a, b) => b.ms - a.ms || b.plays - a.plays).slice(0, topN);
  const argmax = (a: number[]) => (a.some((v) => v > 0) ? a.indexOf(Math.max(...a)) : null);
  let newArtists = 0;
  for (const k of artists.keys()) if (!priorArtists.has(k)) newArtists++;
  return {
    totalMs,
    starts,
    completed,
    partial: starts - completed - skips,
    skips,
    replays,
    uniqueTracks: tracks.size,
    uniqueArtists: artists.size,
    uniqueAlbums: albums.size,
    sessions: sessions.size,
    avgSessionMs: sessionLens.length ? sum(sessionLens) / sessionLens.length : 0,
    longestSessionMs: sessionLens.length ? Math.max(...sessionLens) : 0,
    completionRate: starts ? completed / starts : NaN,
    skipRate: starts ? skips / starts : NaN,
    repeatRate: starts ? replays / starts : NaN,
    diversity,
    byDay,
    byHour,
    byWeekday,
    topArtists: top(artists),
    topTracks: top(tracks),
    topAlbums: top(albums),
    peakHour: argmax(byHour),
    peakWeekday: argmax(byWeekday),
    newArtists,
    observedEvents: observed,
    importedEvents: imported,
  };
}

/** Per-track signals for shuffle scoring and track insights. */
export function trackSignals(events: readonly ListenEvent[]): Map<string, TrackSignals & { firstPlayed: number }> {
  const m = new Map<string, TrackSignals & { firstPlayed: number }>();
  for (const e of events) {
    let s = m.get(e.uri);
    if (!s) m.set(e.uri, (s = { plays: 0, completed: 0, skips: 0, listenedMs: 0, lastPlayed: null, firstPlayed: e.endTs }));
    s.plays++;
    if (e.completed) s.completed++;
    if (e.skipped) s.skips++;
    s.listenedMs += e.listenedMs;
    s.lastPlayed = Math.max(s.lastPlayed ?? 0, e.endTs);
    s.firstPlayed = Math.min(s.firstPlayed, e.endTs);
  }
  return m;
}

/** Bucket daily totals into ISO-week or month series for trend charts. */
export function series(byDay: Map<string, number>, from: number, to: number, unit: "day" | "week" | "month"): { label: string; ms: number; ts: number }[] {
  const out: { label: string; ms: number; ts: number }[] = [];
  const idx = new Map<string, number>();
  for (let t = startOfDay(from); t <= to; t += 86_400_000) {
    const d = new Date(t);
    let key: string;
    let ts: number;
    if (unit === "day") {
      key = dayKey(t);
      ts = t;
    } else if (unit === "week") {
      const monday = startOfDay(t - ((d.getDay() + 6) % 7) * 86_400_000);
      key = dayKey(monday);
      ts = monday;
    } else {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      ts = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    }
    if (!idx.has(key)) {
      idx.set(key, out.length);
      out.push({ label: key, ms: 0, ts });
    }
    out[idx.get(key)!].ms += byDay.get(dayKey(t)) ?? 0;
    if (out.length > 800) break;
  }
  return out;
}

/** CSV with RFC 4180 quoting; formula-injection-safe (prefix =,+,-,@ with '). */
export function toCSV(events: readonly ListenEvent[]): string {
  const cols = ["endTs", "startTs", "uri", "title", "artists", "album", "listenedMs", "durationMs", "completed", "skipped", "source", "contextUri"] as const;
  const esc = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = events.map((e) =>
    [new Date(e.endTs).toISOString(), new Date(e.startTs).toISOString(), e.uri, e.title, e.artists.map((a) => a.name).join("; "), e.album, e.listenedMs, e.durationMs, e.completed, e.skipped, e.source, e.contextUri].map(esc).join(","),
  );
  return [cols.join(","), ...rows].join("\r\n");
}
