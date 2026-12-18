/**
 * Obsidian Music Analytics Workspace & Spotify Streaming History Importer.
 * Uses only real locally observed and user-imported data; never fabricates metrics.
 */
import { clear, h } from "../core/dom.ts";
import { dayKey, formatDate, formatDuration, formatNumber, formatPercent, startOfDay } from "../core/format.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { aggregate, resolveRange, series, toCSV, type RangeKey, type TopItem } from "./aggregate.ts";
import { convertAll, detectFormat, dropOverlaps } from "./importer.ts";
import type { HistoryService } from "../history/service.ts";
import type { ListenEvent } from "../history/tracker.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { Button, EmptyState, IconButton, openModal, Segmented, Select } from "../components/ui.ts";

const RANGES: RangeKey[] = ["today", "yesterday", "7d", "30d", "90d", "month", "prevMonth", "year", "all"];

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountAnalyticsWorkspace(
  host: HTMLElement,
  deps: { history: HistoryService; store: ConfigStore; platform: SpotifyPlatform; onClose: () => void },
): HTMLElement {
  let activeRange: RangeKey = "30d";
  let chartUnit: "day" | "week" | "month" = "day";
  let drill: { kind: "artist" | "track" | "album"; item: TopItem } | null = null;
  let cachedEvents: ListenEvent[] = [];

  const body = h("div", { class: "ob-ws-container" });
  const rangeSelect = Select(
    activeRange,
    RANGES.map((r) => [r, t(`an_range_${r}`)] as [RangeKey, string]),
    t("an_title"),
    (r) => {
      activeRange = r;
      drill = null;
      render();
    },
  );

  const header = h("header", { class: "ob-ws-header" },
    h("div", null, h("h1", null, t("an_title")), h("div", { style: "font-size:12.5px;color:var(--ob-subtext);margin-top:2px" }, t("an_subtitle"))),
    h("div", { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap" },
      rangeSelect,
      Button(t("an_import_btn"), () => openImporterModal(deps.history, deps.platform, () => loadAndRender()), { iconName: "import" }),
      Button(t("an_export_csv"), () => downloadText("obsidian-analytics.csv", toCSV(cachedEvents), "text/csv;charset=utf-8"), { iconName: "export" }),
      Button(t("an_export_json"), () => downloadText("obsidian-analytics.json", JSON.stringify(cachedEvents, null, 2), "application/json"), { iconName: "export" }),
      IconButton("close", t("close"), deps.onClose, { size: 20 }),
    ),
  );

  const ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("an_title") },
    h("div", { class: "ob-ws-main" }, header, h("div", { class: "ob-ws-scroll" }, body)),
  );

  let allEvents: ListenEvent[] = [];
  let earliestTs: number | null = null;

  const loadAndRender = async () => {
    clear(body);
    body.append(h("div", { class: "ob-empty" }, t("loading")));
    if (deps.history.db.supported) {
      [allEvents, earliestTs] = await Promise.all([deps.history.db.query(), deps.history.db.earliest()]);
    }
    render();
  };

  const render = () => {
    clear(body);
    const now = Date.now();
    const loc = locale();
    const { from, to } = resolveRange(activeRange, now);
    const inRange = allEvents.filter((e) => e.endTs >= from && e.endTs <= to);
    cachedEvents = inRange;

    const priorArtists = new Set<string>();
    for (const e of allEvents) if (e.endTs < from) for (const a of e.artists) priorArtists.add(a.uri || a.name);

    const agg = aggregate(inRange, priorArtists, 10);

    // Coverage banner
    body.append(h("div", { class: "ob-card", style: "display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12.5px;color:var(--ob-subtext)" },
      h("span", null, t("an_coverage", {
        observed: formatNumber(agg.observedEvents, loc),
        imported: formatNumber(agg.importedEvents, loc),
        since: earliestTs ? formatDate(earliestTs, loc) : "—",
      })),
      h("span", { class: "ob-badge is-accent" }, t("local_data_badge")),
    ));

    if (inRange.length === 0) {
      body.append(EmptyState("stats", t("an_empty_title"), t("an_empty_desc")));
      return;
    }

    // Drill-down view
    if (drill) {
      const sub = inRange.filter((e) =>
        drill!.kind === "artist" ? e.artists.some((a) => (a.uri || a.name) === drill!.item.key) :
        drill!.kind === "track" ? e.uri === drill!.item.key :
        (e.albumUri || `${e.album}|${e.artists[0]?.name ?? ""}`) === drill!.item.key,
      );
      const subAgg = aggregate(sub, new Set(), 10);
      body.append(
        h("div", { style: "display:flex;align-items:center;justify-content:space-between" },
          h("h2", { style: "margin:0;font-size:18px" }, t("an_drill_title", { name: drill.item.label })),
          Button(t("an_drill_close"), () => { drill = null; render(); }, { iconName: "back" }),
        ),
        h("div", { class: "ob-kpi-grid" },
          kpi(formatDuration(subAgg.totalMs, loc), t("an_m_time")),
          kpi(formatNumber(subAgg.starts, loc), t("an_m_starts")),
          kpi(formatPercent(subAgg.completionRate, loc), t("an_m_completion")),
          kpi(formatPercent(subAgg.skipRate, loc), t("an_m_skip")),
        ),
      );
      return;
    }

    // Period comparison (previous equal-length window)
    const span = to - from;
    const prevEvents = activeRange !== "all" && span > 0 ? allEvents.filter((e) => e.endTs >= from - span && e.endTs < from) : [];
    const prevAgg = prevEvents.length ? aggregate(prevEvents) : null;
    const delta = (cur: number, prev?: number) => {
      if (!prev || prev <= 0) return "";
      const d = Math.round(((cur - prev) / prev) * 100);
      return `${d >= 0 ? "+" : ""}${d}% ${t("an_compare_prev")}`;
    };

    const weekdayNames = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc, { weekday: "short" }).format(new Date(2024, 0, 1 + i)));

    body.append(h("div", { class: "ob-kpi-grid" },
      kpi(formatDuration(agg.totalMs, loc), t("an_m_time"), delta(agg.totalMs, prevAgg?.totalMs)),
      kpi(formatNumber(agg.starts, loc), t("an_m_starts"), delta(agg.starts, prevAgg?.starts)),
      kpi(formatNumber(agg.completed, loc), t("an_m_completed")),
      kpi(formatNumber(agg.partial, loc), t("an_m_partial")),
      kpi(formatNumber(agg.uniqueTracks, loc), t("an_m_tracks")),
      kpi(formatNumber(agg.uniqueArtists, loc), t("an_m_artists")),
      kpi(formatNumber(agg.uniqueAlbums, loc), t("an_m_albums")),
      kpi(formatDuration(agg.avgSessionMs, loc), t("an_m_avg_session")),
      kpi(formatDuration(agg.longestSessionMs, loc), t("an_m_longest_session")),
      kpi(formatPercent(agg.completionRate, loc), t("an_m_completion")),
      kpi(formatPercent(agg.skipRate, loc), t("an_m_skip")),
      kpi(formatPercent(agg.repeatRate, loc), t("an_m_repeat")),
      kpi(formatPercent(agg.diversity, loc), t("an_m_diversity")),
      kpi(formatNumber(agg.newArtists, loc), t("an_m_new_artists")),
      kpi(agg.peakHour !== null ? `${String(agg.peakHour).padStart(2, "0")}:00` : "—", t("an_m_peak_hour")),
      kpi(agg.peakWeekday !== null ? weekdayNames[agg.peakWeekday] : "—", t("an_m_peak_day")),
    ));

    // Listening Goals (optional)
    const cfg = deps.store.get();
    if (cfg.goalsEnabled) {
      const todayMs = allEvents.filter((e) => e.endTs >= startOfDay(now)).reduce((s, e) => s + e.listenedMs, 0);
      const weekMs = allEvents.filter((e) => e.endTs >= startOfDay(now - 6 * 86_400_000)).reduce((s, e) => s + e.listenedMs, 0);
      const bar = (label: string, cur: number, goal: number) => {
        const pct = Math.min(100, Math.round((cur / Math.max(1, goal)) * 100));
        return h("div", { style: "display:flex;flex-direction:column;gap:4px" },
          h("div", { style: "display:flex;justify-content:space-between;font-size:12.5px" }, h("span", null, label), h("span", null, `${Math.round(cur)} / ${goal} (${pct}%)`)),
          h("div", { style: "height:6px;border-radius:99px;background:var(--ob-surface-3);overflow:hidden" },
            h("div", { style: `height:100%;width:${pct}%;background:var(--ob-accent)` }),
          ),
        );
      };
      body.append(h("div", { class: "ob-card", style: "display:flex;flex-direction:column;gap:10px" },
        h("div", { class: "ob-card-title" }, t("an_goals_title")),
        bar(t("an_goal_daily"), todayMs / 60_000, cfg.goalDailyMin),
        bar(t("an_goal_weekly"), weekMs / 60_000, cfg.goalWeeklyMin),
      ));
    }

    // Activity trend chart (daily/weekly/monthly)
    const sFrom = activeRange === "all" ? (earliestTs ?? now - 30 * 86_400_000) : from;
    const pts = series(agg.byDay, sFrom, to, chartUnit).slice(-40);
    const maxMs = Math.max(1, ...pts.map((p) => p.ms));
    body.append(h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("an_chart_activity"),
        Segmented(chartUnit, [["day", t("an_unit_day")], ["week", t("an_unit_week")], ["month", t("an_unit_month")]], (u) => { chartUnit = u; render(); }),
      ),
      h("div", { class: "ob-bars" }, ...pts.map((p) =>
        h("div", { class: "ob-bar-col", title: `${p.label}: ${formatDuration(p.ms, loc)}` },
          h("div", { class: "ob-bar-fill", style: `height:${Math.round((p.ms / maxMs) * 100)}%` }),
        ),
      )),
    ));

    // Hourly & weekday charts
    const maxH = Math.max(1, ...agg.byHour);
    const maxW = Math.max(1, ...agg.byWeekday);
    body.append(h("div", { class: "ob-chart-grid" },
      h("div", { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("an_chart_hourly")),
        h("div", { class: "ob-bars" }, ...agg.byHour.map((v, hr) =>
          h("div", { class: "ob-bar-col", title: `${hr}:00 — ${formatDuration(v, loc)}` },
            h("div", { class: "ob-bar-fill", style: `height:${Math.round((v / maxH) * 100)}%` }),
            hr % 4 === 0 ? h("span", { class: "ob-bar-lbl" }, String(hr)) : h("span", { class: "ob-bar-lbl" }, ""),
          ),
        )),
      ),
      h("div", { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("an_chart_weekday")),
        h("div", { class: "ob-bars" }, ...agg.byWeekday.map((v, idx) =>
          h("div", { class: "ob-bar-col", title: `${weekdayNames[idx]} — ${formatDuration(v, loc)}` },
            h("div", { class: "ob-bar-fill", style: `height:${Math.round((v / maxW) * 100)}%` }),
            h("span", { class: "ob-bar-lbl" }, weekdayNames[idx]),
          ),
        )),
      ),
    ));

    // 16-week calendar heatmap
    const hmCols: HTMLElement[] = [];
    const todayStart = startOfDay(now);
    const hmMax = Math.max(1, ...agg.byDay.values());
    for (let w = 15; w >= 0; w--) {
      const cells: HTMLElement[] = [];
      for (let d = 0; d < 7; d++) {
        const ts = todayStart - (w * 7 + (6 - d)) * 86_400_000;
        const k = dayKey(ts);
        const ms = agg.byDay.get(k) ?? 0;
        const alpha = ms > 0 ? Math.max(0.18, Math.min(1, ms / hmMax)) : 0;
        cells.push(h("div", {
          class: "ob-hm-cell",
          title: `${k}: ${formatDuration(ms, loc)}`,
          style: alpha > 0 ? `background:rgba(var(--ob-accent-rgb), ${alpha.toFixed(2)})` : undefined,
        }));
      }
      hmCols.push(h("div", { class: "ob-hm-col" }, ...cells));
    }
    body.append(h("div", { class: "ob-card" }, h("div", { class: "ob-card-title" }, t("an_chart_heatmap")), h("div", { class: "ob-heatmap" }, ...hmCols)));

    // Top Artists / Tracks / Albums with drill-down
    const rankCard = (title: string, items: TopItem[], kind: "artist" | "track" | "album") =>
      h("div", { class: "ob-card" },
        h("div", { class: "ob-card-title" }, title),
        h("div", { class: "ob-rank-list" }, ...items.map((it, i) =>
          h("button", { type: "button", class: "ob-rank-row", onClick: () => { drill = { kind, item: it }; render(); } },
            h("span", { class: "ob-rank-num" }, String(i + 1)),
            h("div", { class: "ob-queue-meta" }, h("div", { class: "ob-queue-title" }, it.label), it.sub ? h("div", { class: "ob-queue-artist" }, it.sub) : null),
            h("span", { class: "ob-queue-dur" }, `${formatDuration(it.ms, loc)} · ${tp("plays", it.plays)}`),
          ),
        )),
      );

    body.append(h("div", { class: "ob-chart-grid" },
      rankCard(t("an_top_artists"), agg.topArtists, "artist"),
      rankCard(t("an_top_tracks"), agg.topTracks, "track"),
      rankCard(t("an_top_albums"), agg.topAlbums, "album"),
    ));
  };

  function kpi(val: string, lbl: string, deltaText?: string): HTMLElement {
    return h("div", { class: "ob-kpi" },
      h("span", { class: "ob-kpi-val" }, val),
      h("span", { class: "ob-kpi-lbl" }, lbl),
      deltaText ? h("span", { class: "ob-kpi-delta" }, deltaText) : null,
    );
  }

  host.append(ws);
  loadAndRender();
  return ws;
}

/** Local-only Spotify Streaming History JSON importer with preview, progress & cancellation. */
export function openImporterModal(history: HistoryService, platform: SpotifyPlatform, onDone: () => void): void {
  let controller: AbortController | null = null;
  let readyEvents: ListenEvent[] = [];
  const statusEl = h("div", { style: "font-size:13px;color:var(--ob-text)" }, "");
  const fileInp = h("input", { type: "file", accept: ".json,application/json", multiple: true });
  let importBtn: HTMLButtonElement;
  let closeFn: (() => void) | null = null;

  fileInp.addEventListener("change", async () => {
    const files = Array.from(fileInp.files ?? []);
    if (!files.length) return;
    controller?.abort();
    controller = new AbortController();
    readyEvents = [];
    importBtn.disabled = true;

    let totalValid = 0, totalInvalid = 0, totalNonMusic = 0, totalDupes = 0;
    const allParsed: ListenEvent[] = [];
    try {
      for (const f of files) {
        const text = await f.text();
        const json = JSON.parse(text);
        const fmt = detectFormat(json);
        if (fmt === "unknown") {
          statusEl.textContent = `${f.name}: ${t("imp_invalid_file")}`;
          return;
        }
        const { events, stats } = await convertAll(json, fmt, {
          now: Date.now(),
          signal: controller.signal,
          onProgress: (done, total) => {
            statusEl.textContent = t("imp_parsing", { done, total });
          },
        });
        totalValid += stats.valid;
        totalInvalid += stats.invalid;
        totalNonMusic += stats.skippedNonMusic;
        totalDupes += stats.duplicatesInFile;
        allParsed.push(...events);
      }
      const observed = history.db.supported ? await history.db.query({ source: "observed" }) : [];
      const { kept, overlaps } = dropOverlaps(allParsed, observed);
      readyEvents = kept;
      statusEl.textContent = t("imp_preview", { valid: kept.length, invalid: totalInvalid, nonmusic: totalNonMusic, dupes: totalDupes, overlaps });
      importBtn.disabled = kept.length === 0;
    } catch (e: any) {
      statusEl.textContent = e?.name === "AbortError" ? t("imp_cancelled") : t("imp_invalid_file");
    }
  });

  importBtn = Button(t("imp_start"), async () => {
    if (!readyEvents.length || !history.db.supported) return;
    importBtn.disabled = true;
    const existing = await history.db.existing(readyEvents.map((e) => e.id));
    const fresh = readyEvents.filter((e) => !existing.has(e.id));
    await history.db.put(fresh);
    history.invalidateSignals();
    platform.notify(t("imp_done", { n: fresh.length }));
    closeFn?.();
    onDone();
  }, { variant: "primary", iconName: "import", disabled: true });

  closeFn = openModal({
    title: t("imp_title"),
    body: h("div", { style: "display:flex;flex-direction:column;gap:12px" },
      h("p", { style: "margin:0" }, t("imp_desc")),
      fileInp,
      statusEl,
    ),
    actions: [
      Button(t("cancel"), () => { controller?.abort(); closeFn?.(); }),
      importBtn,
    ],
    onClose: () => controller?.abort(),
  });
}
