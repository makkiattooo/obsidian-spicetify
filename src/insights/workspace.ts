/**
 * Insights: analytics over the listening history recorded (or imported) on this computer.
 * One period, one source and one optional subject (track, artist, album, playlist) narrow every view the same way, so a
 * detail view is the same analytics over fewer listens and its numbers always add up with the overview.
 */
import { h, type Child } from "../core/dom.ts";
import { fmtDuration, fmtPct, formatDate, formatRelative } from "../core/format.ts";
import type { IconName } from "../icons/map.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { AnalyticsFilter, FullAnalytics, PeriodDelta, RankedItem, TimeRangePreset } from "../history/analytics.ts";
import type { ListenEvent } from "../history/tracker.ts";
import { analyticsToCSV, parseImportPayloads, type ImportPreview } from "../history/importExport.ts";
import { downloadText, toCSV } from "../history/utils.ts";
import { mountChart, niceDurationMax, niceMax, type ChartHandle, type ChartPoint } from "../dashboard/chart.ts";
import { mountHeatmap } from "../dashboard/heatmap.ts";
import { artwork, deltaChip, errorBlock, mediaRow, skeleton } from "../dashboard/kit.ts";
import { rhythm } from "../dashboard/modules/analytics.ts";
import { morph } from "../dashboard/morph.ts";
import { Button, confirmDialog, EmptyState, IconButton, Segmented, Select } from "../components/ui.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import { alignPrevious, denseDaily, keyOf, parseDay } from "./series.ts";

export interface InsightsOpts {
  history: HistoryService;
  platform: SpotifyPlatform;
  store: ConfigStore;
  onClose: () => void;
  openSettings: (cat?: string) => void;
  initialTab?: InsightsTab;
}

export type InsightsTab = "overview" | "rankings" | "time" | "trends" | "discoveries" | "records" | "history" | "data";
type Kind = NonNullable<AnalyticsFilter["kind"]>;
type Metric = "listenedMs" | "qualifiedPlays";
type Subject = { kind: Kind; id: string; uri: string; name: string; subtitle: string };

const TABS: readonly InsightsTab[] = ["overview", "rankings", "time", "trends", "discoveries", "records", "history", "data"];
const RANGES: readonly TimeRangePreset[] = ["today", "yesterday", "7d", "30d", "90d", "thisMonth", "thisYear", "prevYear", "all", "custom"];
const KIND_ICON: Record<Kind, IconName> = { track: "play", artist: "artist", album: "album", playlist: "playlist" };
const PAGE = 100;

const num = (n: number): string => new Intl.NumberFormat(locale()).format(n);
const dash = "—";

export function mountInsightsWorkspace(host: HTMLElement, opts: InsightsOpts): { el: HTMLElement; dispose(): void } {
  const { platform: p, history, store } = opts;
  let tab: InsightsTab = opts.initialTab ?? "overview";
  let range: TimeRangePreset = tab === "history" ? "all" : store.get().insightsDefaultPeriod;
  let custom = { from: Date.now() - 29 * 86_400_000, to: Date.now() };
  let metric: Metric = "listenedMs";
  let source: "all" | "observed" | "imported" = "all";
  let kind: Kind = "track";
  let step: "day" | "week" | "month" = "day";
  let text = "";
  let shown = PAGE;
  let subject: Subject | null = null;
  let preview: ImportPreview | null = null;
  let importAbort: AbortController | null = null;
  let status = "";
  let seq = 0;
  let disposed = false;
  const charts = new Map<string, { host: HTMLElement; handle: ChartHandle | null; used: boolean }>();

  const root = h("section", { class: "oh-ins", "data-ob-workspace": "insights", role: "region", "aria-label": t("insights.title") });
  const head = h("header", { class: "ins-head" });
  const bar = h("div", { class: "ins-bar" });
  const body = h("div", { class: "ins-body", "aria-live": "off" });
  root.append(head, bar, body);

  const filter = (withText = false): AnalyticsFilter | undefined => {
    const f: AnalyticsFilter = { source: source === "all" ? undefined : source, kind: subject?.kind, id: subject?.id, text: withText && text ? text : undefined };
    return f.source || f.kind || f.text ? f : undefined;
  };
  const value = (x: { listenedMs: number; qualifiedPlays: number }) => (metric === "listenedMs" ? x.listenedMs : x.qualifiedPlays);
  const show = (v: number) => (metric === "listenedMs" ? fmtDuration(Math.round(v)) : num(Math.round(v)));
  const showItem = (x: { listenedMs: number; qualifiedPlays: number }) => (metric === "listenedMs" ? fmtDuration(x.listenedMs) : tp("home.unit.plays", x.qualifiedPlays));
  const day = (k: string) => formatDate(parseDay(k).getTime(), locale(), { dateStyle: "medium" });

  /* ---------- pieces ---------- */
  const card = (title: string, content: Child | Child[], o: { note?: string; action?: Child; cls?: string } = {}) =>
    h("section", { class: `ins-card ${o.cls ?? ""}`.trim() }, h("div", { class: "ins-card-head" }, h("h2", null, title), o.action ?? null), o.note ? h("p", { class: "ins-note" }, o.note) : null, ...(Array.isArray(content) ? content : [content]));
  const none = (msg = t("ins.noData"), ic: IconName = "stats") => EmptyState(ic, msg);

  /** A chart that stays mounted through live refreshes: only its data changes. */
  const chart = (id: string, pts: ChartPoint[], type: "area" | "bar", label: string, format = show, axis = metric === "listenedMs" ? niceDurationMax : niceMax) => {
    const key = `${id}:${type}:${metric}`;
    let c = charts.get(key);
    if (!c) charts.set(key, (c = { host: h("div", { class: "oh-chart-host ins-chart", "data-key": `chart:${key}` }), handle: null, used: true }));
    c.used = true;
    const mine = c;
    if (mine.handle) mine.handle.update(pts);
    else queueMicrotask(() => { if (!disposed && mine.host.isConnected) mine.handle = mountChart(mine.host, pts, { kind: type, formatValue: format, niceMax: axis, ariaLabel: label }); });
    return mine.host;
  };

  const figures = (...items: (readonly [string, string, (PeriodDelta | null | undefined)?, string?] | null)[]) =>
    h("dl", { class: "ins-figures" }, ...items.filter((x) => !!x).map(([label, v, delta, hint]) => h("div", null, h("dt", null, label), h("dd", null, v, deltaChip(delta)), hint ? h("small", null, hint) : null)));

  const image = (k: Kind, uri: string): Promise<string> | null => (!uri ? null : k === "artist" ? p.artistImage(uri) : k === "track" ? p.trackImage(uri) : k === "album" ? p.albumImage(uri) : p.describe(uri).then((d) => d?.image ?? ""));
  const names = new Map<string, { name: string; subtitle: string }>();
  /** Playlist names are not part of the recorded history: they come from Spotify, once per playlist. */
  const nameOf = (it: RankedItem, k: Kind): { name: string; subtitle: string } => {
    if (it.name || k !== "playlist") return { name: it.name || t("unknown_track"), subtitle: it.subtitle };
    if (/:collection$/.test(it.uri)) return { name: t("page.liked"), subtitle: "" };
    const known = names.get(it.uri);
    if (known) return known;
    void p.describe(it.uri).then((d) => { names.set(it.uri, d ? { name: d.name, subtitle: d.subtitle } : { name: t("ins.playlistGone"), subtitle: "" }); if (!disposed) void load(); }, () => {});
    return { name: "…", subtitle: "" };
  };

  const open = (s: Subject) => { subject = s; tab = "overview"; text = ""; shown = PAGE; void load(true); };
  const row = (it: RankedItem, k: Kind, i: number, max: number, trailing = showItem(it)) => {
    const n = nameOf(it, k);
    return mediaRow({ key: `${k}:${it.id}:${n.name}`, rank: i + 1, title: n.name, subtitle: n.subtitle || undefined, round: k === "artist", trailing, bar: max > 0 ? value(it) / max : 0, fallback: KIND_ICON[k], image: image(k, it.uri),
      onOpen: () => open({ kind: k, id: it.id, uri: it.uri, ...n }), onPlay: it.uri ? () => p.play(it.uri) : undefined, menu: it.uri ? (e) => openEntityMenu({ platform: p, store }, it.uri, e) : undefined });
  };
  const listOf = (a: FullAnalytics, k: Kind) => (k === "track" ? a.topTracks : k === "artist" ? a.topArtists : k === "album" ? a.topAlbums : a.topPlaylists);
  const ranking = (title: string, items: RankedItem[], k: Kind, limit: number, more = true, trailing?: (it: RankedItem) => string) => {
    const max = items.reduce((m, x) => Math.max(m, value(x)), 0);
    return card(title, items.length ? h("div", { class: "ins-list" }, ...items.slice(0, limit).map((it, i) => row(it, k, i, max, trailing?.(it)))) : none(undefined, KIND_ICON[k]),
      { action: more && items.length > limit ? Button(t("ins.showAll"), () => { kind = k; tab = "rankings"; shown = PAGE; void load(true); }, { variant: "ghost" }) : undefined });
  };

  const series = (a: FullAnalytics): { pts: ChartPoint[]; unit: "day" | "week" | "month" } => {
    const from = since && !a.previous ? keyOf(new Date(since)) : ""; // before the first recorded listen there is nothing to draw
    const days = denseDaily(a, Date.now(), 5000).filter((d) => d.key >= from);
    const unit = tab === "trends" ? step : days.length > 150 ? "month" : "day";
    if (unit !== "day") return { unit, pts: (unit === "week" ? a.weeklySeries : a.monthlySeries).map((x) => ({ key: x.key, value: value(x), detail: metric === "listenedMs" ? tp("home.unit.plays", x.qualifiedPlays) : fmtDuration(x.listenedMs) })) };
    const before = a.previous ? alignPrevious(days, a.previousDaily, a.previous.from) : null;
    return { unit, pts: days.map((d, i) => ({ key: d.key, value: value(d), compare: before ? value(before[i]) : undefined,
      detail: before ? t("ins.before", { v: show(value(before[i])) }) : metric === "listenedMs" ? tp("home.unit.plays", d.qualifiedPlays) : fmtDuration(d.listenedMs) })) };
  };
  const hours = (a: FullAnalytics) => a.hourlyDistribution.map((ms, i) => ({ key: `${String(i).padStart(2, "0")}:00`, value: ms }));
  const legend = (a: FullAnalytics) => (a.previous ? h("p", { class: "ins-legend" }, h("i", null), t("ins.legend.now"), h("i", { class: "is-dashed" }), t("ins.legend.before", { a: formatDate(a.previous.from, locale(), { dateStyle: "medium" }), b: formatDate(a.previous.to, locale(), { dateStyle: "medium" }) })) : null);

  /* ---------- views ---------- */
  const overview = (a: FullAnalytics, whole: FullAnalytics | null): Child[] => {
    const o = a.overview, d = o.deltas;
    if (!o.totalEvents) return [none(t(subject ? "ins.noSubject" : "ins.noData"))];
    const s = series(a), peak = a.hourlyDistribution.indexOf(Math.max(...a.hourlyDistribution));
    const items = subject ? listOf(a, subject.kind)[0] : null;
    return [
      card(t("ins.listening"), [
        h("p", { class: "ins-hero" }, h("strong", null, metric === "listenedMs" ? fmtDuration(o.totalListenedMs) : tp("home.unit.plays", o.qualifiedPlays)), deltaChip(metric === "listenedMs" ? d?.listenedMs : d?.qualifiedPlays),
          h("span", null, metric === "listenedMs" ? tp("home.unit.plays", o.qualifiedPlays) : fmtDuration(o.totalListenedMs))),
        chart("main", s.pts, "area", t("ins.listening")), s.unit === "day" ? legend(a) : null]),
      figures(
        subject && whole ? [t("ins.share"), fmtPct(whole.overview.totalListenedMs ? o.totalListenedMs / whole.overview.totalListenedMs : 0), null, t("ins.shareHint")] : [t("ins.k.avgDay"), fmtDuration(o.avgDailyMs), null, tp("home.unit.days", a.window.days)],
        subject?.kind === "track" ? null : [t("home.stat.uniqueTracks"), num(o.uniqueTracks), d?.uniqueTracks],
        subject?.kind === "track" || subject?.kind === "artist" ? null : [t("home.stat.uniqueArtists"), num(o.uniqueArtists), d?.uniqueArtists],
        items ? [t("ins.first"), formatDate(items.firstPlayed, locale(), { dateStyle: "medium" })] : [t("ins.k.avgSession"), fmtDuration(o.avgSessionMs), null, t("ins.k.sessions", { n: num(o.sessionCount) })],
        items ? [t("ins.last"), formatRelative(items.lastPlayed, Date.now(), locale())] : null,
        [t("ins.k.completion"), fmtPct(o.completionRate), null, t("ins.k.completed", { n: num(o.completedPlays) })],
        [t("home.mod.skipRate"), fmtPct(o.skipRate), null, t("ins.k.skipped", { n: num(o.skippedPlays) })],
        [t("ins.peak"), `${String(peak).padStart(2, "0")}:00`]),
      h("div", { class: "ins-cols" },
        ...(subject?.kind === "track" ? [ranking(t("ins.kind.playlist"), a.topPlaylists, "playlist", 8, false)]
          : subject?.kind === "artist" ? [ranking(t("ins.c.topTracks"), a.topTracks, "track", 10), ranking(t("ins.c.topAlbums"), a.topAlbums, "album", 10)]
          : subject?.kind === "album" ? [ranking(t("ins.c.topTracks"), a.topTracks, "track", 12)]
          : [ranking(t("ins.c.topTracks"), a.topTracks, "track", 8), ranking(t("ins.c.topArtists"), a.topArtists, "artist", 8)]),
        card(t("ins.c.hourly"), chart("hours", hours(a), "bar", t("ins.c.hourly"), (v) => fmtDuration(Math.round(v)), niceDurationMax))),
    ];
  };

  const rankings = (a: FullAnalytics): Child[] => {
    const all = listOf(a, kind).filter((x) => !text || `${nameOf(x, kind).name} ${x.subtitle}`.toLowerCase().includes(text));
    const max = listOf(a, kind).reduce((m, x) => Math.max(m, value(x)), 0), sum = a.overview.totalListenedMs || 1;
    return [
      card(t(`ins.kind.${kind}`), all.length ? [h("div", { class: "ins-list is-wide" }, ...all.slice(0, shown).map((it, i) => row(it, kind, i, max, `${showItem(it)} · ${metric === "listenedMs" ? tp("home.unit.plays", it.qualifiedPlays) : fmtDuration(it.listenedMs)}${kind === "artist" ? "" : ` · ${fmtPct(it.listenedMs / sum)}`}`))), more(all.length)] : none(undefined, KIND_ICON[kind]),
        { action: Segmented<Kind>(kind, (["track", "artist", "album", "playlist"] as const).map((k) => [k, t(`ins.kind.${k}`)]), (k) => { kind = k; shown = PAGE; void load(true); }), note: kind === "playlist" ? t("ins.playlistNote") : kind === "artist" ? t("ins.artistNote") : undefined }),
      kind === "track" && !text ? h("div", { class: "ins-cols" }, ranking(t("ins.c.mostReplayed"), a.mostReplayedTracks, "track", 8, false, (x) => tp("home.unit.plays", x.qualifiedPlays)), ranking(t("ins.c.mostSkipped"), a.mostSkippedTracks, "track", 8, false, (x) => t("ins.skipOf", { p: fmtPct(x.skips / x.totalEvents), n: num(x.totalEvents) }))) : null,
    ];
  };

  const time = (a: FullAnalytics): Child[] => {
    if (!a.overview.totalEvents) return [none()];
    const wd = new Intl.DateTimeFormat(locale(), { weekday: "short" }), dur = (v: number) => fmtDuration(Math.round(v));
    const order = [1, 2, 3, 4, 5, 6, 0], dayName = (i: number) => wd.format(new Date(2024, 0, 7 + i));
    return [
      h("div", { class: "ins-cols" },
        card(t("ins.c.hourly"), chart("hours", hours(a), "bar", t("ins.c.hourly"), dur, niceDurationMax)),
        card(t("ins.c.weekday"), chart("weekday", order.map((i) => ({ key: dayName(i), value: a.weekdayDistribution[i] })), "bar", t("ins.c.weekday"), dur, niceDurationMax))),
      card(t("ins.matrix"), rhythm(a), { note: t("ins.matrixNote") }),
      card(t("ins.c.heatmap"), mountHeatmap(denseDaily(a, Date.now()), (k) => { const d = parseDay(k); custom = { from: d.getTime(), to: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime() }; range = "custom"; tab = "history"; void load(true); }), { note: t("ins.heatNote") }),
    ];
  };

  const trends = (a: FullAnalytics): Child[] => {
    const o = a.overview, d = o.deltas, s = series(a);
    const rows: [string, PeriodDelta, (n: number) => string][] = d ? [[t("ins.k.total"), d.listenedMs, fmtDuration], [t("home.stat.qualifiedPlays"), d.qualifiedPlays, num], [t("home.stat.uniqueTracks"), d.uniqueTracks, num], [t("home.stat.uniqueArtists"), d.uniqueArtists, num]] : [];
    const big = a.trends.artistShifts.reduce((m, x) => Math.max(m, Math.abs(x.diffMs)), 1);
    return [
      card(t("ins.listening"), o.totalEvents ? [chart("trend", s.pts, step === "day" ? "area" : "bar", t("ins.listening")), step === "day" ? legend(a) : null] : none(),
        { action: Segmented(step, [["day", t("ins.step.day")], ["week", t("ins.step.week")], ["month", t("ins.step.month")]], (v) => { step = v; void load(true); }) }),
      card(t("ins.compare"), d ? h("table", { class: "ins-table" },
        h("thead", null, h("tr", null, h("th", null, ""), h("th", null, t("ins.legend.now")), h("th", null, t("ins.col.before")), h("th", null, t("ins.col.change")))),
        h("tbody", null, ...rows.map(([l, x, f]) => h("tr", null, h("th", { scope: "row" }, l), h("td", null, f(x.current)), h("td", null, f(x.previous)), h("td", null, deltaChip(x) ?? dash))))) : none(t(range === "all" ? "ins.compareAll" : "ins.compareNone"), "history"),
        { note: d ? t("ins.compareNote") : undefined }),
      subject ? null : card(t("ins.c.shifts"), a.trends.artistShifts.length ? h("div", { class: "ins-shifts" }, ...a.trends.artistShifts.map((x) => h("div", { class: x.diffMs < 0 ? "is-down" : "is-up", "data-key": `shift:${x.name}` },
        h("button", { type: "button", onClick: () => open({ kind: "artist", id: x.name.toLowerCase(), uri: x.uri, name: x.name, subtitle: "" }) }, x.name),
        h("span", { class: "ins-diverge", "aria-hidden": "true" }, h("i", { style: `--v:${(Math.abs(x.diffMs) / big).toFixed(3)}` })),
        h("b", null, `${x.diffMs >= 0 ? "+" : "−"}${fmtDuration(Math.abs(x.diffMs))}`)))) : none(t("ins.c.shiftsEmpty"), "artist")),
    ];
  };

  const discoveries = (a: FullAnalytics): Child[] => {
    const first = (x: RankedItem) => formatDate(x.firstPlayed, locale(), { dateStyle: "medium" });
    return [
      h("p", { class: "ins-note" }, t(a.window.from <= (since ?? 0) ? "ins.newFromStart" : "ins.newNote")),
      figures([t("ins.newArtists"), num(a.recentlyDiscoveredArtists.length)], [t("ins.newTracks"), num(a.recentlyDiscoveredTracks.length)], [t("ins.newShare"), fmtPct(a.trends.discoveryRatio), null, t("ins.newShareHint")]),
      h("div", { class: "ins-cols" }, ranking(t("ins.newArtists"), a.recentlyDiscoveredArtists, "artist", 25, false, first), ranking(t("ins.newTracks"), a.recentlyDiscoveredTracks, "track", 25, false, first)),
    ];
  };

  const records = (a: FullAnalytics): Child[] => {
    const r = a.records, month = (k: string) => formatDate(parseDay(`${k}-01`).getTime(), locale(), { month: "long", year: "numeric" });
    const longest = a.sessions.reduce((m, s) => Math.max(m, s.listenedMs), 1);
    return [
      figures(
        [t("home.rec.longestDay"), r.longestDay ? fmtDuration(r.longestDay.listenedMs) : dash, null, r.longestDay ? day(r.longestDay.dayKey) : ""],
        [t("home.rec.longestSession"), r.longestSession ? fmtDuration(r.longestSession.listenedMs) : dash, null, r.longestSession ? tp("home.unit.tracks", r.longestSession.trackCount) : ""],
        [t("ins.rec.week"), r.mostActiveWeek ? fmtDuration(r.mostActiveWeek.listenedMs) : dash, null, r.mostActiveWeek?.weekKey ?? ""],
        [t("ins.rec.month"), r.mostActiveMonth ? fmtDuration(r.mostActiveMonth.listenedMs) : dash, null, r.mostActiveMonth ? month(r.mostActiveMonth.monthKey) : ""],
        [t("home.rec.longestStreak"), tp("home.unit.days", r.longestStreak?.days ?? 0), null, r.longestStreak ? `${day(r.longestStreak.startDay)} – ${day(r.longestStreak.endDay)}` : ""],
        subject || source !== "all" ? null : [t("ins.rec.current"), tp("home.unit.days", r.currentStreak), null, t("ins.rec.best", { n: tp("home.unit.days", r.allTimeBest ?? 0) })]),
      card(t("ins.c.sessions"), a.sessions.length ? [h("div", { class: "ins-sessions" }, ...a.sessions.slice(0, shown).map((s) => h("div", { "data-key": s.sessionId },
        h("span", null, h("b", null, s.topArtist || t("ins.unknownArtist")), h("small", null, `${formatDate(s.startTs, locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} – ${formatDate(s.endTs, locale(), { hour: "2-digit", minute: "2-digit" })} · ${tp("home.unit.tracks", s.trackCount)}`)),
        h("span", { class: "ins-meter", "aria-hidden": "true" }, h("i", { style: `width:${Math.max(2, (s.listenedMs / longest) * 100).toFixed(1)}%` })), h("span", null, fmtDuration(s.listenedMs))))), more(a.sessions.length)] : none(t("home.mod.noSessions"), "history")),
    ];
  };

  const more = (total: number) => (total > shown ? h("div", { class: "ins-more" }, h("span", null, t("hist_showing", { n: num(shown), total: num(total) })), Button(t("show_more"), () => { shown += PAGE; void load(); })) : null);

  const listens = (events: ListenEvent[]): Child[] => {
    if (!events.length) return [none(text ? t("ins.noMatch") : undefined, "history")];
    const out: Child[] = [];
    let last = "";
    for (const e of events.slice(0, shown)) {
      const k = keyOf(new Date(e.endTs));
      if (k !== last) { last = k; out.push(h("h3", { "data-key": `d:${k}` }, formatDate(e.endTs, locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }))); }
      const primary = e.artists[0], title = h("span", null, e.title || t("unknown_track"));
      if (!e.title) void p.describe(e.uri).then((d) => { if (d) title.textContent = d.name; }, () => {}); // skipped before Spotify delivered the metadata
      const el = h("div", { class: "ins-listen", "data-key": e.id },
        h("time", null, formatDate(e.endTs, locale(), { hour: "2-digit", minute: "2-digit" })), artwork(p.trackImage(e.uri), "oh-art-row", "play"),
        h("div", null, h("button", { type: "button", onClick: () => open({ kind: "track", id: e.uri, uri: e.uri, name: title.textContent ?? "", subtitle: e.artists.map((x) => x.name).join(", ") }) }, title),
          primary ? h("button", { type: "button", class: "is-sub", onClick: () => open({ kind: "artist", id: primary.name.toLowerCase(), uri: primary.uri, name: primary.name, subtitle: "" }) }, e.artists.map((x) => x.name).join(", ")) : null),
        h("span", { class: "ins-album" }, e.album),
        h("span", { class: "ins-state" }, t(e.completed ? "hist_status_completed" : e.skipped ? "hist_status_skipped" : "hist_status_partial"), e.source === "imported" ? ` · ${t("imported_data_badge")}` : e.device === "remote" && e.deviceName ? ` · ${e.deviceName}` : ""),
        h("span", { class: "ins-time" }, fmtDuration(e.listenedMs)));
      el.addEventListener("contextmenu", (ev) => { ev.preventDefault(); openEntityMenu({ platform: p, store }, e.uri, ev as MouseEvent); });
      out.push(el);
    }
    return [card(tp("records", events.length), [h("div", { class: "ins-listens" }, ...out), more(events.length)], { action: Button(t("export_csv"), () => downloadText(`obsidian-history-${keyOf(new Date())}.csv`, toCSV(events), "text/csv;charset=utf-8"), { iconName: "export" }) })];
  };

  const data = async (a: FullAnalytics | null): Promise<Child[]> => {
    const stats = await history.storageStats(), stamp = keyOf(new Date());
    const line = h("p", { class: "ins-note", role: "status" }, status);
    const say = (s: string) => { status = s; line.textContent = s; };
    const file = h("input", { type: "file", accept: ".json,application/json", multiple: true, hidden: true, "aria-label": t("ins.d.select"), onChange: async () => {
      const files = Array.from(file.files ?? []);
      if (!files.length) return;
      preview = parseImportPayloads(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))), history.currentAccountHash);
      void load(true);
    } });
    const run = async () => {
      if (!preview) return;
      importAbort = new AbortController();
      try {
        const res = await history.importEvents(preview.validEvents, { signal: importAbort.signal, onProgress: (done, total) => say(t("ins.d.importing", { done: num(done), total: num(total) })) });
        preview = null;
        say(t("ins.d.imported", { n: num(res.imported), d: num(res.skippedDuplicates) }));
      } catch { say(t("ins.d.importFailed")); } finally { importAbort = null; void load(true); }
    };
    const del = (label: string, ask: string, what: "imported" | "all") => Button(t(label), async () => {
      if (!(await confirmDialog(t(label), t(ask), true))) return;
      try { await history.deleteHistory(what); } catch { p.notify(t("home.state.error"), true); }
      void load(true);
    }, { variant: "danger", iconName: "delete" });
    return [h("div", { class: "ins-cols" },
      card(t("ins.d.importTitle"), [file, h("div", { class: "ins-actions" }, Button(t("ins.d.select"), () => file.click(), { variant: "primary", iconName: "import" })),
        preview ? h("div", { class: "ins-preview" }, h("strong", null, t("ins.d.format", { f: preview.format })), h("span", null, t("ins.d.counts", { v: num(preview.validEvents.length), i: num(preview.invalidCount), d: fmtDuration(preview.totalListenedMs) })), h("span", { class: "ins-note" }, t("ins.d.stripped")),
          h("div", { class: "ins-actions" }, Button(t("ins.d.confirm"), () => void run(), { variant: "primary" }), Button(t("ins.d.cancel"), () => { importAbort?.abort(); preview = null; void load(true); }))) : null, line], { note: t("ins.d.importBody") }),
      card(t("ins.d.exportTitle"), [h("div", { class: "ins-actions" },
        Button(t("ins.d.historyJson"), async () => downloadText(`obsidian-history-${stamp}.json`, JSON.stringify(await history.db.query(), null, 2), "application/json"), { iconName: "export" }),
        Button(t("ins.d.historyCsv"), async () => downloadText(`obsidian-history-${stamp}.csv`, toCSV(await history.db.query()), "text/csv"), { iconName: "export" }),
        a ? Button(t("ins.d.statsJson"), () => downloadText(`obsidian-insights-${range}-${stamp}.json`, JSON.stringify(a, null, 2), "application/json"), { iconName: "export" }) : null,
        a ? Button(t("ins.d.statsCsv"), () => downloadText(`obsidian-insights-${range}-${stamp}.csv`, analyticsToCSV(a), "text/csv"), { iconName: "export" }) : null),
      h("div", { class: "ins-actions" }, Button(t("ins.d.rebuild"), async () => { await history.rebuildAggregates(); say(t("ins.d.rebuilt")); }, { iconName: "refresh" }), del("ins.d.deleteImported", "ins.d.deleteImportedConfirm", "imported"), del("ins.d.deleteAll", "ins.d.deleteAllConfirm", "all"))],
      { note: t("ins.d.storage", { e: num(stats.eventCount), d: num(stats.dailyAggregateCount), kb: new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(stats.estimatedBytes / 1024) }) }))];
  };

  /* ---------- frame ---------- */
  let since: number | null = null;
  const drawHead = () => {
    const s = subject;
    morph(head, s ? [h("div", { class: "ins-title", "data-key": `s:${s.kind}:${s.id}` },
      IconButton("back", t("ins.back"), () => { subject = null; void load(true); }, { size: 24 }), artwork(image(s.kind, s.uri), "oh-art-row ins-art", KIND_ICON[s.kind], s.kind === "artist"),
      h("div", null, h("h1", null, s.name), h("p", null, [t(`ins.one.${s.kind}`), s.subtitle].filter(Boolean).join(" · "))),
      h("div", { class: "ins-actions" }, s.uri ? Button(t("home.action.play"), () => p.play(s.uri), { variant: "primary", iconName: "play" }) : null, p.uriToPath(s.uri) ? Button(t("ins.openPage"), () => { opts.onClose(); p.navigate(p.uriToPath(s.uri)!); }) : null, IconButton("close", t("ins.close"), opts.onClose, { size: 24 })))]
      : [h("div", { class: "ins-title", "data-key": "home" }, h("div", null, h("h1", null, t("insights.title")), h("p", null, since ? t("ins.since", { d: formatDate(since, locale(), { dateStyle: "long" }) }) : t("ins.local"))), h("div", { class: "ins-actions" }, IconButton("close", t("ins.close"), opts.onClose, { size: 24 })))]);
  };

  const dateField = (which: "from" | "to") => {
    const el = h("input", { type: "date", class: "ob-input", value: keyOf(new Date(custom[which])), max: keyOf(new Date()), "aria-label": t(`ins.${which}`), onChange: () => {
      if (!el.value) return;
      const d = parseDay(el.value);
      custom = { ...custom, [which]: which === "from" ? d.getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime() };
      void load(true);
    } });
    return el;
  };
  let typing: ReturnType<typeof setTimeout> | undefined;
  const search = h("input", { type: "search", class: "ob-input ins-search", placeholder: t("ins.search"), "aria-label": t("ins.search"), onInput: () => { clearTimeout(typing); typing = setTimeout(() => { text = search.value.trim().toLowerCase(); shown = PAGE; void load(); }, 150); } });
  const drawBar = () => {
    const tabs = (subject ? TABS.filter((x) => x !== "data" && x !== "discoveries" && !(x === "rankings" && subject?.kind === "track")) : TABS);
    const hasText = tab === "rankings" || tab === "history";
    if (!hasText) { text = ""; search.value = ""; }
    bar.replaceChildren(
      h("div", { class: "ins-tabs", role: "tablist", "aria-label": t("insights.title"), onKeydown: (e: KeyboardEvent) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        tab = tabs[(tabs.indexOf(tab) + d + tabs.length) % tabs.length];
        void load(true);
        bar.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
      } }, ...tabs.map((x) => h("button", { type: "button", role: "tab", "aria-selected": String(x === tab), tabindex: x === tab ? "0" : "-1", onClick: () => { tab = x; shown = PAGE; void load(true); } }, t(`ins.tab.${x}`)))),
      h("div", { class: "ins-filters" }, hasText ? search : "",
        Select(range, RANGES.map((r) => [r, t(`ins.r.${r}`)]), t("ins.rangeLabel"), (v) => { range = v; void load(true); }), ...(range === "custom" ? [dateField("from"), dateField("to")] : []),
        Select(source, [["all", t("ins.source.all")], ["observed", t("ins.source.observed")], ["imported", t("ins.source.imported")]], t("ins.source"), (v) => { source = v; void load(true); }),
        tab === "history" || tab === "data" || tab === "records" ? "" : Segmented(metric, [["listenedMs", t("ins.sort.duration")], ["qualifiedPlays", t("ins.sort.plays")]], (v) => { metric = v; void load(true); })));
  };

  /** Loads and draws. `fresh`: another view was chosen; otherwise the same view is updated in place. */
  const load = async (fresh = false): Promise<void> => {
    const my = ++seq;
    if (fresh) { drawHead(); drawBar(); body.classList.add("is-busy"); }
    if (!store.get().historyEnabled && tab !== "data" && tab !== "history") {
      morph(body, [EmptyState("history", t("ins.paused.title"), t("ins.paused.body"), Button(t("ins.paused.open"), () => opts.openSettings("history"), { variant: "primary" }))]);
      body.classList.remove("is-busy");
      return;
    }
    try {
      const o = { custom: range === "custom" ? custom : undefined, filter: filter() };
      since ??= await history.db.earliest().catch(() => null);
      let nodes: Child[];
      if (tab === "history") nodes = listens(await history.getEvents(range, { ...o, filter: filter(true) }));
      else {
        const [a, whole] = await Promise.all([history.getAnalytics(range, { ...o, sortBy: metric }), subject ? history.getAnalytics(range, { custom: o.custom, filter: source === "all" ? undefined : { source } }) : null]);
        if (my !== seq || disposed) return;
        for (const c of charts.values()) c.used = false;
        nodes = tab === "overview" ? overview(a, whole) : tab === "rankings" ? rankings(a) : tab === "time" ? time(a) : tab === "trends" ? trends(a) : tab === "discoveries" ? discoveries(a) : tab === "records" ? records(a) : await data(a);
      }
      if (my !== seq || disposed) return;
      drawHead();
      morph(body, nodes.filter((n) => n instanceof Node) as Node[]);
      if (fresh) root.scrollTop = 0;
      for (const [k, c] of charts) if (!c.host.isConnected) { c.handle?.dispose(); charts.delete(k); }
    } catch (err) {
      if (my !== seq || disposed || (err instanceof Error && /cancelled/.test(err.message))) return;
      console.warn("[Obsidian] insights", err);
      morph(body, [errorBlock(t("home.state.error"), () => void load(true))]);
    }
    body.classList.remove("is-busy");
  };

  // A finished listen or a playing track updates the open view, at most every 15 s and only while it can be seen.
  let live: ReturnType<typeof setTimeout> | undefined, lastLive = Date.now();
  const onLive = () => {
    if (live || tab === "data" || document.hidden) return;
    live = setTimeout(() => { live = undefined; lastLive = Date.now(); if (!document.hidden && root.isConnected) void load(); }, Math.max(0, 15_000 - (Date.now() - lastLive)));
  };
  const offs = [history.events.on("changed", onLive), history.events.on("live", onLive)];

  host.append(root);
  body.append(skeleton(4));
  void load(true);
  return { el: root, dispose: () => {
    disposed = true;
    offs.forEach((f) => f());
    clearTimeout(live); clearTimeout(typing);
    for (const c of charts.values()) c.handle?.dispose();
    charts.clear();
    importAbort?.abort();
  } };
}
