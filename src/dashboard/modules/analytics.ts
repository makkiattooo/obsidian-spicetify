/**
 * Analytics modules: everything here reads the shared analytics service over the local listening history.
 * Numbers are never made up: without data or a fair comparison the module says so.
 */
import { openEntityMenu } from "../../components/entityMenu.ts";
import { h, replace, setText } from "../../core/dom.ts";
import { fmtDuration, fmtPct, formatDate, formatRelative } from "../../core/format.ts";
import { Scope } from "../../core/lifecycle.ts";
import { locale, t, tp } from "../../i18n/index.ts";
import type { IconName } from "../../icons/map.ts";
import type { FullAnalytics, PeriodDelta, RankedItem, TimeRangePreset } from "../../history/analytics.ts";
import type { ModuleConfigField, ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { mountHeatmap } from "../heatmap.ts";
import { alignPrevious, denseDaily, parseDay } from "../../insights/series.ts";
import { mountChart, niceDurationMax, niceMax, type ChartHandle, type ChartPoint } from "../chart.ts";
import { emptyBlock, mediaCard, mediaRow, statTile } from "../kit.ts";
import { METRIC_FIELD, RANGE_FIELD, SOURCE_FIELD, bindAnalytics, chosen, defineModule, flag, historyDisabled, limitField, liveBody, multiField, openEntity, selectField, sourceOf, type SizeSpec } from "./shared.ts";

const num = (n: number) => new Intl.NumberFormat(locale()).format(n);
const RANGED = [RANGE_FIELD, SOURCE_FIELD];
type Kind = "artist" | "track" | "album" | "playlist";
const ICONS: Record<Kind, IconName> = { artist: "artist", track: "play", album: "album", playlist: "playlist" };

function rankedModule(type: string, name: string, kind: Kind, icon: IconName, emptyKey: string): ModuleDefinition {
  return defineModule({
    type, category: "analytics", pattern: kind === "artist" ? "artists" : "tracks", name, icon, size: [4, 4, 3, 2, 12, 10],
    config: [RANGE_FIELD, SOURCE_FIELD, METRIC_FIELD, limitField(3, 50), selectField("view", "cfg.view", "cfg.view", "list", "covers", "bars"), flag("showRank"), flag("showBar"), flag("showValue")],
    defaults: { range: "30d", limit: 6, sortBy: "listenedMs", view: "list", showRank: true, showBar: true, showValue: true }, deps: ["history"],
    // Without a source filter the incremental per-day aggregates answer; they do not keep sources or playlists apart.
    render: (ctx) => bindAnalytics<RankedItem[]>(ctx, "30d", (items, root) => replace(root, ranked(ctx, items, kind, t(emptyKey))), {
      fetch: async (range, sortBy) => {
        const filter = sourceOf(ctx), limit = Number(ctx.instance.config.limit) || 6;
        if (!filter && kind !== "playlist") return ctx.deps.history.getRankings(range, kind, sortBy, Math.max(20, limit));
        const a = await ctx.deps.history.getAnalytics(range, { sortBy, filter, includeComparison: false });
        const list = (kind === "track" ? a.topTracks : kind === "artist" ? a.topArtists : kind === "album" ? a.topAlbums : a.topPlaylists).slice(0, limit);
        return kind !== "playlist" ? list : Promise.all(list.map(async (x) => {
          if (/:collection$/.test(x.uri)) return { ...x, name: t("page.liked") };
          const d = await ctx.deps.platform.describe(x.uri).catch(() => null);
          return { ...x, name: d?.name || t("ins.playlistGone"), subtitle: d?.subtitle ?? "" };
        }));
      },
    }),
  });
}

function ranked(ctx: ModuleRenderContext, all: RankedItem[], kind: Kind, emptyMsg: string): HTMLElement {
  if (!all.length) return emptyBlock(emptyMsg, ICONS[kind]);
  const c = ctx.instance.config, p = ctx.deps.platform, items = all.slice(0, Number(c.limit) || 6);
  const val = (x: RankedItem) => (c.sortBy === "qualifiedPlays" ? x.qualifiedPlays : x.listenedMs), max = Math.max(1, val(items[0]));
  const image = (x: RankedItem) => (!x.uri ? null : kind === "artist" ? p.artistImage(x.uri) : kind === "track" ? p.trackImage(x.uri) : kind === "album" ? p.albumImage(x.uri) : p.describe(x.uri).then((d) => d?.image ?? ""));
  const text = (x: RankedItem) => (c.showValue === false ? undefined : c.sortBy === "qualifiedPlays" ? tp("home.unit.plays", x.qualifiedPlays) : fmtDuration(x.listenedMs));
  const base = (x: RankedItem) => ({ key: x.uri || x.name, title: x.name, round: kind === "artist", fallback: ICONS[kind], onOpen: () => { if (x.uri) openEntity(ctx, x.uri); }, onPlay: x.uri ? () => p.play(x.uri) : undefined, menu: x.uri ? (ev: MouseEvent) => openEntityMenu(ctx.deps, x.uri, ev) : undefined });
  if (c.view === "covers") return h("div", { className: "oh-media-grid" }, ...items.map((x) => mediaCard({ ...base(x), subtitle: text(x) ?? x.subtitle, image: image(x) })));
  const bars = c.view === "bars";
  return h("div", { className: `oh-list${bars ? " is-bars" : ""}` }, ...items.map((x, i) => mediaRow({ ...base(x), rank: c.showRank === false ? undefined : i + 1, subtitle: bars ? undefined : x.subtitle, trailing: text(x), bar: bars || c.showBar !== false ? val(x) / max : undefined, image: bars ? null : image(x) })));
}

/** Tiles of one overview, in the order of the option list. */
function tiles(ctx: ModuleRenderContext, a: FullAnalytics, keys: readonly string[], cls: string): HTMLElement {
  const o = a.overview, d = o.deltas, r = a.records;
  const make: Record<string, () => HTMLElement> = {
    time: () => stat(t("home.stat.listeningTime"), fmtDuration(o.totalListenedMs), { delta: d?.listenedMs, accent: true, hint: o.importedMs > 0 ? t("home.stat.includesImported") : t("home.stat.observed") }),
    plays: () => stat(t("home.stat.qualifiedPlays"), num(o.qualifiedPlays), { delta: d?.qualifiedPlays, hint: t("home.stat.qualifiedHint") }),
    tracks: () => stat(t("home.stat.uniqueTracks"), num(o.uniqueTracks), { delta: d?.uniqueTracks }),
    artists: () => stat(t("home.stat.uniqueArtists"), num(o.uniqueArtists), { delta: d?.uniqueArtists }),
    albums: () => stat(t("home.stat.uniqueAlbums"), num(o.uniqueAlbums)),
    average: () => stat(t("ins.k.avgDay"), fmtDuration(o.avgDailyMs), { hint: tp("home.unit.days", a.window.days) }),
    session: () => stat(t("ins.k.avgSession"), fmtDuration(o.avgSessionMs), { hint: t("ins.k.sessions", { n: num(o.sessionCount) }) }),
    completed: () => stat(t("ins.k.completion"), fmtPct(o.completionRate), { hint: t("ins.k.completed", { n: num(o.completedPlays) }) }),
    skips: () => stat(t("home.mod.skipRate"), fmtPct(o.skipRate), { hint: t("ins.k.skipped", { n: num(o.skippedPlays) }) }),
    newArtists: () => stat(t("ins.newArtists"), num(a.recentlyDiscoveredArtists.length)),
    newTracks: () => stat(t("ins.newTracks"), num(a.recentlyDiscoveredTracks.length)),
    newShare: () => stat(t("ins.newShare"), fmtPct(a.trends.discoveryRatio), { hint: t("ins.newShareHint") }),
    day: () => stat(t("home.rec.longestDay"), r.longestDay ? fmtDuration(r.longestDay.listenedMs) : "—", { hint: r.longestDay ? formatDate(parseDay(r.longestDay.dayKey).getTime(), locale()) : undefined }),
    longSession: () => stat(t("home.rec.longestSession"), r.longestSession ? fmtDuration(r.longestSession.listenedMs) : "—", { hint: r.longestSession ? formatDate(r.longestSession.startTs, locale()) : undefined }),
    longStreak: () => stat(t("home.rec.longestStreak"), r.longestStreak ? tp("home.unit.days", r.longestStreak.days) : "—"),
    streak: () => stat(t("home.stat.streak"), tp("home.unit.days", r.currentStreak), { hint: r.allTimeBest ? t("home.stat.best", { n: tp("home.unit.days", r.allTimeBest) }) : undefined }),
  };
  const shown = chosen(ctx, "metrics", keys);
  return shown.length ? h("div", { className: `oh-stat-grid ${cls}`.trim() }, ...shown.map((k) => make[k]())) : emptyBlock(t("cfg.nothingChosen"), "settings");
}
const tileModule = (type: string, name: string, icon: IconName, size: SizeSpec, keys: string[], shown: string[], cls: string, range: TimeRangePreset | null, comparison = false): ModuleDefinition => defineModule({
  type, category: "analytics", pattern: "stats", name, icon, size, config: [...(range ? RANGED : [SOURCE_FIELD]), multiField("metrics", "cfg.metrics", "cfg.m", ...keys)], defaults: { ...(range ? { range } : {}), metrics: shown }, deps: ["history"],
  render: (ctx) => bindAnalytics(ctx, range ?? "today", (a, root) => replace(root, tiles(ctx, a, keys, cls)), { comparison }),
});

/** A chart that survives live refreshes; `points` returns null when there is nothing to draw. */
function chartModule(o: { type: string; name: string; icon: IconName; size: SizeSpec; range: string; config: ModuleConfigField[]; defaults: Record<string, unknown>; comparison?: boolean; aria: string; points: (a: FullAnalytics, ctx: ModuleRenderContext) => ChartPoint[]; summary?: (a: FullAnalytics) => [string, string]; bar?: boolean }): ModuleDefinition {
  return defineModule({
    type: o.type, category: "analytics", pattern: "chart", name: o.name, icon: o.icon, size: o.size, config: [...RANGED, METRIC_FIELD, ...o.config], defaults: { range: o.range, sortBy: "listenedMs", ...o.defaults }, deps: ["history"],
    render(ctx) {
      let chart: ChartHandle | null = null;
      const plays = ctx.instance.config.sortBy === "qualifiedPlays";
      const host = h("div", { className: "oh-chart-host" }), sum = h("strong"), sub = h("span");
      const wrap = h("div", { className: "oh-activity" }, o.summary ? h("div", { className: "oh-activity-sum" }, sum, sub) : null, host);
      const dispose = bindAnalytics(ctx, o.range as TimeRangePreset, (a, root) => {
        if (!a.overview.totalEvents) { chart?.dispose(); chart = null; replace(root, emptyBlock(t("home.mod.noActivity"), o.icon)); return; }
        const pts = o.points(a, ctx);
        if (o.summary) { const [x, y] = o.summary(a); setText(sum, x); setText(sub, y); }
        if (chart && root.contains(host)) { chart.update(pts); return; }
        replace(root, wrap);
        chart = mountChart(host, pts, { kind: o.bar || ctx.instance.config.chart === "bar" ? "bar" : "area", formatValue: plays ? (v) => num(Math.round(v)) : (v) => fmtDuration(Math.round(v)), niceMax: plays ? niceMax : niceDurationMax, ariaLabel: t(o.aria) });
      }, { direct: true, comparison: o.comparison });
      return () => { chart?.dispose(); dispose(); };
    },
  });
}

function stat(label: string, value: string, extra: Partial<Parameters<typeof statTile>[0]> = {}): HTMLElement {
  return statTile({ label, value, ...extra });
}

const rate = (type: string, name: string, icon: IconName, draw: (a: FullAnalytics) => HTMLElement) => defineModule({
  type, category: "analytics", pattern: "stats", name, icon, size: [4, 2, 2, 2, 6, 3], config: RANGED, defaults: { range: "30d" }, deps: ["history"],
  render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => replace(root, h("div", { className: "oh-stat-grid is-stack" }, draw(a)))),
});
const metricOf = (ctx: ModuleRenderContext, x: { listenedMs: number; qualifiedPlays: number }) => (ctx.instance.config.sortBy === "qualifiedPlays" ? x.qualifiedPlays : x.listenedMs);
const dayName = (i: number) => new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(new Date(2024, 0, 7 + i));
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export const ANALYTICS_MODULES: ModuleDefinition[] = [
  tileModule("listening-today", "Listening Today", "stats", [6, 2, 3, 2, 12, 4], ["time", "plays", "tracks", "artists", "session", "skips"], ["time", "plays", "tracks"], "", null),
  tileModule("listening-overview", "Listening Overview", "insights", [12, 2, 4, 2, 12, 5], ["time", "plays", "tracks", "artists", "albums", "average", "session", "completed", "skips", "streak"], ["time", "plays", "tracks", "artists", "streak"], "is-wide", "30d", true),
  chartModule({
    type: "listening-activity", name: "Listening Activity", icon: "stats", size: [8, 4, 4, 3, 12, 8], range: "30d", comparison: true, aria: "home.mod.activityAria",
    config: [selectField("group", "cfg.group", "ins.step", "day", "week", "month"), selectField("chart", "cfg.chart", "cfg.chart", "area", "bar"), flag("compare")], defaults: { group: "day", chart: "area", compare: false },
    points: (a, ctx) => {
      const c = ctx.instance.config, note = (x: { qualifiedPlays: number; listenedMs: number }) => (c.sortBy === "qualifiedPlays" ? fmtDuration(x.listenedMs) : tp("home.unit.plays", x.qualifiedPlays));
      if (c.group === "week" || c.group === "month") return (c.group === "week" ? a.weeklySeries : a.monthlySeries).map((x) => ({ key: x.key, value: metricOf(ctx, x), detail: note(x) }));
      const days = denseDaily(a, Date.now(), 400), before = c.compare && a.previous ? alignPrevious(days, a.previousDaily, a.previous.from) : null;
      const first = before ? 0 : Math.max(0, days.length - a.window.days); // days before the first recorded listen are not days without music
      return days.map((x, i) => ({ key: x.key, value: metricOf(ctx, x), detail: note(x), compare: before ? metricOf(ctx, before[i]) : undefined })).slice(first);
    },
    summary: (a) => [fmtDuration(a.overview.totalListenedMs), t("home.mod.activitySummary", { avg: fmtDuration(a.overview.avgDailyMs) })],
  }),
  rankedModule("top-artists", "Top Artists", "artist", "artist", "home.mod.noArtists"),
  rankedModule("top-tracks", "Top Tracks", "track", "play", "home.mod.noTracks"),
  rankedModule("top-albums", "Top Albums", "album", "album", "home.mod.noAlbums"),
  rankedModule("top-playlists", "Top Playlists", "playlist", "playlist", "home.mod.noPlaylists"),
  defineModule({
    type: "listening-heatmap", category: "analytics", pattern: "chart", name: "Listening Heatmap", icon: "calendar",
    size: [12, 3, 4, 2, 12, 4], config: RANGED, defaults: { range: "90d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "90d", (a, root) => replace(root, a.calendarHeatmap.length ? mountHeatmap(denseDaily(a, Date.now(), 371)) : emptyBlock(t("home.mod.noActivity"), "calendar"))),
  }),
  defineModule({
    type: "listening-rhythm", category: "analytics", pattern: "chart", name: "Listening Rhythm", icon: "clock",
    size: [8, 4, 5, 3, 12, 5], config: RANGED, defaults: { range: "90d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "90d", (a, root) => replace(root, a.overview.totalEvents ? rhythm(a) : emptyBlock(t("home.mod.noActivity"), "clock"))),
  }),
  tileModule("listening-records", "Listening Records", "goals", [4, 3, 3, 2, 12, 5], ["day", "longSession", "longStreak", "streak"], ["day", "longSession", "longStreak"], "is-stack", "30d"),
  defineModule({
    type: "listening-trends", category: "analytics", pattern: "stats", name: "Listening Trends", icon: "insights",
    size: [6, 3, 3, 2, 12, 5], config: [...RANGED, multiField("metrics", "cfg.metrics", "cfg.m", "time", "plays", "tracks", "artists")], defaults: { range: "7d", metrics: ["time", "plays"] }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "7d", (a, root) => {
      const d = a.overview.deltas;
      if (!d) { replace(root, emptyBlock(t(ctx.instance.config.range === "all" ? "ins.compareAll" : "ins.compareNone"), "history")); return; }
      const rows: Record<string, [string, PeriodDelta, (n: number) => string]> = { time: [t("home.stat.listeningTime"), d.listenedMs, fmtDuration], plays: [t("home.stat.qualifiedPlays"), d.qualifiedPlays, num], tracks: [t("home.stat.uniqueTracks"), d.uniqueTracks, num], artists: [t("home.stat.uniqueArtists"), d.uniqueArtists, num] };
      replace(root, h("div", { className: "oh-stat-grid" }, ...chosen(ctx, "metrics", Object.keys(rows)).map((k) => { const [l, x, f] = rows[k]; return stat(l, f(x.current), { delta: x, hint: t("ins.before", { v: f(x.previous) }) }); })));
    }, { comparison: true }),
  }),
  rate("skip-rate", "Skip Rate", "next", (a) => stat(t("home.mod.skipRate"), a.overview.totalEvents ? fmtPct(a.overview.skipRate) : "—", { hint: t("home.stat.ofEvents", { n: num(a.overview.skippedPlays), total: num(a.overview.totalEvents) }) })),
  rate("repeat-rate", "Repeat Rate", "repeat", (a) => stat(t("home.mod.repeatRate"), a.overview.totalEvents ? fmtPct(a.overview.repeatRate) : "—", { hint: tp("home.unit.replays", a.overview.replayPlays) })),
  tileModule("discovery-stats", "Discovery Statistics", "navigation", [4, 2, 3, 2, 12, 4], ["newArtists", "newTracks", "newShare"], ["newArtists", "newTracks", "newShare"], "", "30d"),
  defineModule({
    type: "listening-sessions", category: "analytics", pattern: "tracks", name: "Listening Sessions", icon: "history",
    size: [6, 3, 3, 2, 12, 8], config: [...RANGED, limitField(3, 30), selectField("order", "cfg.order", "cfg.order", "newest", "longest")], defaults: { range: "7d", limit: 6, order: "newest" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "7d", (a, root) => {
      const c = ctx.instance.config, list = (c.order === "longest" ? [...a.sessions].sort((x, y) => y.listenedMs - x.listenedMs) : a.sessions).slice(0, Number(c.limit) || 6);
      const max = list.reduce((m, s) => Math.max(m, s.listenedMs), 1);
      replace(root, list.length ? h("div", { className: "oh-list" }, ...list.map((s) => h("div", { className: "oh-row is-static", "data-key": s.sessionId },
        h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-title oh-trunc" }, s.topArtist || t("ins.unknownArtist")), h("span", { className: "oh-row-sub oh-trunc" }, `${formatDate(s.startTs, locale(), { dateStyle: "medium", timeStyle: "short" })} · ${tp("home.unit.tracks", s.trackCount)}`), h("span", { className: "oh-row-bar" }, h("i", { style: `width:${Math.max(4, Math.round((s.listenedMs / max) * 100))}%` }))),
        h("span", { className: "oh-row-trail" }, fmtDuration(s.listenedMs))))) : emptyBlock(t("home.mod.noSessions"), "history"));
    }),
  }),
  chartModule({
    type: "most-active-hours", name: "Most Active Hours", icon: "clock", size: [6, 3, 4, 2, 12, 6], range: "30d", aria: "home.mod.hoursAria", bar: true,
    config: [selectField("group", "cfg.group", "cfg.by", "hour", "weekday")], defaults: { group: "hour" },
    points: (a, ctx) => {
      const plays = ctx.instance.config.sortBy === "qualifiedPlays";
      if (ctx.instance.config.group === "weekday") return WEEK.map((i) => ({ key: dayName(i), value: plays ? a.dailySeries.filter((d) => parseDay(d.key).getDay() === i).reduce((n, d) => n + d.qualifiedPlays, 0) : a.weekdayDistribution[i] }));
      return a.hourlyDistribution.map((ms, i) => ({ key: `${String(i).padStart(2, "0")}:00`, value: plays ? a.hourlyPlays[i] : ms }));
    },
  }),
  defineModule({
    type: "listening-streak", category: "analytics", pattern: "stats", name: "Listening Streak", icon: "goals",
    size: [3, 2, 2, 2, 6, 3], defaults: {}, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "today", (a, root) => replace(root, h("div", { className: "oh-stat-grid is-stack" },
      stat(t("home.stat.streak"), tp("home.unit.days", a.records.currentStreak), { accent: true, hint: t("home.stat.best", { n: tp("home.unit.days", a.records.allTimeBest ?? 0) }) })))),
  }),
  defineModule({
    type: "listening-goal", category: "analytics", pattern: "stats", name: "Daily Goal", icon: "goals",
    size: [4, 2, 3, 2, 6, 4], config: [{ key: "minutes", label: "cfg.goalMinutes", type: "number", min: 5, max: 720, step: 5 }], defaults: { minutes: 60 }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "today", (a, root) => {
      const goal = (Number(ctx.instance.config.minutes) || 60) * 60_000, done = a.overview.totalListenedMs, left = goal - done;
      replace(root, h("div", { className: "oh-goal" }, h("strong", null, fmtDuration(done)), h("span", null, t("goal.of", { n: fmtDuration(goal) })),
        h("span", { className: "oh-goal-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.min(100, Math.round((done / goal) * 100))) }, h("i", { style: `width:${Math.min(100, (done / goal) * 100).toFixed(1)}%` })),
        h("small", null, left > 0 ? t("goal.left", { n: fmtDuration(left) }) : t("goal.done"))));
    }),
  }),
  defineModule({
    type: "current-track-stats", category: "analytics", pattern: "stats", name: "This Track in Numbers", icon: "stats",
    size: [6, 3, 4, 2, 12, 4], deps: ["playback", "history"],
    render(ctx) {
      const scope = new Scope("mod:current-stats"), { platform: p, history } = ctx.deps;
      const run = liveBody(ctx, scope, async () => {
        if (!ctx.deps.store.get().historyEnabled) return [historyDisabled(ctx)];
        const tr = p.snapshot().track;
        if (!tr) return [emptyBlock(t("home.mod.nothingPlaying"), "stats")];
        const who = tr.artists[0]?.name ?? "";
        const [a, b] = await Promise.all([history.getTrackStats(tr.uri), who ? history.getArtistStats(who) : null]);
        const day = (ts: number | null | undefined) => (ts ? formatDate(ts, locale()) : "—");
        return [h("div", { className: "oh-stat-grid" },
          stat(tr.title, a ? tp("home.unit.plays", a.qualifiedPlays) : "—", { accent: true, hint: a ? fmtDuration(a.totalMs) : undefined }),
          stat(t("cfg.firstHeard"), day(a?.firstTs)),
          stat(who || t("unknown_artist"), b ? fmtDuration(b.totalMs) : "—", { hint: b?.rank ? t("cfg.rankIn30", { n: num(b.rank), of: num(b.ofArtists) }) : undefined }))];
      });
      scope.add(p.events.on("song", run));
      scope.add(history.events.on("changed", run));
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "listening-log", category: "analytics", pattern: "tracks", name: "Listening Log", icon: "history",
    size: [6, 4, 4, 2, 12, 10], config: [SOURCE_FIELD, limitField(3, 50), flag("hideSkipped")], defaults: { limit: 10, hideSkipped: false }, deps: ["history"],
    render(ctx) {
      const scope = new Scope("mod:log"), { platform: p, history } = ctx.deps;
      const run = liveBody(ctx, scope, async () => {
        if (!ctx.deps.store.get().historyEnabled) return [historyDisabled(ctx)];
        const n = Number(ctx.instance.config.limit) || 10, src = sourceOf(ctx)?.source;
        const list = (await history.db.query({ limit: n * 4, source: src, accountHash: history.currentAccountHash })).filter((e) => e.title && e.listenedMs > 0 && !(ctx.instance.config.hideSkipped && e.skipped)).slice(0, n);
        return [list.length ? h("div", { className: "oh-list" }, ...list.map((e) => mediaRow({ key: e.id, title: e.title, subtitle: `${e.artists.map((x) => x.name).join(", ")} · ${formatRelative(e.endTs, Date.now(), locale())}`, trailing: fmtDuration(e.listenedMs), image: p.trackImage(e.uri), fallback: "play", onOpen: () => p.play(e.uri), onPlay: () => p.play(e.uri), menu: (ev) => openEntityMenu(ctx.deps, e.uri, ev) }))) : emptyBlock(t("home.mod.noRecent"), "history")];
      }, 5);
      scope.add(history.events.on("changed", run));
      return () => scope.dispose();
    },
  }),
];

/** Weekdays by hours: the same matrix as in Insights. */
export function rhythm(a: FullAnalytics): HTMLElement {
  const max = Math.max(...a.hourByDayHeatmap.flat(), 1);
  return h("div", { className: "ins-matrix", role: "table", "aria-label": t("ins.matrix") },
    ...WEEK.map((i) => h("div", { role: "row" }, h("span", { role: "rowheader" }, dayName(i)), ...a.hourByDayHeatmap[i].map((ms, hr) => {
      const label = `${dayName(i)} ${String(hr).padStart(2, "0")}:00 — ${ms ? fmtDuration(Math.round(ms)) : t("ins.heat.none")}`;
      return h("i", { role: "cell", title: label, "aria-label": label, style: `--v:${(ms / max).toFixed(3)}` });
    }))),
    h("div", { className: "is-axis", "aria-hidden": "true" }, h("span"), ...Array.from({ length: 24 }, (_, i) => h("small", null, i % 3 ? "" : String(i)))));
}
