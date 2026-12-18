/**
 * Analytics modules (16): listening-today, listening-overview, listening-activity, top-artists, top-tracks,
 * top-albums, listening-heatmap, listening-records, listening-trends, skip-rate, repeat-rate, discovery-stats,
 * listening-sessions, most-active-hours, listening-streak, genre-breakdown.
 * All read the shared, cached analytics service (30 s cache); numbers are never fabricated: "no baseline" is shown as such.
 */
import { replace, h } from "../../core/dom.ts";
import { fmtDuration, fmtPct } from "../../core/format.ts";
import { locale, t, tp } from "../../i18n/index.ts";
import type { RankedItem } from "../../history/analytics.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { mountChart, niceDurationMax, type ChartHandle } from "../chart.ts";
import { emptyBlock, mediaRow, statTile } from "../kit.ts";
import { RANGE_FIELD, bindAnalytics, defineModule, limitField, openEntity } from "./shared.ts";

const num = (n: number) => new Intl.NumberFormat(locale()).format(n);
const LIMIT_DEFAULT = { range: "30d", limit: 6 };

function ranked(ctx: ModuleRenderContext, items: RankedItem[], kind: "artist" | "track" | "album", emptyMsg: string): HTMLElement {
  if (!items.length) return emptyBlock(emptyMsg, kind === "artist" ? "artist" : kind === "track" ? "play" : "album");
  const limit = Number(ctx.instance.config.limit) || 6;
  const max = items[0]?.listenedMs || 1;
  const p = ctx.deps.platform;
  return h("div", { className: "oh-list" }, ...items.slice(0, limit).map((it, i) =>
    mediaRow({
      rank: i + 1, title: it.name, subtitle: it.subtitle, trailing: fmtDuration(it.listenedMs), bar: it.listenedMs / max, round: kind === "artist",
      fallback: kind === "artist" ? "artist" : kind === "track" ? "play" : "album",
      image: kind === "artist" && it.uri ? p.artistImage(it.uri) : kind === "track" && it.uri ? p.trackImage(it.uri) : kind === "album" && it.uri ? p.albumImage(it.uri) : null,
      onOpen: () => { if (it.uri) openEntity(ctx, it.uri); },
      onPlay: it.uri ? () => p.play(it.uri) : undefined,
    })));
}

function rankedModule(type: string, name: string, _key: "topArtists" | "topTracks" | "topAlbums", kind: "artist" | "track" | "album", icon: ModuleDefinition["icon"], emptyKey: string): ModuleDefinition {
  return defineModule({
    type, category: "analytics", pattern: kind === "artist" ? "artists" : "tracks", name, icon,
    size: [4, 4, 3, 2, 12, 8], config: [RANGE_FIELD, limitField()], defaults: { ...LIMIT_DEFAULT }, deps: ["history"],
    // rankings come from the incremental per-day entity aggregates for large histories (exact computation for small ones)
    render: (ctx) => bindAnalytics<RankedItem[]>(ctx, "30d", (items, root) => replace(root, ranked(ctx, items, kind, t(emptyKey))), {
      fetch: (range, sortBy) => ctx.deps.history.getRankings(range, kind, sortBy, Math.max(20, Number(ctx.instance.config.limit) || 6)),
    }),
  });
}

function stat(label: string, value: string, extra: Partial<Parameters<typeof statTile>[0]> = {}): HTMLElement {
  return statTile({ label, value, ...extra });
}

export const ANALYTICS_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "listening-today", category: "analytics", pattern: "stats", name: "Listening Today", icon: "stats",
    size: [4, 3, 3, 2, 8, 4], deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "today", (a, root) => {
      const o = a.overview;
      replace(root, h("div", { className: "oh-stat-grid" },
        stat(t("home.stat.listenedToday"), fmtDuration(o.totalListenedMs), { accent: true }),
        stat(t("home.stat.qualifiedPlays"), num(o.qualifiedPlays), { hint: t("home.stat.qualifiedHint") }),
        stat(t("home.stat.uniqueTracks"), num(o.uniqueTracks))));
    }),
  }),

  defineModule({
    type: "listening-overview", category: "analytics", pattern: "stats", name: "Listening Overview", icon: "insights",
    size: [12, 2, 6, 2, 12, 4], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => {
      const o = a.overview; const d = o.deltas;
      replace(root, h("div", { className: "oh-stat-grid is-wide" },
        stat(t("home.stat.listeningTime"), fmtDuration(o.totalListenedMs), { delta: d?.listenedMs, accent: true, hint: o.importedMs > 0 ? t("home.stat.includesImported") : t("home.stat.observed") }),
        stat(t("home.stat.qualifiedPlays"), num(o.qualifiedPlays), { delta: d?.qualifiedPlays, hint: t("home.stat.qualifiedHint") }),
        stat(t("home.stat.uniqueTracks"), num(o.uniqueTracks), { delta: d?.uniqueTracks }),
        stat(t("home.stat.uniqueArtists"), num(o.uniqueArtists), { delta: d?.uniqueArtists }),
        stat(t("home.stat.streak"), tp("home.unit.days", a.records.currentStreak), { hint: a.records.longestStreak ? t("home.stat.best", { n: tp("home.unit.days", a.records.longestStreak.days) }) : undefined })));
    }, { comparison: true }),
  }),

  defineModule({
    type: "listening-activity", category: "analytics", pattern: "chart", name: "Listening Activity", icon: "stats",
    size: [8, 4, 4, 3, 12, 6], config: [RANGE_FIELD, { key: "chart", label: "cfg.chart", type: "select", options: [{ value: "area", label: "cfg.chart.area" }, { value: "bar", label: "cfg.chart.bar" }] }],
    defaults: { range: "30d", chart: "area" }, deps: ["history"],
    render(ctx) {
      let chart: ChartHandle | null = null;
      let sum: HTMLElement | null = null, sub: HTMLElement | null = null;
      const dispose = bindAnalytics(ctx, "30d", (a, root) => {
        if (!a.dailySeries.length || a.overview.totalListenedMs === 0) { chart?.dispose(); chart = null; replace(root, emptyBlock(t("home.mod.noActivity"), "stats")); return; }
        const total = a.dailySeries.reduce((s2, p) => s2 + p.listenedMs, 0);
        const avg = fmtDuration(Math.round(total / Math.max(1, a.dailySeries.length)));
        const pts = a.dailySeries.map((p) => ({ key: p.key, value: p.listenedMs, detail: tp("home.unit.plays", p.qualifiedPlays) }));
        if (chart && sum && sub && root.contains(sum)) { // live refresh: update text and chart in place
          sum.textContent = fmtDuration(total);
          sub.textContent = t("home.mod.activitySummary", { avg });
          chart.update(pts);
          return;
        }
        chart?.dispose();
        const chartHost = h("div", { className: "oh-chart-host" });
        sum = h("strong", {}, fmtDuration(total));
        sub = h("span", {}, t("home.mod.activitySummary", { avg }));
        replace(root, h("div", { className: "oh-activity" }, h("div", { className: "oh-activity-sum" }, sum, sub), chartHost));
        chart = mountChart(chartHost, pts, {
          kind: ctx.instance.config.chart === "bar" ? "bar" : "area", formatValue: (v) => fmtDuration(Math.round(v)), niceMax: niceDurationMax, ariaLabel: t("home.mod.activityAria"),
        });
      }, { direct: true });
      return () => { chart?.dispose(); dispose(); };
    },
  }),

  rankedModule("top-artists", "Top Artists", "topArtists", "artist", "artist", "home.mod.noArtists"),
  rankedModule("top-tracks", "Top Tracks", "topTracks", "track", "play", "home.mod.noTracks"),
  rankedModule("top-albums", "Top Albums", "topAlbums", "album", "album", "home.mod.noAlbums"),

  defineModule({
    type: "listening-heatmap", category: "analytics", pattern: "chart", name: "Listening Heatmap", icon: "calendar",
    size: [12, 3, 4, 2, 12, 4], config: [RANGE_FIELD], defaults: { range: "90d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "90d", (a, root) => {
      if (!a.calendarHeatmap.length) { replace(root, emptyBlock(t("home.mod.noActivity"), "calendar")); return; }
      replace(root, h("div", { className: "oh-heat" }, ...a.calendarHeatmap.slice(-120).map((c) =>
        h("i", { className: `oh-heat-cell l${c.level}`, title: `${c.dayKey} · ${fmtDuration(c.listenedMs)}` }))));
    }),
  }),

  defineModule({
    type: "listening-records", category: "analytics", pattern: "stats", name: "Listening Records", icon: "goals",
    size: [4, 3, 3, 2, 8, 5], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => {
      const r = a.records;
      replace(root, h("div", { className: "oh-stat-grid is-stack" },
        stat(t("home.rec.longestDay"), r.longestDay ? fmtDuration(r.longestDay.listenedMs) : "—", { hint: r.longestDay?.dayKey }),
        stat(t("home.rec.longestSession"), r.longestSession ? fmtDuration(r.longestSession.listenedMs) : "—"),
        stat(t("home.rec.longestStreak"), r.longestStreak ? tp("home.unit.days", r.longestStreak.days) : "—")));
    }),
  }),

  defineModule({
    type: "listening-trends", category: "analytics", pattern: "stats", name: "Listening Trends", icon: "insights",
    size: [6, 3, 3, 2, 12, 5], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => {
      const pct = (d: { pct: number | null } | null) => (d && d.pct !== null ? `${d.pct >= 0 ? "+" : ""}${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(d.pct * 100)}%` : "—");
      const base = (d: { pct: number | null } | null) => (d && d.pct !== null ? t("home.stat.vsPrevious") : t("home.stat.noBaseline"));
      replace(root, h("div", { className: "oh-stat-grid" },
        stat(t("home.trend.duration"), pct(a.trends.durationChange), { hint: base(a.trends.durationChange) }),
        stat(t("home.trend.plays"), pct(a.trends.frequencyChange), { hint: base(a.trends.frequencyChange) })));
    }, { comparison: true }),
  }),

  defineModule({
    type: "skip-rate", category: "analytics", pattern: "stats", name: "Skip Rate", icon: "next",
    size: [3, 2, 2, 2, 6, 3], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => replace(root, h("div", { className: "oh-stat-grid is-stack" },
      stat(t("home.mod.skipRate"), a.overview.totalEvents ? fmtPct(a.overview.skipRate) : "—", { hint: t("home.stat.ofEvents", { n: num(a.overview.skippedPlays), total: num(a.overview.totalEvents) }) })))),
  }),

  defineModule({
    type: "repeat-rate", category: "analytics", pattern: "stats", name: "Repeat Rate", icon: "repeat",
    size: [3, 2, 2, 2, 6, 3], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => replace(root, h("div", { className: "oh-stat-grid is-stack" },
      stat(t("home.mod.repeatRate"), a.overview.totalEvents ? fmtPct(a.overview.repeatRate) : "—", { hint: tp("home.unit.replays", a.overview.replayPlays) })))),
  }),

  defineModule({
    type: "discovery-stats", category: "analytics", pattern: "stats", name: "Discovery Statistics", icon: "navigation",
    size: [4, 2, 3, 2, 8, 3], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "30d", (a, root) => replace(root, h("div", { className: "oh-stat-grid" },
      stat(t("home.stat.uniqueTracks"), num(a.overview.uniqueTracks)), stat(t("home.stat.uniqueArtists"), num(a.overview.uniqueArtists)), stat(t("home.stat.uniqueAlbums"), num(a.overview.uniqueAlbums))))),
  }),

  defineModule({
    type: "listening-sessions", category: "analytics", pattern: "tracks", name: "Listening Sessions", icon: "history",
    size: [6, 3, 3, 2, 12, 6], config: [RANGE_FIELD], defaults: { range: "7d" }, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "7d", (a, root) => {
      if (!a.sessions.length) { replace(root, emptyBlock(t("home.mod.noSessions"), "history")); return; }
      const fmt = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" });
      replace(root, h("div", { className: "oh-list" }, ...a.sessions.slice(0, 6).map((s) => h("div", { className: "oh-row is-static" },
        h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-title oh-trunc" }, `${tp("home.unit.tracks", s.trackCount)} · ${s.topArtist}`), h("span", { className: "oh-row-sub" }, fmt.format(new Date(s.startTs)))),
        h("span", { className: "oh-row-trail" }, fmtDuration(s.listenedMs))))));
    }),
  }),

  defineModule({
    type: "most-active-hours", category: "analytics", pattern: "chart", name: "Most Active Hours", icon: "clock",
    size: [6, 3, 4, 2, 12, 4], config: [RANGE_FIELD], defaults: { range: "30d" }, deps: ["history"],
    render(ctx) {
      let chart: ChartHandle | null = null;
      let hostEl: HTMLElement | null = null;
      const dispose = bindAnalytics(ctx, "30d", (a, root) => {
        if (a.overview.totalListenedMs === 0) { chart?.dispose(); chart = null; hostEl = null; replace(root, emptyBlock(t("home.mod.noActivity"), "clock")); return; }
        const pts = a.hourlyDistribution.map((ms, hr) => ({ key: `${String(hr).padStart(2, "0")}:00`, value: ms }));
        if (chart && hostEl && root.contains(hostEl)) { chart.update(pts); return; }
        chart?.dispose();
        hostEl = h("div", { className: "oh-chart-host" });
        replace(root, h("div", { className: "oh-activity" }, hostEl));
        chart = mountChart(hostEl, pts, { kind: "bar", formatValue: (v) => fmtDuration(Math.round(v)), niceMax: niceDurationMax, ariaLabel: t("home.mod.hoursAria") });
      }, { direct: true });
      return () => { chart?.dispose(); dispose(); };
    },
  }),

  defineModule({
    type: "listening-streak", category: "analytics", pattern: "stats", name: "Listening Streak", icon: "goals",
    size: [3, 2, 2, 2, 6, 3], defaults: {}, deps: ["history"],
    render: (ctx) => bindAnalytics(ctx, "all", (a, root) => replace(root, h("div", { className: "oh-stat-grid is-stack" },
      stat(t("home.stat.streak"), tp("home.unit.days", a.records.currentStreak), { accent: true, hint: t("home.stat.best", { n: tp("home.unit.days", a.records.longestStreak?.days ?? 0) }) })))),
  }),

  defineModule({
    type: "genre-breakdown", category: "analytics", pattern: "stats", name: "Genre Breakdown", icon: "filter",
    size: [4, 3, 3, 2, 8, 5], deps: ["history"],
    render(ctx) { replace(ctx.container, emptyBlock(t("home.mod.genreUnavailable"), "filter")); },
  }),
];
