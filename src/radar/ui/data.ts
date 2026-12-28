/** Analytics, activity, external sources and recent changes. */
import { h, replace } from "../../core/dom.ts";
import { formatNumber } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import { locale, t } from "../../i18n/index.ts";
import { Button } from "../../components/ui.ts";
import { sameTitle, type ProviderResult } from "../providers.ts";
import type { RadarChange, RadarEntity, StatPoint } from "../types.ts";
import { art, badge, block, concertPath, countryName, dateText, empty, extLink, go, note, panel, pre, when, type RadarView } from "./kit.ts";

export function statCards(v: RadarView): HTMLElement | null {
  const s = v.data.stats, loc = locale();
  const cards: [string, string][] = [];
  if (s.listeners !== null) cards.push([formatNumber(s.listeners, loc), t("radar.listeners")]);
  if (s.followers !== null) cards.push([formatNumber(s.followers, loc), t("radar.followers")]);
  if (s.rank !== null) cards.push([`#${formatNumber(s.rank, loc)}`, t("radar.rank")]);
  return cards.length ? h("div", { class: "obr-stats" }, ...cards.map(([value, label]) => h("div", { class: "obr-stat" }, h("strong", null, value), h("span", null, label)))) : null;
}

/** Only measured points are drawn, joined by straight lines and placed by their real date. */
function chart(points: StatPoint[], key: "listeners" | "followers", label: string): HTMLElement | null {
  const l = points.filter((p) => p[key] !== null);
  if (l.length < 2) return null;
  const loc = locale(), t0 = l[0].at, t1 = l.at(-1)!.at, values = l.map((p) => p[key]!), lo = Math.min(...values), hi = Math.max(...values);
  const x = (p: StatPoint) => (t1 === t0 ? 50 : ((p.at - t0) / (t1 - t0)) * 100), y = (n: number) => (hi === lo ? 20 : 36 - ((n - lo) / (hi - lo)) * 32);
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-1 0 102 40"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${label}: ${formatNumber(values[0], loc)} → ${formatNumber(values.at(-1)!, loc)}`);
  const line = document.createElementNS(NS, "polyline");
  line.setAttribute("points", l.map((p) => `${x(p).toFixed(2)},${y(p[key]!).toFixed(2)}`).join(" "));
  svg.append(line);
  for (const p of l) {
    const dot = document.createElementNS(NS, "line"), title = document.createElementNS(NS, "title");
    for (const [a, val] of [["x1", x(p)], ["x2", x(p)], ["y1", y(p[key]!)], ["y2", y(p[key]!)]] as const) dot.setAttribute(a, val.toFixed(2));
    title.textContent = `${new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(p.at)}: ${formatNumber(p[key]!, loc)}`;
    dot.append(title); svg.append(dot);
  }
  return h("figure", { class: "obr-chart" }, h("figcaption", null, h("strong", null, label), h("span", null, `${formatNumber(lo, loc, { notation: "compact" })} – ${formatNumber(hi, loc, { notation: "compact" })}`)), svg as unknown as HTMLElement,
    h("div", { class: "obr-axis" }, h("span", null, new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(t0)), h("span", null, new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(t1))));
}

export function analyticsSection(v: RadarView): HTMLElement {
  if (v.data.broken.includes("stats")) return empty("warning", t("radar.err.shape"));
  const loc = locale(), cities = v.data.stats.cities, max = Math.max(1, ...cities.map((c) => c.listeners));
  const points = v.service.seen(v.uri)?.snapshot.stats ?? [];
  const charts = [chart(points, "listeners", t("radar.listeners")), chart(points, "followers", t("radar.followers"))].filter(Boolean) as HTMLElement[];
  return h("div", { class: "obr-stack" },
    statCards(v) ?? empty("stats", t("radar.noStats")),
    cities.length ? panel(t("radar.cities"), h("ol", { class: "obr-cities" }, ...cities.map((c) => h("li", null,
      h("span", { class: "obr-city" }, h("strong", null, c.city), h("small", null, [countryName(c.country), c.region].filter(Boolean).join(" · "))),
      h("span", { class: "obr-meter", "aria-hidden": "true" }, h("i", { style: `--v:${c.listeners / max}` })),
      h("b", null, formatNumber(c.listeners, loc)))))) : null,
    panel(t("radar.history"), charts.length ? [h("div", { class: "obr-charts" }, ...charts), note(t("radar.historyNote", { n: points.length }))] : note(points.length ? t("radar.oneMeasurement", { date: new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(points[0].at) }) : t("radar.noHistory"))));
}

const tiles = (v: RadarView, list: RadarEntity[], round = false): HTMLElement =>
  h("div", { class: "obr-tiles" }, ...list.map((e) => h("button", { type: "button", class: "obr-tile", onClick: () => go(v, e.uri) }, art(e.image, round ? "artist" : "video", `obr-art${round ? " is-round" : ""}`), h("strong", { title: e.name }, e.name), e.subtitle ? h("small", null, e.subtitle) : null)));

export function pickCard(v: RadarView): HTMLElement | null {
  const p = v.data.activity.pick;
  if (!p) return null;
  // "changed" only when two reads really differed; otherwise the pick may be years old
  const changed = v.service.seen(v.uri)?.events.find((e) => e.type === "pick.changed" && e.cur === p.uri);
  const open = () => (p.type === "prerelease" ? pre(v, p.uri) : p.type === "concert" ? v.page.platform.navigate(concertPath(p.uri)) : go(v, p.uri));
  return panel(t("radar.pick"), h("button", { type: "button", class: "obr-pick", onClick: open }, art(p.image, "pin"),
    h("span", null, h("strong", null, p.title, p.type === "prerelease" ? badge(t("radar.upcoming"), "is-accent") : null), p.subtitle ? h("small", null, p.subtitle) : null, p.comment ? h("q", null, p.comment) : null, changed ? h("small", null, t("radar.changedSeen", { when: when(changed.firstSeen) })) : null)));
}

export function activitySection(v: RadarView): HTMLElement {
  const a = v.data.activity;
  const parts = [
    pickCard(v),
    a.videos.length ? panel(t("radar.videos"), tiles(v, a.videos.slice(0, 12))) : null,
    a.related.length ? panel(t("radar.related"), tiles(v, a.related.slice(0, 12), true)) : null,
    a.gallery.length ? panel(t("radar.gallery"), h("div", { class: "obr-gallery" }, ...a.gallery.slice(0, 6).map((g) => h("img", { src: g, alt: "", loading: "lazy", decoding: "async" })))) : null,
    a.links.length ? panel(t("radar.links"), h("div", { class: "ob-page-chips" }, ...a.links.map((l) => extLink(l.name, l.url, "ob-chip2")))) : null,
  ].filter(Boolean) as HTMLElement[];
  return h("div", { class: "obr-stack" }, ...(parts.length ? [...parts, note(t("radar.activityNote"))] : [empty("artist", t("radar.noActivity"))]));
}

function providerPanel(v: RadarView, r: ProviderResult): HTMLElement {
  const d = r.data, head = h("small", { class: "obr-source" }, t("radar.source", { name: `${r.provider.label} (${r.provider.host})` }));
  if (r.status !== "ok" || !d) return panel(r.provider.label, [note(t(`radar.ext.${r.status === "ok" ? "unreachable" : r.status}`)), head]);
  if (d.kind === "identity") return panel(r.provider.label, [d.status === "matched"
    ? h("div", { class: "ob-page-chips" }, ...d.links.map((l) => extLink(l.name, l.url, "ob-chip2")), extLink("Wikidata", `https://www.wikidata.org/wiki/${d.identity.wikidata}`, "ob-chip2"))
    : note(t(`radar.ext.${d.status}`)), head]);
  const onSpotify = new Set(v.data.releases.map((x) => sameTitle(x.name)));
  let shown = 20;
  const list = h("ul", { class: "obr-extlist" }), more = Button(t("radar.loadMore"), () => { shown += 40; paint(); });
  const paint = () => {
    replace(list, ...d.items.slice(0, shown).map((x) => h("li", null,
      h("span", null, h("strong", null, x.name), h("small", null, [dateText(x.date), t("radar.tracksN", { n: x.tracks })].filter(Boolean).join(" · "))),
      onSpotify.has(sameTitle(x.name)) ? badge(t("radar.ext.alsoSpotify")) : null,
      x.price !== null && x.currency ? h("span", null, new Intl.NumberFormat(locale(), { style: "currency", currency: x.currency }).format(x.price)) : null,
      x.url ? extLink(t("radar.open"), x.url, "ob-plink") : null)));
    more.hidden = d.items.length <= shown;
  };
  paint();
  return panel(r.provider.label, d.items.length ? [list, more, head] : [note(t("radar.ext.empty")), head]);
}

export function externalSection(v: RadarView): HTMLElement {
  if (!v.page.store.get().radar.external) return empty("link", t("radar.ext.off"), t("radar.ext.offHint"));
  const lang = v.page.platform.spotifyLocale() ?? "", country = /[-_]([A-Za-z]{2})$/.exec(lang)?.[1] ?? (lang.length === 2 && lang !== "en" ? lang : "US");
  v.scope.add(() => v.external.cancel());
  return block(v, () => v.external.load(v.uri.split(":")[2], country.toUpperCase()), (results) => h("div", { class: "obr-stack" }, ...results.map((r) => providerPanel(v, r)), note(t("radar.ext.note"))), 4);
}

function changeValue(e: RadarChange, value: string): string {
  if (!value) return "";
  if (e.type === "prerelease.date" || e.type === "prerelease.new" || e.type === "release.published") return dateText(value, true);
  if (e.type === "release.new" || e.type === "concert.new") return dateText(value.slice(0, 10));
  if (e.type === "stats.changed") return formatNumber(Number(value) || 0, locale());
  if (e.type === "pick.changed") return "";
  return value.replaceAll("|", " · ");
}

export function changeRow(v: RadarView, e: RadarChange): HTMLElement {
  const [type] = e.entity.split(":").slice(1);
  const openable = /^spotify:(album|artist|playlist|track|concert|prerelease):/.test(e.entity);
  const open = () => (type === "concert" ? v.page.platform.navigate(concertPath(e.entity)) : type === "prerelease" ? pre(v, e.entity) : go(v, e.entity));
  const from = changeValue(e, e.prev), to = changeValue(e, e.cur);
  return h("li", { class: `obr-change${e.read ? "" : " is-new"}` },
    h("span", { class: "obr-dot", "aria-label": e.read ? undefined : t("radar.unread") }),
    h("span", { class: "obr-change-txt" }, h("strong", null, t(`radar.chg.${e.type}`)), h("span", null, e.name), from && to && from !== to ? h("small", null, `${from} → ${to}`) : to ? h("small", null, to) : null),
    h("small", { class: "obr-change-when", title: `${t("radar.lastSeen")}: ${new Date(e.lastSeen).toLocaleString(locale())}` }, when(e.firstSeen)),
    openable ? h("button", { type: "button", class: "ob-page-ic", "aria-label": `${t("radar.open")}: ${e.name}`, onClick: open }, icon("chevronRight", { size: 20 })) : h("span"));
}

export function changesSection(v: RadarView): HTMLElement {
  const seen = v.service.seen(v.uri), events = seen?.events ?? [];
  if (!events.length) return empty("history", t("radar.noChanges"), t("radar.noChangesHint", { date: seen ? new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(seen.snapshot.baselineAt) : "—" }));
  return h("div", { class: "obr-stack" },
    events.some((e) => !e.read) ? h("div", { class: "obr-tools" }, Button(t("radar.markRead"), () => { v.service.store.markRead(v.uri); v.repaint(); }, { iconName: "check" })) : null,
    h("ul", { class: "obr-changes" }, ...events.map((e) => changeRow(v, e))),
    note(t("radar.changesNote")));
}
