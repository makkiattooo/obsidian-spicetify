/**
 * Obsidian Insights — full-page local listening analytics workspace.
 * Presentation uses the same system as the redesigned Home (kit.ts rows/tiles/states, chart.ts SVG charts,
 * heatmap.ts calendar). Everything user-visible goes through i18n; data refreshes live while playing.
 */
import { replace, h } from "../core/dom.ts";
import { fmtDuration, fmtPct } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { FullAnalytics, RankedItem, TimeRangePreset } from "../history/analytics.ts";
import { analyticsToCSV, parseImportPayloads, type ImportPreview } from "../history/importExport.ts";
import { downloadText, toCSV } from "../history/utils.ts";
import { mountChart, niceDurationMax, type ChartHandle, type ChartPoint } from "../dashboard/chart.ts";
import { mountHeatmap } from "../dashboard/heatmap.ts";
import { deltaChip, emptyBlock, errorBlock, mediaRow, sectionTitle, skeleton, statTile } from "../dashboard/kit.ts";
import { confirmDialog } from "../components/ui.ts";
import { denseDaily } from "./series.ts";

export interface InsightsOpts {
  history: HistoryService;
  platform: SpotifyPlatform;
  store: ConfigStore;
  onClose: () => void;
  openSettings: (cat?: string) => void;
}

type InsightsTab = "overview" | "activity" | "rankings" | "records" | "data";

const RANGES: TimeRangePreset[] = ["today", "yesterday", "7d", "30d", "90d", "thisMonth", "thisYear", "prevYear", "all"];
const num = (n: number): string => new Intl.NumberFormat(locale()).format(n);

export function mountInsightsWorkspace(host: HTMLElement, opts: InsightsOpts): { el: HTMLElement; dispose(): void } {
  let activeTab: InsightsTab = "overview";
  let activeRange: TimeRangePreset = opts.store.get().insightsDefaultPeriod || "30d";
  let sortBy: "listenedMs" | "qualifiedPlays" = "listenedMs";
  let importPreview: ImportPreview | null = null;
  let importAbort: AbortController | null = null;
  let charts: ChartHandle[] = [];
  let seq = 0;
  let hasData = false;
  let lastData: FullAnalytics | null = null;
  let statusText = "";
  let shownSig = "";

  const root = h("section", { className: "ob-ws ob-insights oh-ins", "data-ob-workspace": "insights", role: "region", "aria-label": t("insights.title") });
  const body = h("div", { className: "ob-ins-body oh-ins-body", "aria-live": "off" });
  const p = opts.platform;

  const disposeCharts = () => { for (const c of charts) c.dispose(); charts = []; };

  const open = (it: RankedItem) => {
    if (!it.uri) return;
    const path = p.uriToPath(it.uri);
    if (path) { opts.onClose(); p.navigate(path); } else p.play(it.uri);
  };

  const rankCard = (title: string, items: RankedItem[], kind: "artist" | "track" | "album", limit = 15): HTMLElement => {
    const max = items[0]?.listenedMs || 1;
    const img = (it: RankedItem) => (!it.uri ? null : kind === "artist" ? p.artistImage(it.uri) : kind === "track" ? p.trackImage(it.uri) : p.albumImage(it.uri));
    return h("section", { className: "oh-ins-card" }, sectionTitle(title),
      items.length
        ? h("div", { className: "oh-list" }, ...items.slice(0, limit).map((it, i) => mediaRow({
            rank: i + 1, title: it.name, subtitle: it.subtitle || undefined, round: kind === "artist",
            trailing: sortBy === "qualifiedPlays" ? tp("home.unit.plays", it.qualifiedPlays) : fmtDuration(it.listenedMs),
            bar: sortBy === "qualifiedPlays" ? it.qualifiedPlays / (items[0]?.qualifiedPlays || 1) : it.listenedMs / max,
            fallback: kind === "artist" ? "artist" : kind === "track" ? "play" : "album", image: img(it),
            onOpen: () => open(it), onPlay: it.uri ? () => p.play(it.uri) : undefined,
          })))
        : emptyBlock(t("ins.noData"), kind === "artist" ? "artist" : "album"));
  };

  const mountPoints = (hostEl: HTMLElement, pts: ChartPoint[], kind: "area" | "bar", aria: string) => {
    if (!hostEl.isConnected) return; // the refresh turned out to change nothing
    charts.push(mountChart(hostEl, pts, { kind, formatValue: (v) => fmtDuration(Math.round(v)), niceMax: niceDurationMax, ariaLabel: aria }));
  };
  const chartCard = (title: string, aria: string, pts: ChartPoint[], kind: "area" | "bar", empty: boolean, tall = false): HTMLElement => {
    const hostEl = h("div", { className: `oh-chart-host${tall ? " is-tall" : ""}` });
    const card = h("section", { className: "oh-ins-card" }, sectionTitle(title), empty ? emptyBlock(t("home.mod.noActivity"), "stats") : hostEl);
    if (!empty) queueMicrotask(() => mountPoints(hostEl, pts, kind, aria));
    return card;
  };

  const kpiGrid = (...tiles: HTMLElement[]) => h("div", { className: "oh-ins-kpis" }, ...tiles);

  const renderOverview = (a: FullAnalytics): HTMLElement[] => {
    const o = a.overview, d = o.deltas;
    return [
      kpiGrid(
        statTile({ label: t("ins.k.total"), value: fmtDuration(o.totalListenedMs), delta: d?.listenedMs, accent: true, hint: t("ins.k.observed", { a: fmtDuration(o.observedMs), b: fmtDuration(o.importedMs) }) }),
        statTile({ label: t("home.stat.qualifiedPlays"), value: num(o.qualifiedPlays), delta: d?.qualifiedPlays, hint: t("ins.k.events", { n: num(o.totalEvents) }) }),
        statTile({ label: t("home.stat.uniqueTracks"), value: num(o.uniqueTracks), delta: d?.uniqueTracks, hint: t("ins.k.albums", { n: num(o.uniqueAlbums) }) }),
        statTile({ label: t("home.stat.uniqueArtists"), value: num(o.uniqueArtists), delta: d?.uniqueArtists }),
        statTile({ label: t("ins.k.avgDay"), value: fmtDuration(o.avgDailyMs), hint: tp("home.unit.days", a.window.days) }),
        statTile({ label: t("ins.k.avgSession"), value: fmtDuration(o.avgSessionMs), hint: t("ins.k.sessions", { n: num(o.sessionCount) }) }),
        statTile({ label: t("ins.k.completion"), value: fmtPct(o.completionRate), hint: t("ins.k.completed", { n: num(o.completedPlays) }) }),
        statTile({ label: t("home.mod.skipRate"), value: fmtPct(o.skipRate), hint: t("ins.k.skipped", { n: num(o.skippedPlays) }) }),
        statTile({ label: t("home.mod.repeatRate"), value: fmtPct(o.repeatRate), hint: t("ins.k.replays", { n: num(o.replayPlays) }) })),
      h("div", { className: "oh-ins-cols" }, rankCard(t("ins.c.topTracks"), a.topTracks, "track", 8), rankCard(t("ins.c.topArtists"), a.topArtists, "artist", 8)),
    ];
  };

  const renderActivity = (a: FullAnalytics): HTMLElement[] => {
    const days = denseDaily(a, Date.now());
    const hasAny = a.overview.totalListenedMs > 0;
    const long = days.length > 150;
    const series: ChartPoint[] = long
      ? a.monthlySeries.map((m) => ({ key: m.key, value: m.listenedMs, detail: tp("home.unit.plays", m.qualifiedPlays) }))
      : days.map((d) => ({ key: d.key, value: d.listenedMs, detail: tp("home.unit.plays", d.qualifiedPlays) }));
    const total = a.overview.totalListenedMs;
    const avg = days.length ? total / days.length : 0;
    const loc = locale();
    const wd = new Intl.DateTimeFormat(loc, { weekday: "short" });
    // weekdayDistribution is Sunday-first; show Monday-first
    const wdPts: ChartPoint[] = [1, 2, 3, 4, 5, 6, 0].map((i) => ({ key: wd.format(new Date(2024, 0, 7 + i)), value: a.weekdayDistribution[i] ?? 0 }));
    const hrPts: ChartPoint[] = a.hourlyDistribution.map((ms, hr) => ({ key: `${String(hr).padStart(2, "0")}:00`, value: ms }));
    const dt = new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const longest = a.sessions.reduce((m, s) => Math.max(m, s.listenedMs), 1);
    return [
      h("section", { className: "oh-ins-card" }, sectionTitle(long ? t("ins.c.monthly") : t("ins.c.daily")),
        hasAny ? h("p", { className: "oh-ins-sum" }, h("strong", {}, fmtDuration(total)), h("span", {}, t("home.mod.activitySummary", { avg: fmtDuration(Math.round(avg)) }))) : null,
        (() => { const hostEl = h("div", { className: "oh-chart-host is-tall" }); if (hasAny) queueMicrotask(() => mountPoints(hostEl, series, "area", t("ins.c.daily"))); return hasAny ? hostEl : emptyBlock(t("home.mod.noActivity"), "stats"); })()),
      h("div", { className: "oh-ins-cols" },
        chartCard(t("ins.c.hourly"), t("ins.c.hourly"), hrPts, "bar", !hasAny),
        chartCard(t("ins.c.weekday"), t("ins.c.weekday"), wdPts, "bar", !hasAny)),
      h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.c.heatmap")), hasAny ? mountHeatmap(days) : emptyBlock(t("home.mod.noActivity"), "calendar")),
      h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.c.sessions")),
        a.sessions.length
          ? h("div", { className: "oh-list" }, ...a.sessions.slice(0, 12).map((s) => h("div", { className: "oh-row is-static oh-sess" },
              h("span", { className: "oh-sess-icon", "aria-hidden": "true" }, icon("history", { size: 20 })),
              h("span", { className: "oh-row-meta" },
                h("span", { className: "oh-row-title oh-trunc" }, s.topArtist || t("ins.unknownArtist")),
                h("span", { className: "oh-row-sub" }, `${dt.format(new Date(s.startTs))} · ${tp("home.unit.tracks", s.trackCount)}`),
                h("span", { className: "oh-row-bar" }, h("i", { style: `width:${Math.max(4, Math.round((s.listenedMs / longest) * 100))}%` }))),
              h("span", { className: "oh-row-trail" }, fmtDuration(s.listenedMs)))))
          : emptyBlock(t("home.mod.noSessions"), "history")),
    ];
  };

  const renderRankings = (a: FullAnalytics): HTMLElement[] => [
    h("div", { className: "oh-ins-cols" },
      rankCard(t("ins.c.topTracks"), a.topTracks, "track"), rankCard(t("ins.c.topArtists"), a.topArtists, "artist"),
      rankCard(t("ins.c.topAlbums"), a.topAlbums, "album"), rankCard(t("ins.c.mostReplayed"), a.mostReplayedTracks, "track"),
      rankCard(t("ins.c.recentArtists"), a.recentlyDiscoveredArtists, "artist"), rankCard(t("ins.c.mostSkipped"), a.mostSkippedTracks, "track")),
  ];

  const renderRecords = (a: FullAnalytics): HTMLElement[] => {
    const r = a.records;
    const dash = "—";
    const loc = locale();
    const monthFmt = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" });
    const dayFmt = new Intl.DateTimeFormat(loc, { dateStyle: "medium" });
    const fmtDay = (k?: string) => (k && /^\d{4}-\d{2}-\d{2}$/.test(k) ? dayFmt.format(new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)))) : k);
    const fmtMonth = (k?: string) => (k && /^\d{4}-\d{2}$/.test(k) ? monthFmt.format(new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1)) : k);
    return [
      kpiGrid(
        statTile({ label: t("home.rec.longestDay"), value: r.longestDay ? fmtDuration(r.longestDay.listenedMs) : dash, hint: fmtDay(r.longestDay?.dayKey) }),
        statTile({ label: t("home.rec.longestSession"), value: r.longestSession ? fmtDuration(r.longestSession.listenedMs) : dash, hint: r.longestSession ? tp("home.unit.tracks", r.longestSession.trackCount) : undefined }),
        statTile({ label: t("ins.rec.week"), value: r.mostActiveWeek ? fmtDuration(r.mostActiveWeek.listenedMs) : dash, hint: r.mostActiveWeek?.weekKey }),
        statTile({ label: t("ins.rec.month"), value: r.mostActiveMonth ? fmtDuration(r.mostActiveMonth.listenedMs) : dash, hint: fmtMonth(r.mostActiveMonth?.monthKey) }),
        statTile({ label: t("home.rec.longestStreak"), value: tp("home.unit.days", r.longestStreak?.days ?? 0), hint: r.longestStreak ? `${fmtDay(r.longestStreak.startDay)} → ${fmtDay(r.longestStreak.endDay)}` : undefined }),
        statTile({ label: t("ins.rec.current"), value: tp("home.unit.days", r.currentStreak) })),
      h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.c.shifts")),
        a.trends.artistShifts.length
          ? h("div", { className: "oh-list" }, ...a.trends.artistShifts.map((s) => h("div", { className: "oh-row is-static" },
              h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-title oh-trunc" }, s.name)),
              h("span", { className: `oh-delta ${s.diffMs >= 0 ? "is-up" : "is-down"}` }, `${s.diffMs >= 0 ? "+" : "−"}${fmtDuration(Math.abs(s.diffMs))}`))))
          : emptyBlock(t("ins.c.shiftsEmpty"), "insights")),
    ];
  };

  const renderData = async (a: FullAnalytics | null): Promise<HTMLElement[]> => {
    const stats = await opts.history.storageStats();
    const statusEl = h("p", { className: "oh-ins-status", role: "status" }, statusText);
    const setStatus = (s: string) => { statusText = s; statusEl.textContent = s; };
    const refresh = () => { lastData = null; void load(true); };
    const fileInput = h("input", { type: "file", accept: ".json,application/json", multiple: true, style: "display:none", "aria-label": t("ins.d.select"),
      onChange: async () => {
        const files = Array.from(fileInput.files ?? []);
        if (!files.length) return;
        const payloads = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
        importPreview = parseImportPayloads(payloads, opts.history.currentAccountHash);
        void load(true);
      } });
    const btn = (label: string, iconName: Parameters<typeof icon>[0], onClick: () => void, cls = "oh-btn-secondary") =>
      h("button", { className: `oh-btn ${cls}`, type: "button", onClick }, icon(iconName, { size: 16 }), label);
    const previewBox = importPreview ? h("div", { className: "oh-ins-preview" },
      h("strong", {}, t("ins.d.format", { f: importPreview.format })),
      h("span", {}, t("ins.d.counts", { v: num(importPreview.validEvents.length), i: num(importPreview.invalidCount), d: fmtDuration(importPreview.totalListenedMs) })),
      h("span", { className: "oh-ins-muted" }, t("ins.d.stripped")),
      h("div", { className: "oh-ins-actions" },
        h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: async () => {
          if (!importPreview) return;
          importAbort = new AbortController();
          try {
            const res = await opts.history.importEvents(importPreview.validEvents, { signal: importAbort.signal, onProgress: (done, total) => setStatus(t("ins.d.importing", { done: num(done), total: num(total) })) });
            setStatus(t("ins.d.imported", { n: num(res.imported), d: num(res.skippedDuplicates) }));
            importPreview = null;
            refresh();
          } catch { setStatus(t("ins.d.importFailed")); } finally { importAbort = null; }
        } }, t("ins.d.confirm")),
        h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => { importAbort?.abort(); importPreview = null; void load(true); } }, t("ins.d.cancel")))) : null;
    const del = (labelKey: string, confirmKey: string, run: () => Promise<void>) => btn(t(labelKey), "delete", async () => {
      if (!(await confirmDialog(t(labelKey), t(confirmKey), true))) return;
      await run(); refresh();
    }, "oh-btn-danger");
    return [h("div", { className: "oh-ins-cols" },
      h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.d.importTitle")), h("p", { className: "oh-ins-muted" }, t("ins.d.importBody")), fileInput,
        h("div", { className: "oh-ins-actions" }, btn(t("ins.d.select"), "import", () => fileInput.click())), previewBox, statusEl),
      h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.d.exportTitle")),
        h("p", { className: "oh-ins-muted" }, t("ins.d.storage", { e: num(stats.eventCount), d: num(stats.dailyAggregateCount), kb: new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(stats.estimatedBytes / 1024) })),
        h("div", { className: "oh-ins-actions" },
          btn(t("ins.d.historyJson"), "export", async () => downloadText(`obsidian-history-${Date.now()}.json`, JSON.stringify(await opts.history.db.query(), null, 2), "application/json")),
          btn(t("ins.d.historyCsv"), "export", async () => downloadText(`obsidian-history-${Date.now()}.csv`, toCSV(await opts.history.db.query()), "text/csv")),
          a ? btn(t("ins.d.statsJson"), "export", () => downloadText(`obsidian-insights-${activeRange}.json`, JSON.stringify(a, null, 2), "application/json")) : null,
          a ? btn(t("ins.d.statsCsv"), "export", () => downloadText(`obsidian-insights-${activeRange}.csv`, analyticsToCSV(a), "text/csv")) : null),
        h("div", { className: "oh-ins-actions" },
          btn(t("ins.d.rebuild"), "refresh", async () => { await opts.history.rebuildAggregates(); setStatus(t("ins.d.rebuilt")); refresh(); }),
          del("ins.d.deleteImported", "ins.d.deleteImportedConfirm", () => opts.history.deleteHistory("imported")),
          del("ins.d.deleteAll", "ins.d.deleteAllConfirm", () => opts.history.deleteHistory("all")))))];
  };

  /** Fetch + render. `force` re-renders even when only live numbers changed (tab/range/sort change). */
  const load = async (force = false): Promise<void> => {
    if (!root.isConnected && hasData) return;
    const my = ++seq;
    if (!opts.store.get().historyEnabled && activeTab !== "data") {
      disposeCharts();
      replace(body, h("section", { className: "oh-ins-card" }, sectionTitle(t("ins.paused.title")), h("p", { className: "oh-ins-muted" }, t("ins.paused.body")),
        h("div", { className: "oh-ins-actions" }, h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => opts.openSettings("history") }, t("ins.paused.open")))));
      return;
    }
    if (!hasData || force) replace(body, skeleton(4));
    try {
      const a = lastData && !force ? lastData : await opts.history.getAnalytics(activeRange, { sortBy });
      if (my !== seq) return;
      lastData = a;
      const nodes = activeTab === "overview" ? renderOverview(a) : activeTab === "activity" ? renderActivity(a) : activeTab === "rankings" ? renderRankings(a) : activeTab === "records" ? renderRecords(a) : await renderData(a);
      if (my !== seq) return;
      // Live refreshes that change nothing visible leave the page (hover, focus, chart tooltips) alone.
      const sig = `${activeTab}|${nodes.map((n) => n.textContent).join("|")}`;
      if (!force && hasData && sig === shownSig) return;
      shownSig = sig;
      const top = root.scrollTop;
      disposeCharts();
      replace(body, ...nodes);
      root.scrollTop = top;
      hasData = true;
    } catch {
      if (my !== seq) return;
      replace(body, errorBlock(t("home.state.error"), () => void load(true)));
    }
  };

  // Live updates: a listen finished (changed) or the playing track advanced (live). Throttled; stops once the workspace is closed.
  let liveTimer = 0;
  let lastLive = 0;
  const onHistory = () => {
    if (!root.isConnected) { off(); return; }
    if (activeTab === "data" || document.hidden) return;
    const wait = Math.max(0, 15_000 - (Date.now() - lastLive));
    if (liveTimer) return;
    liveTimer = window.setTimeout(() => { liveTimer = 0; lastLive = Date.now(); lastData = null; void load(); }, wait);
  };
  const offs = [opts.history.events.on("changed", onHistory), opts.history.events.on("live", onHistory)];
  const off = () => { for (const f of offs) f(); window.clearTimeout(liveTimer); disposeCharts(); importAbort?.abort(); };

  const tabs: { id: InsightsTab; label: string }[] = [
    { id: "overview", label: t("insights.tab.overview") },
    { id: "activity", label: t("insights.tab.activity") },
    { id: "rankings", label: t("insights.tab.rankings") },
    { id: "records", label: t("insights.tab.records") },
    { id: "data", label: t("insights.tab.data") },
  ];
  const tabBar = h("div", { className: "ob-ins-tabs oh-ins-tabs", role: "tablist", "aria-label": t("insights.title") },
    ...tabs.map((tb) => h("button", { className: `ob-ins-tab${tb.id === activeTab ? " is-active" : ""}`, type: "button", role: "tab", "aria-selected": String(tb.id === activeTab), onClick: (e: Event) => {
      activeTab = tb.id; hasData = false;
      tabBar.querySelectorAll(".ob-ins-tab").forEach((b) => { b.classList.remove("is-active"); b.setAttribute("aria-selected", "false"); });
      (e.currentTarget as HTMLElement).classList.add("is-active");
      (e.currentTarget as HTMLElement).setAttribute("aria-selected", "true");
      void load(true);
    } }, tb.label)));

  tabBar.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...tabBar.querySelectorAll<HTMLButtonElement>(".ob-ins-tab")];
    const next = all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length];
    next?.focus();
    next?.click();
  });

  const chips = h("div", { className: "oh-ins-chips", role: "group", "aria-label": t("ins.rangeLabel") },
    ...RANGES.map((r) => h("button", { className: `oh-chip${r === activeRange ? " is-active" : ""}`, type: "button", "aria-pressed": String(r === activeRange), onClick: (e: Event) => {
      activeRange = r; lastData = null;
      chips.querySelectorAll(".oh-chip").forEach((b) => { b.classList.remove("is-active"); b.setAttribute("aria-pressed", "false"); });
      (e.currentTarget as HTMLElement).classList.add("is-active");
      (e.currentTarget as HTMLElement).setAttribute("aria-pressed", "true");
      void load(true);
    } }, t(`ins.r.${r}`))));

  const sortSelect = h("select", { className: "oh-select", "aria-label": t("ins.sortLabel"), onChange: (e: Event) => {
    sortBy = (e.target as HTMLSelectElement).value as typeof sortBy; lastData = null; void load(true);
  } }, h("option", { value: "listenedMs", selected: true }, t("ins.sort.duration")), h("option", { value: "qualifiedPlays" }, t("ins.sort.plays")));

  const header = h("header", { className: "ob-ins-header oh-ins-header" },
    h("div", { className: "ob-ins-title-wrap" }, icon("insights", { size: 24 }), h("h1", { className: "oh-home-title" }, t("insights.title"))),
    h("div", { className: "oh-home-actions" }, sortSelect,
      h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => opts.onClose() }, icon("close", { size: 16 }), t("ins.close"))));

  replace(root, header, h("div", { className: "oh-ins-toolbar" }, tabBar, chips), body);
  host.append(root);
  void load(true);
  return { el: root, dispose: off };
}
