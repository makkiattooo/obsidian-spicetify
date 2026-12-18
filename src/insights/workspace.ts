/**
 * Obsidian Insights — Dedicated full-page local listening analytics workspace.
 */
import { h } from "../core/dom.ts";
import { fmtDuration, fmtPct } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { FullAnalytics, PeriodDelta, RankedItem, TimeRangePreset } from "../history/analytics.ts";
import { analyticsToCSV, parseImportPayloads, type ImportPreview } from "../history/importExport.ts";
import { downloadText, toCSV } from "../history/utils.ts";

export interface InsightsOpts {
  history: HistoryService;
  platform: SpotifyPlatform;
  store: ConfigStore;
  onClose: () => void;
  openSettings: (cat?: string) => void;
}

type InsightsTab = "overview" | "activity" | "rankings" | "records" | "data";

const RANGES: { id: TimeRangePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "thisMonth", label: "This month" },
  { id: "thisYear", label: "This year" },
  { id: "prevYear", label: "Previous year" },
  { id: "all", label: "All time" },
];

function fmtDelta(d: PeriodDelta | undefined): HTMLElement | null {
  if (!d) return null;
  if (d.pct === null) return h("span", { className: "ob-ins-delta is-neutral" }, "—");
  const sign = d.pct >= 0 ? "+" : "";
  return h("span", { className: `ob-ins-delta ${d.pct >= 0 ? "is-up" : "is-down"}` }, `${sign}${d.pct.toFixed(1)}%`);
}

export function mountInsightsWorkspace(host: HTMLElement, opts: InsightsOpts): HTMLElement {
  let activeTab: InsightsTab = "overview";
  let activeRange: TimeRangePreset = opts.store.get().insightsDefaultPeriod || "30d";
  let sortBy: "listenedMs" | "qualifiedPlays" = "listenedMs";
  let currentData: FullAnalytics | null = null;
  let importPreview: ImportPreview | null = null;
  let importAbort: AbortController | null = null;

  const root = h("section", {
    className: "ob-ws ob-insights",
    "data-ob-workspace": "insights",
    role: "region",
    "aria-label": "Obsidian Insights",
  });

  const body = h("div", { className: "ob-ins-body" });

  const renderKpi = (label: string, value: string, sub?: string, delta?: PeriodDelta) =>
    h(
      "div",
      { className: "ob-ins-kpi" },
      h("div", { className: "ob-ins-kpi-head" }, h("span", { className: "ob-ins-kpi-lbl" }, label), fmtDelta(delta)),
      h("div", { className: "ob-ins-kpi-val" }, value),
      sub ? h("div", { className: "ob-mod-muted" }, sub) : null,
    );

  const renderRankCard = (title: string, items: RankedItem[]) => {
    const maxMs = items[0]?.listenedMs || 1;
    return h(
      "div",
      { className: "ob-ins-card" },
      h("h3", { className: "ob-ins-card-title" }, title),
      items.length
        ? h(
            "div",
            { className: "ob-mod-list" },
            ...items.slice(0, 15).map((it, i) =>
              h(
                "button",
                {
                  className: "ob-mod-row ob-mod-rank-row",
                  type: "button",
                  onClick: () => {
                    if (!it.uri) return;
                    const p = opts.platform.uriToPath(it.uri);
                    if (p) {
                      opts.onClose();
                      opts.platform.navigate(p);
                    } else {
                      opts.platform.play(it.uri);
                    }
                  },
                },
                h("span", { className: "ob-mod-idx" }, String(i + 1)),
                h(
                  "div",
                  { className: "ob-mod-row-meta" },
                  h("div", { className: "ob-mod-row-title ob-trunc" }, it.name),
                  it.subtitle ? h("div", { className: "ob-mod-row-sub ob-trunc" }, it.subtitle) : null,
                  h("div", { className: "ob-mod-bar-track" }, h("div", { className: "ob-mod-bar-fill", style: `width:${Math.max(3, Math.round((it.listenedMs / maxMs) * 100))}%` })),
                ),
                h("span", { className: "ob-mod-muted" }, sortBy === "qualifiedPlays" ? `${it.qualifiedPlays} plays` : fmtDuration(it.listenedMs)),
              ),
            ),
          )
        : h("div", { className: "ob-mod-empty" }, "No data for this period"),
    );
  };

  const renderTab = async () => {
    if (!opts.store.get().historyEnabled && activeTab !== "data") {
      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-card" },
          h("h3", { className: "ob-ins-card-title" }, "Listening History is Paused"),
          h("p", { className: "ob-mod-sub" }, "Obsidian collects listening statistics strictly locally in IndexedDB. Enable Listening History in Settings to record playback."),
          h("button", { className: "ob-home-btn is-active", type: "button", onClick: () => opts.openSettings("history") }, "Open History Settings"),
        ),
      );
      return;
    }

    const a = currentData ?? (await opts.history.getAnalytics(activeRange, { sortBy }));
    currentData = a;

    if (activeTab === "overview") {
      const o = a.overview;
      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-kpi-grid" },
          renderKpi("Total Listening Time", fmtDuration(o.totalListenedMs), `Observed ${fmtDuration(o.observedMs)} · Imported ${fmtDuration(o.importedMs)}`, o.deltas?.listenedMs),
          renderKpi("Qualified Plays", String(o.qualifiedPlays), `${o.totalEvents} total playback events`, o.deltas?.qualifiedPlays),
          renderKpi("Unique Tracks", String(o.uniqueTracks), `${o.uniqueAlbums} albums`, o.deltas?.uniqueTracks),
          renderKpi("Unique Artists", String(o.uniqueArtists), undefined, o.deltas?.uniqueArtists),
          renderKpi("Avg / Day", fmtDuration(o.avgDailyMs), `${a.window.days} day window`),
          renderKpi("Avg Session", fmtDuration(o.avgSessionMs), `${o.sessionCount} sessions`),
          renderKpi("Completion Rate", fmtPct(o.completionRate), `${o.completedPlays} completed`),
          renderKpi("Skip Rate", fmtPct(o.skipRate), `${o.skippedPlays} skipped`),
          renderKpi("Repeat Rate", fmtPct(o.repeatRate), `${o.replayPlays} replays`),
        ),
        h(
          "div",
          { className: "ob-ins-grid-2" },
          renderRankCard("Top Tracks", a.topTracks.slice(0, 8)),
          renderRankCard("Top Artists", a.topArtists.slice(0, 8)),
        ),
      );
    } else if (activeTab === "activity") {
      const maxDay = Math.max(1, ...a.dailySeries.map((d) => d.listenedMs));
      const maxHour = Math.max(1, ...a.hourlyDistribution);
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const maxWd = Math.max(1, ...a.weekdayDistribution);

      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-card" },
          h("h3", { className: "ob-ins-card-title" }, "Daily Listening Activity"),
          a.dailySeries.length
            ? h(
                "div",
                { className: "ob-mod-bars ob-ins-bars" },
                ...a.dailySeries.slice(-60).map((d) =>
                  h("div", { className: "ob-mod-bar-col", title: `${d.key}: ${fmtDuration(d.listenedMs)} (${d.qualifiedPlays} plays)` }, h("div", { className: "ob-mod-bar-v", style: `height:${Math.max(4, Math.round((d.listenedMs / maxDay) * 100))}%` })),
                ),
              )
            : h("div", { className: "ob-mod-empty" }, "No activity in this period"),
        ),
        h(
          "div",
          { className: "ob-ins-grid-2" },
          h(
            "div",
            { className: "ob-ins-card" },
            h("h3", { className: "ob-ins-card-title" }, "Hourly Distribution (00:00–23:00)"),
            h(
              "div",
              { className: "ob-mod-bars ob-ins-bars-sm" },
              ...a.hourlyDistribution.map((ms, hr) =>
                h("div", { className: "ob-mod-bar-col", title: `${String(hr).padStart(2, "0")}:00 — ${fmtDuration(ms)}` }, h("div", { className: "ob-mod-bar-v", style: `height:${Math.max(3, Math.round((ms / maxHour) * 100))}%` })),
              ),
            ),
          ),
          h(
            "div",
            { className: "ob-ins-card" },
            h("h3", { className: "ob-ins-card-title" }, "Day of Week"),
            h(
              "div",
              { className: "ob-mod-bars ob-ins-bars-sm" },
              ...a.weekdayDistribution.map((ms, i) =>
                h("div", { className: "ob-mod-bar-col", title: `${dayNames[i]}: ${fmtDuration(ms)}` }, h("div", { className: "ob-mod-bar-v", style: `height:${Math.max(3, Math.round((ms / maxWd) * 100))}%` })),
              ),
            ),
          ),
        ),
        h(
          "div",
          { className: "ob-ins-card" },
          h("h3", { className: "ob-ins-card-title" }, "Calendar Activity Heatmap"),
          a.calendarHeatmap.length
            ? h("div", { className: "ob-mod-heatmap" }, ...a.calendarHeatmap.map((c) => h("div", { className: `ob-heat-cell ob-heat-${c.level}`, title: `${c.dayKey}: ${fmtDuration(c.listenedMs)}` })))
            : h("div", { className: "ob-mod-empty" }, "No calendar activity yet"),
        ),
        h(
          "div",
          { className: "ob-ins-card" },
          h("h3", { className: "ob-ins-card-title" }, "Recent Listening Sessions"),
          a.sessions.length
            ? h(
                "div",
                { className: "ob-mod-list" },
                ...a.sessions.slice(0, 12).map((s) =>
                  h(
                    "div",
                    { className: "ob-mod-row" },
                    h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title" }, `${s.trackCount} tracks · ${s.topArtist}`), h("div", { className: "ob-mod-row-sub" }, new Date(s.startTs).toLocaleString())),
                    h("span", { className: "ob-mod-muted" }, fmtDuration(s.listenedMs)),
                  ),
                ),
              )
            : h("div", { className: "ob-mod-empty" }, "No sessions recorded"),
        ),
      );
    } else if (activeTab === "rankings") {
      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-grid-2" },
          renderRankCard("Top Tracks", a.topTracks),
          renderRankCard("Top Artists", a.topArtists),
          renderRankCard("Top Albums", a.topAlbums),
          renderRankCard("Most Replayed Tracks", a.mostReplayedTracks),
          renderRankCard("Recently Discovered Artists", a.recentlyDiscoveredArtists),
          renderRankCard("Most Skipped Tracks (min 3 events)", a.mostSkippedTracks),
        ),
      );
    } else if (activeTab === "records") {
      const r = a.records;
      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-kpi-grid" },
          renderKpi("Longest Listening Day", r.longestDay ? fmtDuration(r.longestDay.listenedMs) : "—", r.longestDay?.dayKey),
          renderKpi("Longest Session", r.longestSession ? fmtDuration(r.longestSession.listenedMs) : "—", r.longestSession ? `${r.longestSession.trackCount} tracks` : undefined),
          renderKpi("Most Active Week", r.mostActiveWeek ? fmtDuration(r.mostActiveWeek.listenedMs) : "—", r.mostActiveWeek?.weekKey),
          renderKpi("Most Active Month", r.mostActiveMonth ? fmtDuration(r.mostActiveMonth.listenedMs) : "—", r.mostActiveMonth?.monthKey),
          renderKpi("Longest Streak", r.longestStreak ? `${r.longestStreak.days} days` : "0 days", r.longestStreak ? `${r.longestStreak.startDay} → ${r.longestStreak.endDay}` : undefined),
          renderKpi("Current Streak", `${r.currentStreak} days`),
        ),
        h(
          "div",
          { className: "ob-ins-card" },
          h("h3", { className: "ob-ins-card-title" }, "Artist Listening Shifts vs Previous Period"),
          a.trends.artistShifts.length
            ? h(
                "div",
                { className: "ob-mod-list" },
                ...a.trends.artistShifts.map((s) =>
                  h(
                    "div",
                    { className: "ob-mod-row" },
                    h("div", { className: "ob-mod-row-title" }, s.name),
                    h("span", { className: `ob-ins-delta ${s.diffMs >= 0 ? "is-up" : "is-down"}` }, `${s.diffMs >= 0 ? "+" : "-"}${fmtDuration(Math.abs(s.diffMs))}`),
                  ),
                ),
              )
            : h("div", { className: "ob-mod-empty" }, "Not enough data to compare periods"),
        ),
      );
    } else if (activeTab === "data") {
      const stats = await opts.history.storageStats();
      const statusEl = h("div", { className: "ob-mod-muted" }, "");
      const fileInput = h("input", {
        type: "file",
        accept: ".json,application/json",
        multiple: true,
        style: "display:none",
        onChange: async () => {
          const files = Array.from(fileInput.files ?? []);
          if (!files.length) return;
          const payloads = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
          importPreview = parseImportPayloads(payloads, opts.history.currentAccountHash);
          void renderTab();
        },
      });

      const previewBox = importPreview
        ? h(
            "div",
            { className: "ob-ins-preview" },
            h("div", { className: "ob-mod-title" }, `Detected format: ${importPreview.format}`),
            h("div", { className: "ob-mod-sub" }, `Valid records: ${importPreview.validEvents.length} · Invalid: ${importPreview.invalidCount} · Total duration: ${fmtDuration(importPreview.totalListenedMs)}`),
            h("div", { className: "ob-mod-muted" }, "Sensitive fields (IP address, user agent, country, device ID) are stripped locally and never stored."),
            h(
              "div",
              { className: "ob-mod-chips" },
              h(
                "button",
                {
                  className: "ob-home-btn is-active",
                  type: "button",
                  onClick: async () => {
                    if (!importPreview) return;
                    importAbort = new AbortController();
                    try {
                      const res = await opts.history.importEvents(importPreview.validEvents, {
                        signal: importAbort.signal,
                        onProgress: (done, total) => {
                          statusEl.textContent = `Importing ${done} / ${total}…`;
                        },
                      });
                      statusEl.textContent = `Imported ${res.imported} events (${res.skippedDuplicates} duplicates skipped).`;
                      importPreview = null;
                      currentData = null;
                      void renderTab();
                    } catch (e) {
                      statusEl.textContent = `Import cancelled or failed: ${e instanceof Error ? e.message : "error"}`;
                    } finally {
                      importAbort = null;
                    }
                  },
                },
                "Confirm & Import",
              ),
              h(
                "button",
                {
                  className: "ob-home-btn",
                  type: "button",
                  onClick: () => {
                    importAbort?.abort();
                    importPreview = null;
                    void renderTab();
                  },
                },
                "Cancel",
              ),
            ),
          )
        : null;

      body.replaceChildren(
        h(
          "div",
          { className: "ob-ins-grid-2" },
          h(
            "div",
            { className: "ob-ins-card" },
            h("h3", { className: "ob-ins-card-title" }, "Import Spotify Listening History"),
            h("p", { className: "ob-mod-sub" }, "Supports Spotify Extended Streaming History (Streaming_History_Audio_*.json), Account Data (StreamingHistory*.json), and Obsidian JSON exports. 100% local."),
            fileInput,
            h("button", { className: "ob-home-btn", type: "button", onClick: () => fileInput.click() }, icon("import", { size: 16 }), "Select JSON Files"),
            previewBox,
            statusEl,
          ),
          h(
            "div",
            { className: "ob-ins-card" },
            h("h3", { className: "ob-ins-card-title" }, "Export & Local Storage"),
            h("div", { className: "ob-mod-sub" }, `Stored events: ${stats.eventCount.toLocaleString()} · Daily aggregates: ${stats.dailyAggregateCount.toLocaleString()} · Est. ${(stats.estimatedBytes / 1024).toFixed(1)} KB`),
            h(
              "div",
              { className: "ob-mod-chips" },
              h("button", { className: "ob-home-btn", type: "button", onClick: async () => { const all = await opts.history.db.query(); downloadText(`obsidian-history-${Date.now()}.json`, JSON.stringify(all, null, 2), "application/json"); } }, icon("export", { size: 16 }), "History JSON"),
              h("button", { className: "ob-home-btn", type: "button", onClick: async () => { const all = await opts.history.db.query(); downloadText(`obsidian-history-${Date.now()}.csv`, toCSV(all), "text/csv"); } }, icon("export", { size: 16 }), "History CSV"),
              h("button", { className: "ob-home-btn", type: "button", onClick: () => downloadText(`obsidian-insights-${activeRange}.json`, JSON.stringify(a, null, 2), "application/json") }, icon("export", { size: 16 }), "Stats JSON"),
              h("button", { className: "ob-home-btn", type: "button", onClick: () => downloadText(`obsidian-insights-${activeRange}.csv`, analyticsToCSV(a), "text/csv") }, icon("export", { size: 16 }), "Stats CSV"),
            ),
            h(
              "div",
              { className: "ob-mod-chips" },
              h("button", { className: "ob-home-btn", type: "button", onClick: async () => { await opts.history.rebuildAggregates(); currentData = null; statusEl.textContent = "Aggregates rebuilt."; void renderTab(); } }, icon("refresh", { size: 16 }), "Rebuild Aggregates"),
              h("button", { className: "ob-home-btn is-danger", type: "button", onClick: async () => { await opts.history.db.deleteSource("imported"); opts.history.invalidateSignals(); currentData = null; void renderTab(); } }, icon("delete", { size: 16 }), "Delete Imported"),
              h("button", { className: "ob-home-btn is-danger", type: "button", onClick: async () => { await opts.history.db.deleteSource("all"); opts.history.invalidateSignals(); currentData = null; void renderTab(); } }, icon("delete", { size: 16 }), "Delete All History"),
            ),
          ),
        ),
      );
    }
  };

  const tabs: { id: InsightsTab; label: string }[] = [
    { id: "overview", label: t("insights.tab.overview") },
    { id: "activity", label: t("insights.tab.activity") },
    { id: "rankings", label: t("insights.tab.rankings") },
    { id: "records", label: t("insights.tab.records") },
    { id: "data", label: t("insights.tab.data") },
  ];

  const tabBar = h(
    "div",
    { className: "ob-ins-tabs" },
    ...tabs.map((tb) =>
      h(
        "button",
        {
          className: `ob-ins-tab${tb.id === activeTab ? " is-active" : ""}`,
          type: "button",
          onClick: (e: Event) => {
            activeTab = tb.id;
            tabBar.querySelectorAll(".ob-ins-tab").forEach((b) => b.classList.remove("is-active"));
            (e.currentTarget as HTMLElement).classList.add("is-active");
            void renderTab();
          },
        },
        tb.label,
      ),
    ),
  );

  const rangeSelect = h(
    "select",
    {
      className: "ob-home-select",
      "aria-label": "Time range",
      onChange: (e: Event) => {
        activeRange = (e.target as HTMLSelectElement).value as TimeRangePreset;
        currentData = null;
        void renderTab();
      },
    },
    ...RANGES.map((r) => h("option", { value: r.id, selected: r.id === activeRange }, r.label)),
  );

  const sortSelect = h(
    "select",
    {
      className: "ob-home-select",
      "aria-label": "Sort rankings by",
      onChange: (e: Event) => {
        sortBy = (e.target as HTMLSelectElement).value as "listenedMs" | "qualifiedPlays";
        currentData = null;
        void renderTab();
      },
    },
    h("option", { value: "listenedMs", selected: true }, "By duration"),
    h("option", { value: "qualifiedPlays" }, "By qualified plays"),
  );

  const header = h(
    "header",
    { className: "ob-ins-header" },
    h("div", { className: "ob-ins-title-wrap" }, icon("insights", { size: 20 }), h("h1", { className: "ob-home-title" }, t("insights.title"))),
    h(
      "div",
      { className: "ob-home-actions" },
      rangeSelect,
      sortSelect,
      h("button", { className: "ob-home-btn", type: "button", onClick: () => opts.onClose() }, icon("close", { size: 16 }), "Close"),
    ),
  );

  root.replaceChildren(header, tabBar, body);
  host.append(root);
  void renderTab();
  return root;
}
