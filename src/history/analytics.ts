/**
 * Pure local listening analytics engine.
 *
 * - Timezone & DST safe: uses local calendar Date(y, m, d) boundaries rather than naive 86,400,000 ms steps.
 * - Distinguishes observed vs imported duration, qualified plays, completed plays, skips, and raw events.
 * - Avoids misleading percentage changes when the previous period has zero or insufficient data.
 */
import { isQualifiedPlay, toDayKey, type ListenEvent } from "./tracker.ts";

export type TimeRangePreset =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "thisMonth"
  | "thisYear"
  | "prevYear"
  | "all"
  | "custom";

export interface DateWindow {
  from: number;
  to: number;
  label: string;
  days: number;
}

export interface PeriodDelta {
  current: number;
  previous: number;
  diff: number;
  pct: number | null; // null when previous is 0 or insufficient
}

export interface OverviewMetrics {
  totalListenedMs: number;
  observedMs: number;
  importedMs: number;
  totalEvents: number;
  qualifiedPlays: number;
  completedPlays: number;
  skippedPlays: number;
  replayPlays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  avgDailyMs: number;
  avgSessionMs: number;
  sessionCount: number;
  skipRate: number; // 0..1
  completionRate: number; // 0..1
  repeatRate: number; // 0..1
  deltas: {
    listenedMs: PeriodDelta;
    qualifiedPlays: PeriodDelta;
    uniqueTracks: PeriodDelta;
    uniqueArtists: PeriodDelta;
  } | null;
}

export interface TimeSeriesPoint {
  key: string; // YYYY-MM-DD, YYYY-Www, or YYYY-MM
  label: string;
  listenedMs: number;
  qualifiedPlays: number;
  events: number;
}

export interface ListeningSession {
  sessionId: string;
  startTs: number;
  endTs: number;
  durationMs: number;
  listenedMs: number;
  trackCount: number;
  topArtist: string;
}

export interface RankedItem {
  id: string;
  name: string;
  subtitle: string;
  uri: string;
  listenedMs: number;
  qualifiedPlays: number;
  totalEvents: number;
  skips: number;
  completions: number;
  firstPlayed: number;
  lastPlayed: number;
}

export interface RecordsMetrics {
  longestDay: { dayKey: string; listenedMs: number; events: number } | null;
  longestSession: ListeningSession | null;
  mostActiveWeek: { weekKey: string; listenedMs: number } | null;
  mostActiveMonth: { monthKey: string; listenedMs: number } | null;
  longestStreak: { days: number; startDay: string; endDay: string } | null;
  /** Consecutive days up to today, over the whole history (the service fills it in; a short range cannot know it). */
  currentStreak: number;
  /** Longest run of days in the whole history. */
  allTimeBest?: number;
  topTrackInPeriod: RankedItem | null;
  topArtistInPeriod: RankedItem | null;
}

export interface TrendsMetrics {
  discoveryRatio: number; // 0..1 fraction of qualified plays that were newly discovered in window
  repeatRatio: number; // 0..1
  artistShifts: { name: string; uri: string; currentMs: number; previousMs: number; diffMs: number }[];
  frequencyChange: PeriodDelta | null;
  durationChange: PeriodDelta | null;
}

export interface FullAnalytics {
  window: DateWindow;
  overview: OverviewMetrics;
  dailySeries: TimeSeriesPoint[];
  weeklySeries: TimeSeriesPoint[];
  monthlySeries: TimeSeriesPoint[];
  hourlyDistribution: number[]; // 24 buckets (ms)
  weekdayDistribution: number[]; // 7 buckets (0=Sun..6=Sat, ms)
  calendarHeatmap: { dayKey: string; listenedMs: number; level: 0 | 1 | 2 | 3 | 4 }[];
  hourByDayHeatmap: number[][]; // 7 x 24 (ms)
  sessions: ListeningSession[];
  topTracks: RankedItem[];
  topArtists: RankedItem[];
  topAlbums: RankedItem[];
  recentlyDiscoveredArtists: RankedItem[];
  recentlyDiscoveredTracks: RankedItem[];
  mostReplayedTracks: RankedItem[];
  mostSkippedTracks: RankedItem[];
  records: RecordsMetrics;
  trends: TrendsMetrics;
}

const MIN_SKIP_RANK_SAMPLE = 3;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function endOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

function addDays(d: Date, delta: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
}

/** ISO week key YYYY-Www */
export function toWeekKey(ts: number): string {
  const d = new Date(ts);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const diff = (target.getTime() - firstThursday.getTime()) / 86_400_000;
  const week = 1 + Math.round(diff / 7);
  return `${target.getFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function toMonthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Resolves a TimeRangePreset into local-timezone DateWindow boundaries. */
export function resolveTimeRange(
  preset: TimeRangePreset,
  nowMs: number = Date.now(),
  custom?: { from: number; to: number },
  earliestTs?: number | null,
): DateWindow {
  const now = new Date(nowMs);
  let from: number;
  let to: number = endOfDay(now);

  switch (preset) {
    case "today":
      from = startOfDay(now);
      break;
    case "yesterday": {
      const y = addDays(now, -1);
      from = startOfDay(y);
      to = endOfDay(y);
      break;
    }
    case "7d":
      from = startOfDay(addDays(now, -6));
      break;
    case "30d":
      from = startOfDay(addDays(now, -29));
      break;
    case "90d":
      from = startOfDay(addDays(now, -89));
      break;
    case "thisMonth":
      from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      break;
    case "thisYear":
      from = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
      break;
    case "prevYear":
      from = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0).getTime();
      to = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59, 999).getTime();
      break;
    case "custom":
      from = custom ? Math.min(custom.from, custom.to) : startOfDay(addDays(now, -29));
      to = custom ? Math.max(custom.from, custom.to) : endOfDay(now);
      break;
    case "all":
    default:
      from = earliestTs ? startOfDay(new Date(earliestTs)) : startOfDay(now);
      break;
  }

  const days = Math.max(1, Math.round((to - from) / 86_400_000));
  return { from, to, label: preset, days };
}

/** Previous equivalent period for comparison (null for "all"). */
export function previousWindow(win: DateWindow): DateWindow | null {
  if (win.label === "all") return null;
  const span = win.to - win.from + 1;
  const prevTo = win.from - 1;
  const prevFrom = prevTo - span + 1;
  return { from: prevFrom, to: prevTo, label: `prev:${win.label}`, days: win.days };
}

export function computeDelta(current: number, previous: number, minPrev = 1): PeriodDelta {
  const diff = current - previous;
  const pct = previous >= minPrev ? ((current - previous) / previous) * 100 : null;
  return { current, previous, diff, pct };
}

/** Computes streaks from a sorted unique list of YYYY-MM-DD day keys. */
export function computeStreaks(dayKeys: string[], todayKey: string): { longest: RecordsMetrics["longestStreak"]; current: number } {
  if (!dayKeys.length) return { longest: null, current: 0 };
  const sorted = [...new Set(dayKeys)].sort();
  let bestDays = 1;
  let bestStart = sorted[0];
  let bestEnd = sorted[0];
  let curDays = 1;
  let curStart = sorted[0];

  const parseKey = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d);
  };

  for (let i = 1; i < sorted.length; i++) {
    const prev = parseKey(sorted[i - 1]);
    const next = addDays(prev, 1);
    if (toDayKey(next.getTime()) === sorted[i]) {
      curDays++;
    } else {
      curDays = 1;
      curStart = sorted[i];
    }
    if (curDays > bestDays) {
      bestDays = curDays;
      bestStart = curStart;
      bestEnd = sorted[i];
    }
  }

  // Current streak: must include today or yesterday
  const last = sorted[sorted.length - 1];
  const yesterdayKey = toDayKey(addDays(parseKey(todayKey), -1).getTime());
  let current = 0;
  if (last === todayKey || last === yesterdayKey) {
    current = 1;
    for (let i = sorted.length - 2; i >= 0; i--) {
      const next = parseKey(sorted[i + 1]);
      const expectedPrev = toDayKey(addDays(next, -1).getTime());
      if (sorted[i] === expectedPrev) current++;
      else break;
    }
  }

  return { longest: { days: bestDays, startDay: bestStart, endDay: bestEnd }, current };
}

/** Computes full analytics for a window, optionally comparing with previous-period events and all-time first-seen sets. */
export function computeAnalytics(
  events: readonly ListenEvent[],
  window: DateWindow,
  opts: {
    previousEvents?: readonly ListenEvent[];
    priorTrackUris?: ReadonlySet<string>;
    priorArtistNames?: ReadonlySet<string>;
    nowMs?: number;
    sortBy?: "listenedMs" | "qualifiedPlays";
  } = {},
): FullAnalytics {
  const nowMs = opts.nowMs ?? Date.now();
  const sortBy = opts.sortBy ?? "listenedMs";

  let totalListenedMs = 0;
  let observedMs = 0;
  let importedMs = 0;
  let qualifiedPlays = 0;
  let completedPlays = 0;
  let skippedPlays = 0;
  let replayPlays = 0;

  const trackMap = new Map<string, RankedItem>();
  const artistMap = new Map<string, RankedItem>();
  const albumMap = new Map<string, RankedItem>();
  const dayMap = new Map<string, { listenedMs: number; qualifiedPlays: number; events: number }>();
  const weekMap = new Map<string, { listenedMs: number; qualifiedPlays: number; events: number }>();
  const monthMap = new Map<string, { listenedMs: number; qualifiedPlays: number; events: number }>();
  const sessionMap = new Map<string, { startTs: number; endTs: number; listenedMs: number; trackCount: number; artistCounts: Map<string, number> }>();

  const hourlyDistribution = new Array(24).fill(0);
  const weekdayDistribution = new Array(7).fill(0);
  const hourByDayHeatmap: number[][] = Array.from({ length: 7 }, () => new Array(24).fill(0));

  for (const e of events) {
    const qual = e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs);
    totalListenedMs += e.listenedMs;
    if (e.source === "imported") importedMs += e.listenedMs;
    else observedMs += e.listenedMs;
    if (qual) qualifiedPlays++;
    if (e.completed) completedPlays++;
    if (e.skipped) skippedPlays++;
    if (e.replay) replayPlays++;

    const d = new Date(e.endTs);
    const h = d.getHours();
    const wd = d.getDay();
    hourlyDistribution[h] += e.listenedMs;
    weekdayDistribution[wd] += e.listenedMs;
    hourByDayHeatmap[wd][h] += e.listenedMs;

    const dk = e.dayKey || toDayKey(e.endTs);
    let day = dayMap.get(dk);
    if (!day) dayMap.set(dk, (day = { listenedMs: 0, qualifiedPlays: 0, events: 0 }));
    day.listenedMs += e.listenedMs;
    if (qual) day.qualifiedPlays++;
    day.events++;

    const wk = toWeekKey(e.endTs);
    let wkEntry = weekMap.get(wk);
    if (!wkEntry) weekMap.set(wk, (wkEntry = { listenedMs: 0, qualifiedPlays: 0, events: 0 }));
    wkEntry.listenedMs += e.listenedMs;
    if (qual) wkEntry.qualifiedPlays++;
    wkEntry.events++;

    const mk = toMonthKey(e.endTs);
    let mEntry = monthMap.get(mk);
    if (!mEntry) monthMap.set(mk, (mEntry = { listenedMs: 0, qualifiedPlays: 0, events: 0 }));
    mEntry.listenedMs += e.listenedMs;
    if (qual) mEntry.qualifiedPlays++;
    mEntry.events++;

    // Sessions
    const sid = e.sessionId || `s:${dk}`;
    let ses = sessionMap.get(sid);
    if (!ses) {
      ses = { startTs: e.startTs, endTs: e.endTs, listenedMs: 0, trackCount: 0, artistCounts: new Map() };
      sessionMap.set(sid, ses);
    }
    ses.startTs = Math.min(ses.startTs, e.startTs);
    ses.endTs = Math.max(ses.endTs, e.endTs);
    ses.listenedMs += e.listenedMs;
    ses.trackCount++;
    const primaryArtist = e.artists[0]?.name || "Unknown";
    ses.artistCounts.set(primaryArtist, (ses.artistCounts.get(primaryArtist) ?? 0) + 1);

    // Track ranking
    const tKey = e.uri || `${e.title}::${primaryArtist}`;
    let tr = trackMap.get(tKey);
    if (!tr) {
      tr = {
        id: tKey,
        name: e.title,
        subtitle: e.artists.map((a) => a.name).join(", "),
        uri: e.uri,
        listenedMs: 0,
        qualifiedPlays: 0,
        totalEvents: 0,
        skips: 0,
        completions: 0,
        firstPlayed: e.endTs,
        lastPlayed: e.endTs,
      };
      trackMap.set(tKey, tr);
    }
    tr.listenedMs += e.listenedMs;
    if (qual) tr.qualifiedPlays++;
    tr.totalEvents++;
    if (e.skipped) tr.skips++;
    if (e.completed) tr.completions++;
    tr.firstPlayed = Math.min(tr.firstPlayed, e.endTs);
    tr.lastPlayed = Math.max(tr.lastPlayed, e.endTs);

    // Artist ranking
    for (const a of e.artists.length ? e.artists : [{ name: "Unknown Artist", uri: "" }]) {
      const aKey = a.name.toLowerCase();
      let ar = artistMap.get(aKey);
      if (!ar) {
        ar = {
          id: aKey,
          name: a.name,
          subtitle: "",
          uri: a.uri,
          listenedMs: 0,
          qualifiedPlays: 0,
          totalEvents: 0,
          skips: 0,
          completions: 0,
          firstPlayed: e.endTs,
          lastPlayed: e.endTs,
        };
        artistMap.set(aKey, ar);
      }
      ar.listenedMs += e.listenedMs;
      if (qual) ar.qualifiedPlays++;
      ar.totalEvents++;
      if (e.skipped) ar.skips++;
      if (e.completed) ar.completions++;
      ar.firstPlayed = Math.min(ar.firstPlayed, e.endTs);
      ar.lastPlayed = Math.max(ar.lastPlayed, e.endTs);
      if (!ar.uri && a.uri) ar.uri = a.uri;
    }

    // Album ranking
    if (e.album) {
      const alKey = e.albumUri || `${e.album}::${primaryArtist}`;
      let al = albumMap.get(alKey);
      if (!al) {
        al = {
          id: alKey,
          name: e.album,
          subtitle: e.artists[0]?.name ?? "",
          uri: e.albumUri,
          listenedMs: 0,
          qualifiedPlays: 0,
          totalEvents: 0,
          skips: 0,
          completions: 0,
          firstPlayed: e.endTs,
          lastPlayed: e.endTs,
        };
        albumMap.set(alKey, al);
      }
      al.listenedMs += e.listenedMs;
      if (qual) al.qualifiedPlays++;
      al.totalEvents++;
      if (e.skipped) al.skips++;
      if (e.completed) al.completions++;
      al.firstPlayed = Math.min(al.firstPlayed, e.endTs);
      al.lastPlayed = Math.max(al.lastPlayed, e.endTs);
    }
  }

  const sessions: ListeningSession[] = [...sessionMap.entries()]
    .map(([sessionId, s]) => {
      let topArtist = "";
      let topCnt = 0;
      for (const [name, cnt] of s.artistCounts) {
        if (cnt > topCnt) {
          topCnt = cnt;
          topArtist = name;
        }
      }
      return {
        sessionId,
        startTs: s.startTs,
        endTs: s.endTs,
        durationMs: Math.max(s.listenedMs, s.endTs - s.startTs),
        listenedMs: s.listenedMs,
        trackCount: s.trackCount,
        topArtist,
      };
    })
    .sort((a, b) => b.endTs - a.endTs);

  const avgSessionMs = sessions.length ? Math.round(sessions.reduce((acc, s) => acc + s.listenedMs, 0) / sessions.length) : 0;
  const totalEvents = events.length;
  const skipRate = totalEvents ? skippedPlays / totalEvents : 0;
  const completionRate = totalEvents ? completedPlays / totalEvents : 0;
  const repeatRate = totalEvents ? replayPlays / totalEvents : 0;

  // Previous period comparison
  let deltas: OverviewMetrics["deltas"] = null;
  let prevArtistMs = new Map<string, number>();
  let prevListenedMs = 0;
  let prevQualified = 0;
  if (opts.previousEvents) {
    const prevTracks = new Set<string>();
    const prevArtists = new Set<string>();
    for (const e of opts.previousEvents) {
      prevListenedMs += e.listenedMs;
      if (e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs)) prevQualified++;
      prevTracks.add(e.uri || e.title);
      for (const a of e.artists) {
        const k = a.name.toLowerCase();
        prevArtists.add(k);
        prevArtistMs.set(k, (prevArtistMs.get(k) ?? 0) + e.listenedMs);
      }
    }
    deltas = {
      listenedMs: computeDelta(totalListenedMs, prevListenedMs, 60_000),
      qualifiedPlays: computeDelta(qualifiedPlays, prevQualified, 1),
      uniqueTracks: computeDelta(trackMap.size, prevTracks.size, 1),
      uniqueArtists: computeDelta(artistMap.size, prevArtists.size, 1),
    };
  }

  const sorter = (a: RankedItem, b: RankedItem) => (sortBy === "qualifiedPlays" ? b.qualifiedPlays - a.qualifiedPlays || b.listenedMs - a.listenedMs : b.listenedMs - a.listenedMs);

  const topTracks = [...trackMap.values()].sort(sorter);
  const topArtists = [...artistMap.values()].sort(sorter);
  const topAlbums = [...albumMap.values()].sort(sorter);

  const recentlyDiscoveredTracks = opts.priorTrackUris
    ? topTracks.filter((t) => !opts.priorTrackUris!.has(t.uri)).sort((a, b) => b.firstPlayed - a.firstPlayed)
    : [...topTracks].sort((a, b) => b.firstPlayed - a.firstPlayed);

  const recentlyDiscoveredArtists = opts.priorArtistNames
    ? topArtists.filter((a) => !opts.priorArtistNames!.has(a.id)).sort((a, b) => b.firstPlayed - a.firstPlayed)
    : [...topArtists].sort((a, b) => b.firstPlayed - a.firstPlayed);

  const mostReplayedTracks = [...trackMap.values()].filter((t) => t.qualifiedPlays >= 2).sort((a, b) => b.qualifiedPlays - a.qualifiedPlays);
  const mostSkippedTracks = [...trackMap.values()]
    .filter((t) => t.totalEvents >= MIN_SKIP_RANK_SAMPLE && t.skips > 0)
    .sort((a, b) => b.skips / b.totalEvents - a.skips / a.totalEvents || b.skips - a.skips);

  // Series
  const dailySeries: TimeSeriesPoint[] = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({ key, label: key.slice(5), ...v }));
  const weeklySeries: TimeSeriesPoint[] = [...weekMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({ key, label: key, ...v }));
  const monthlySeries: TimeSeriesPoint[] = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({ key, label: key, ...v }));

  // Calendar heatmap intensity levels (0..4)
  const maxDayMs = dailySeries.reduce((m, d) => Math.max(m, d.listenedMs), 0);
  const calendarHeatmap = dailySeries.map((d) => {
    const r = maxDayMs > 0 ? d.listenedMs / maxDayMs : 0;
    const level: 0 | 1 | 2 | 3 | 4 = d.listenedMs === 0 ? 0 : r < 0.25 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : 4;
    return { dayKey: d.key, listenedMs: d.listenedMs, level };
  });

  // Records
  const longestDayEntry = dailySeries.reduce<TimeSeriesPoint | null>((best, d) => (!best || d.listenedMs > best.listenedMs ? d : best), null);
  const longestSession = sessions.reduce<ListeningSession | null>((best, s) => (!best || s.listenedMs > best.listenedMs ? s : best), null);
  const mostActiveWeekEntry = weeklySeries.reduce<TimeSeriesPoint | null>((best, w) => (!best || w.listenedMs > best.listenedMs ? w : best), null);
  const mostActiveMonthEntry = monthlySeries.reduce<TimeSeriesPoint | null>((best, m) => (!best || m.listenedMs > best.listenedMs ? m : best), null);
  const streaks = computeStreaks([...dayMap.keys()], toDayKey(nowMs));

  const records: RecordsMetrics = {
    longestDay: longestDayEntry ? { dayKey: longestDayEntry.key, listenedMs: longestDayEntry.listenedMs, events: longestDayEntry.events } : null,
    longestSession,
    mostActiveWeek: mostActiveWeekEntry ? { weekKey: mostActiveWeekEntry.key, listenedMs: mostActiveWeekEntry.listenedMs } : null,
    mostActiveMonth: mostActiveMonthEntry ? { monthKey: mostActiveMonthEntry.key, listenedMs: mostActiveMonthEntry.listenedMs } : null,
    longestStreak: streaks.longest,
    currentStreak: streaks.current,
    topTrackInPeriod: topTracks[0] ?? null,
    topArtistInPeriod: topArtists[0] ?? null,
  };

  // Trends
  const discoveredPlays = opts.priorTrackUris
    ? events.filter((e) => (e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs)) && !opts.priorTrackUris!.has(e.uri)).length
    : 0;
  const discoveryRatio = qualifiedPlays > 0 ? discoveredPlays / qualifiedPlays : 0;
  const artistShifts = topArtists
    .slice(0, 10)
    .map((a) => {
      const prevMs = prevArtistMs.get(a.id) ?? 0;
      return { name: a.name, uri: a.uri, currentMs: a.listenedMs, previousMs: prevMs, diffMs: a.listenedMs - prevMs };
    })
    .sort((a, b) => Math.abs(b.diffMs) - Math.abs(a.diffMs));

  const trends: TrendsMetrics = {
    discoveryRatio,
    repeatRatio: repeatRate,
    artistShifts,
    frequencyChange: deltas ? deltas.qualifiedPlays : null,
    durationChange: deltas ? deltas.listenedMs : null,
  };

  return {
    window,
    overview: {
      totalListenedMs,
      observedMs,
      importedMs,
      totalEvents,
      qualifiedPlays,
      completedPlays,
      skippedPlays,
      replayPlays,
      uniqueTracks: trackMap.size,
      uniqueArtists: artistMap.size,
      uniqueAlbums: albumMap.size,
      avgDailyMs: Math.round(totalListenedMs / Math.max(1, window.days)),
      avgSessionMs,
      sessionCount: sessions.length,
      skipRate,
      completionRate,
      repeatRate,
      deltas,
    },
    dailySeries,
    weeklySeries,
    monthlySeries,
    hourlyDistribution,
    weekdayDistribution,
    calendarHeatmap,
    hourByDayHeatmap,
    sessions,
    topTracks,
    topArtists,
    topAlbums,
    recentlyDiscoveredArtists,
    recentlyDiscoveredTracks,
    mostReplayedTracks,
    mostSkippedTracks,
    records,
    trends,
  };
}
