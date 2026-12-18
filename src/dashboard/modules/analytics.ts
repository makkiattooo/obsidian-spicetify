/**
 * Analytics Dashboard Modules (16):
 * listening-today, listening-overview, listening-activity, top-artists, top-tracks,
 * top-albums, listening-heatmap, listening-records, listening-trends, skip-rate,
 * repeat-rate, discovery-stats, listening-sessions, most-active-hours,
 * listening-streak, genre-breakdown.
 */
import { h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration, fmtPct } from "../../core/format.ts";
import type { FullAnalytics, RankedItem, TimeRangePreset } from "../../history/analytics.ts";
import type { ModuleConfigField, ModuleDefinition, ModuleRenderContext } from "../types.ts";

const RANGE_FIELD: ModuleConfigField = {
  key: "range",
  label: "Time range",
  type: "select",
  options: [
    { value: "today", label: "Today" },
    { value: "7d", label: "Last 7 days" },
    { value: "30d", label: "Last 30 days" },
    { value: "90d", label: "Last 90 days" },
    { value: "thisYear", label: "This year" },
    { value: "all", label: "All time" },
  ],
};

function disabledState(ctx: ModuleRenderContext): HTMLElement {
  return h(
    "div",
    { className: "ob-mod-empty" },
    h("div", {}, "Local listening history is disabled."),
    h("button", { className: "ob-mod-btn", type: "button", onClick: () => ctx.deps.openSettings("history") }, "History Settings"),
  );
}

function emptyState(text: string): HTMLElement {
  return h("div", { className: "ob-mod-empty" }, text);
}

function bindAnalytics(
  ctx: ModuleRenderContext,
  defaultRange: TimeRangePreset,
  renderData: (a: FullAnalytics, root: HTMLElement) => void,
): () => void {
  const scope = new Scope(`mod:${ctx.instance.type}`);
  const root = h("div", { className: "ob-mod-fill" }, emptyState("Loading…"));
  ctx.container.replaceChildren(root);
  let alive = true;

  const load = async () => {
    if (!ctx.deps.store.get().historyEnabled) {
      root.replaceChildren(disabledState(ctx));
      return;
    }
    const range = (ctx.instance.config.range as TimeRangePreset) || defaultRange;
    const sortBy = (ctx.instance.config.sortBy as "listenedMs" | "qualifiedPlays") || "listenedMs";
    const a = await ctx.deps.history.getAnalytics(range, { sortBy });
    if (!alive) return;
    renderData(a, root);
  };

  void load();
  scope.add(ctx.deps.history.events.on("changed", () => void load()));
  return () => {
    alive = false;
    scope.dispose();
  };
}

function renderRankedList(ctx: ModuleRenderContext, items: RankedItem[], limit: number, emptyMsg: string): HTMLElement {
  if (!items.length) return emptyState(emptyMsg);
  const maxMs = items[0]?.listenedMs || 1;
  return h(
    "div",
    { className: "ob-mod-list" },
    ...items.slice(0, limit).map((it, idx) =>
      h(
        "button",
        {
          className: "ob-mod-row ob-mod-rank-row",
          type: "button",
          onClick: () => {
            if (!it.uri) return;
            const p = ctx.deps.platform.uriToPath(it.uri);
            if (p) ctx.deps.platform.navigate(p);
            else ctx.deps.platform.play(it.uri);
          },
        },
        h("span", { className: "ob-mod-idx" }, String(idx + 1)),
        h(
          "div",
          { className: "ob-mod-row-meta" },
          h("div", { className: "ob-mod-row-title ob-trunc" }, it.name),
          it.subtitle ? h("div", { className: "ob-mod-row-sub ob-trunc" }, it.subtitle) : null,
          h("div", { className: "ob-mod-bar-track" }, h("div", { className: "ob-mod-bar-fill", style: `width:${Math.max(4, Math.round((it.listenedMs / maxMs) * 100))}%` })),
        ),
        h("span", { className: "ob-mod-muted" }, fmtDuration(it.listenedMs)),
      ),
    ),
  );
}

export const ANALYTICS_MODULES: ModuleDefinition[] = [
  {
    type: "listening-today",
    category: "analytics",
    name: "Listening Today",
    description: "Today's observed listening time, qualified plays, and unique tracks.",
    icon: "stats",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 8, h: 4 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "today", (a, root) => {
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-kpi-grid" },
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, fmtDuration(a.overview.totalListenedMs)), h("div", { className: "ob-mod-muted" }, "Listened today")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(a.overview.qualifiedPlays)), h("div", { className: "ob-mod-muted" }, "Qualified plays")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(a.overview.uniqueTracks)), h("div", { className: "ob-mod-muted" }, "Unique tracks")),
          ),
        );
      });
    },
  },

  {
    type: "listening-overview",
    category: "analytics",
    name: "Listening Overview",
    description: "Key metrics summary with period-over-period comparison.",
    icon: "insights",
    defaultSize: { w: 12, h: 2 },
    minSize: { w: 6, h: 2 },
    maxSize: { w: 12, h: 4 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        const o = a.overview;
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-kpi-grid ob-mod-kpi-wide" },
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, fmtDuration(o.totalListenedMs)), h("div", { className: "ob-mod-muted" }, "Total time")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(o.qualifiedPlays)), h("div", { className: "ob-mod-muted" }, "Qualified plays")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(o.uniqueTracks)), h("div", { className: "ob-mod-muted" }, "Tracks")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(o.uniqueArtists)), h("div", { className: "ob-mod-muted" }, "Artists")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, fmtPct(o.completionRate)), h("div", { className: "ob-mod-muted" }, "Completion")),
          ),
        );
      });
    },
  },

  {
    type: "listening-activity",
    category: "analytics",
    name: "Listening Activity",
    description: "Daily listening duration bar chart over the selected period.",
    icon: "stats",
    defaultSize: { w: 8, h: 3 },
    minSize: { w: 4, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        if (!a.dailySeries.length) {
          root.replaceChildren(emptyState("No activity recorded in this period"));
          return;
        }
        const pts = a.dailySeries.slice(-30);
        const maxMs = pts.reduce((m, p) => Math.max(m, p.listenedMs), 1);
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-bars" },
            ...pts.map((p) =>
              h(
                "div",
                { className: "ob-mod-bar-col", title: `${p.key}: ${fmtDuration(p.listenedMs)} (${p.qualifiedPlays} plays)` },
                h("div", { className: "ob-mod-bar-v", style: `height:${Math.max(4, Math.round((p.listenedMs / maxMs) * 100))}%` }),
              ),
            ),
          ),
        );
      });
    },
  },

  {
    type: "top-artists",
    category: "analytics",
    name: "Top Artists",
    description: "Most listened artists ranked by listening duration or plays.",
    icon: "artist",
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [RANGE_FIELD, { key: "limit", label: "Limit", type: "number", min: 3, max: 20, step: 1 }],
    defaultConfig: { range: "30d", limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(renderRankedList(ctx, a.topArtists, Number(ctx.instance.config.limit) || 6, "No artist history yet"));
      });
    },
  },

  {
    type: "top-tracks",
    category: "analytics",
    name: "Top Tracks",
    description: "Most listened tracks ranked by listening duration or plays.",
    icon: "play",
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [RANGE_FIELD, { key: "limit", label: "Limit", type: "number", min: 3, max: 20, step: 1 }],
    defaultConfig: { range: "30d", limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(renderRankedList(ctx, a.topTracks, Number(ctx.instance.config.limit) || 6, "No track history yet"));
      });
    },
  },

  {
    type: "top-albums",
    category: "analytics",
    name: "Top Albums",
    description: "Most listened albums ranked by listening duration.",
    icon: "album",
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [RANGE_FIELD, { key: "limit", label: "Limit", type: "number", min: 3, max: 20, step: 1 }],
    defaultConfig: { range: "30d", limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(renderRankedList(ctx, a.topAlbums, Number(ctx.instance.config.limit) || 6, "No album history yet"));
      });
    },
  },

  {
    type: "listening-heatmap",
    category: "analytics",
    name: "Listening Heatmap",
    description: "Calendar intensity heatmap of daily listening activity.",
    icon: "calendar",
    defaultSize: { w: 12, h: 3 },
    minSize: { w: 4, h: 2 },
    maxSize: { w: 12, h: 4 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "90d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "90d", (a, root) => {
        if (!a.calendarHeatmap.length) {
          root.replaceChildren(emptyState("No listening activity for heatmap"));
          return;
        }
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-heatmap" },
            ...a.calendarHeatmap.slice(-90).map((c) =>
              h("div", { className: `ob-heat-cell ob-heat-${c.level}`, title: `${c.dayKey}: ${fmtDuration(c.listenedMs)}` }),
            ),
          ),
        );
      });
    },
  },

  {
    type: "listening-records",
    category: "analytics",
    name: "Listening Records",
    description: "Personal bests: longest day, longest session, and best streak.",
    icon: "goals",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 8, h: 5 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        const r = a.records;
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-list" },
            h("div", { className: "ob-mod-row" }, h("span", { className: "ob-mod-row-title" }, "Longest day"), h("span", { className: "ob-mod-muted" }, r.longestDay ? `${fmtDuration(r.longestDay.listenedMs)} (${r.longestDay.dayKey})` : "—")),
            h("div", { className: "ob-mod-row" }, h("span", { className: "ob-mod-row-title" }, "Longest session"), h("span", { className: "ob-mod-muted" }, r.longestSession ? fmtDuration(r.longestSession.listenedMs) : "—")),
            h("div", { className: "ob-mod-row" }, h("span", { className: "ob-mod-row-title" }, "Longest streak"), h("span", { className: "ob-mod-muted" }, r.longestStreak ? `${r.longestStreak.days}d` : "0d")),
          ),
        );
      });
    },
  },

  {
    type: "listening-trends",
    category: "analytics",
    name: "Listening Trends",
    description: "Period-over-period shifts in listening duration and frequency.",
    icon: "insights",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 5 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        const d = a.trends.durationChange;
        const f = a.trends.frequencyChange;
        const fmtD = (pct: number | null) => (pct === null ? "No prior baseline" : `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`);
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-kpi-grid" },
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, d ? fmtD(d.pct) : "—"), h("div", { className: "ob-mod-muted" }, "Duration vs prior")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, f ? fmtD(f.pct) : "—"), h("div", { className: "ob-mod-muted" }, "Plays vs prior")),
          ),
        );
      });
    },
  },

  {
    type: "skip-rate",
    category: "analytics",
    name: "Skip Rate",
    description: "Percentage of tracks skipped before completion.",
    icon: "next",
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 6, h: 3 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(
          h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, fmtPct(a.overview.skipRate)), h("div", { className: "ob-mod-muted" }, `${a.overview.skippedPlays} of ${a.overview.totalEvents} events`)),
        );
      });
    },
  },

  {
    type: "repeat-rate",
    category: "analytics",
    name: "Repeat Rate",
    description: "Share of consecutive track replays in your listening history.",
    icon: "repeat",
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 6, h: 3 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(
          h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, fmtPct(a.overview.repeatRate)), h("div", { className: "ob-mod-muted" }, `${a.overview.replayPlays} replays`)),
        );
      });
    },
  },

  {
    type: "discovery-stats",
    category: "analytics",
    name: "Discovery Statistics",
    description: "Unique tracks, artists, and albums explored in the period.",
    icon: "navigation",
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 8, h: 3 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-kpi-grid" },
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(a.overview.uniqueTracks)), h("div", { className: "ob-mod-muted" }, "Tracks")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(a.overview.uniqueArtists)), h("div", { className: "ob-mod-muted" }, "Artists")),
            h("div", { className: "ob-mod-kpi" }, h("div", { className: "ob-mod-kpi-val" }, String(a.overview.uniqueAlbums)), h("div", { className: "ob-mod-muted" }, "Albums")),
          ),
        );
      });
    },
  },

  {
    type: "listening-sessions",
    category: "analytics",
    name: "Listening Sessions",
    description: "Recent continuous listening sessions and average duration.",
    icon: "history",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "7d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "7d", (a, root) => {
        if (!a.sessions.length) {
          root.replaceChildren(emptyState("No listening sessions recorded"));
          return;
        }
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-list" },
            ...a.sessions.slice(0, 6).map((s) =>
              h(
                "div",
                { className: "ob-mod-row" },
                h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title" }, `${s.trackCount} tracks · ${s.topArtist}`), h("div", { className: "ob-mod-row-sub" }, new Date(s.startTs).toLocaleString())),
                h("span", { className: "ob-mod-muted" }, fmtDuration(s.listenedMs)),
              ),
            ),
          ),
        );
      });
    },
  },

  {
    type: "most-active-hours",
    category: "analytics",
    name: "Most Active Hours",
    description: "24-hour distribution of your listening time.",
    icon: "clock",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 4, h: 2 },
    maxSize: { w: 12, h: 4 },
    configSchema: [RANGE_FIELD],
    defaultConfig: { range: "30d" },
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "30d", (a, root) => {
        const maxH = Math.max(1, ...a.hourlyDistribution);
        if (a.overview.totalListenedMs === 0) {
          root.replaceChildren(emptyState("No hourly activity yet"));
          return;
        }
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-bars" },
            ...a.hourlyDistribution.map((ms, hr) =>
              h(
                "div",
                { className: "ob-mod-bar-col", title: `${String(hr).padStart(2, "0")}:00 — ${fmtDuration(ms)}` },
                h("div", { className: "ob-mod-bar-v", style: `height:${Math.max(4, Math.round((ms / maxH) * 100))}%` }),
              ),
            ),
          ),
        );
      });
    },
  },

  {
    type: "listening-streak",
    category: "analytics",
    name: "Listening Streak",
    description: "Current consecutive listening days and all-time best streak.",
    icon: "goals",
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 6, h: 3 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["history"],
    render(ctx) {
      return bindAnalytics(ctx, "all", (a, root) => {
        root.replaceChildren(
          h(
            "div",
            { className: "ob-mod-kpi" },
            h("div", { className: "ob-mod-kpi-val" }, `${a.records.currentStreak}d`),
            h("div", { className: "ob-mod-muted" }, `Best: ${a.records.longestStreak?.days ?? 0}d`),
          ),
        );
      });
    },
  },

  {
    type: "genre-breakdown",
    category: "analytics",
    name: "Genre Breakdown",
    description: "Displays genre distribution only when reliable genre metadata is available.",
    icon: "filter",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 8, h: 5 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["history"],
    render(ctx) {
      ctx.container.replaceChildren(
        emptyState("Genre metadata is not reliably exposed by the local Spotify desktop player API. Obsidian does not fabricate genre classifications."),
      );
    },
  },
];
