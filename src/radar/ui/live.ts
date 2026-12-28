/** Concerts and festivals. */
import { h, replace } from "../../core/dom.ts";
import { icon } from "../../icons/index.ts";
import { locale, t } from "../../i18n/index.ts";
import { Button, Select } from "../../components/ui.ts";
import { downloadText } from "../../history/utils.ts";
import { concertIcs, filterConcerts, mergeConcerts, upcomingOnly, venueTime } from "../logic.ts";
import type { RadarConcert, RadarConcertDetail, RadarOffer } from "../types.ts";
import { badge, block, chips, concertPath, countryName, empty, extLink, note, panel, skeleton, type RadarView } from "./kit.ts";

export const saveIcs = (c: RadarConcert): void => downloadText(`${(c.title || "concert").replace(/[^\p{L}\p{N}]+/gu, "-")}-${c.start.slice(0, 10)}.ics`, concertIcs(c, `https://open.spotify.com/concert/${c.uri.split(":")[2]}`, Date.now()), "text/calendar");

function money(o: RadarOffer): string {
  if (o.min === null && o.max === null) return "";
  const f = (n: number) => (o.currency ? new Intl.NumberFormat(locale(), { style: "currency", currency: o.currency }).format(n) : String(n));
  return o.min !== null && o.max !== null && o.min !== o.max ? `${f(o.min)} – ${f(o.max)}` : f((o.min ?? o.max)!);
}

function detailView(d: RadarConcertDetail): HTMLElement {
  const facts = [[d.venue, d.city, countryName(d.country)].filter(Boolean).join(", "), d.doorsOpen && `${t("radar.doors")}: ${venueTime(d.doorsOpen, locale(), { timeStyle: "short" })}`, d.ageRestriction && `${t("radar.age")}: ${d.ageRestriction}`].filter(Boolean) as string[];
  return h("div", { class: "obr-detail" },
    ...facts.map((f) => h("p", null, f)),
    d.offers.length
      ? h("div", { class: "obr-offers" }, ...d.offers.map((o) => h("div", { class: "obr-offer" }, extLink(t("radar.tickets", { provider: o.provider || "—" }), o.url),
        // only what the offer itself states; an unknown value says nothing
        h("small", null, [money(o), o.saleType === "on-sale" ? t("radar.onSale") : "", o.availability === "SOLD_OUT" ? t("radar.soldOut") : ""].filter(Boolean).join(" · ")))))
      : note(t("radar.noTickets")));
}

function row(v: RadarView, c: RadarConcert): HTMLElement {
  const others = c.artists.filter((a) => a !== v.data.name);
  const open = () => v.state.concerts.open.includes(c.uri);
  const details = h("div", { hidden: !open() });
  const fill = () => { if (!details.firstChild) details.append(block(v, () => v.service.concert(c.uri), detailView, 2)); };
  if (open()) fill();
  const toggle = h("button", { type: "button", class: "ob-plink", "aria-expanded": String(open()), onClick: () => {
    const list = v.state.concerts.open, on = !open();
    if (on) { list.push(c.uri); if (list.length > 6) list.shift(); fill(); } else list.splice(list.indexOf(c.uri), 1);
    details.hidden = !on; toggle.setAttribute("aria-expanded", String(on));
  } }, t("radar.details"));
  return h("li", { class: "obr-event", "data-uri": c.uri },
    h("time", { class: "obr-date", datetime: c.start }, h("strong", null, venueTime(c.start, locale(), { day: "numeric" })), h("span", null, venueTime(c.start, locale(), { month: "short" })), h("small", null, c.start.slice(0, 4))),
    h("div", { class: "obr-event-txt" },
      h("strong", null, c.title || v.data.name, c.festival ? badge(t("radar.festival"), "is-accent") : null),
      h("span", null, [c.venue, c.city, c.country && countryName(c.country)].filter(Boolean).join(" · ")),
      h("small", null, venueTime(c.start, locale(), { weekday: "long", hour: "2-digit", minute: "2-digit" }), others.length ? ` · ${t("radar.with", { artists: others.slice(0, 6).join(", ") })}` : "")),
    h("div", { class: "obr-event-act" }, toggle,
      h("button", { type: "button", class: "ob-page-ic", title: t("radar.calendar"), "aria-label": `${t("radar.calendar")}: ${c.city}`, onClick: () => saveIcs(c) }, icon("calendar", { size: 20 })),
      h("button", { type: "button", class: "ob-page-ic", title: t("radar.openEvent"), "aria-label": `${t("radar.openEvent")}: ${c.city}`, onClick: () => v.page.platform.navigate(concertPath(c.uri)) }, icon("openNew", { size: 20 }))),
    details);
}

export function nextConcertCard(v: RadarView, c: RadarConcert): HTMLElement {
  return panel(t("radar.nextConcert"), h("ul", { class: "obr-events" }, row(v, c)), Button(t("radar.allEvents", { n: Math.max(v.data.concertTotal, v.data.concerts.length) }), () => v.open("live"), { variant: "ghost" }));
}

export function liveSection(v: RadarView): HTMLElement {
  const st = v.state.concerts, scope = v.scope, nearby = v.page.store.get().radar.region === "nearby";
  let all = upcomingOnly(v.data.concerts, Date.now()), near: RadarConcert[] = [], place = "", loading = true, failed = false;
  const box = h("div", { class: "obr-stack" }), list = h("div", { class: "obr-stack" }), tools = h("div", { class: "obr-tools" }), head = h("div");

  const paintList = () => {
    const rows = filterConcerts(all, st);
    replace(list,
      rows.length ? h("ul", { class: "obr-events" }, ...rows.slice(0, st.shown).map((c) => row(v, c))) : loading ? skeleton(4) : empty("calendar", t(all.length ? "radar.noMatch" : "radar.noConcerts"), all.length ? "" : t("radar.noConcertsHint")),
      rows.length > st.shown ? Button(t("radar.loadMore"), () => { st.shown += 20; paintList(); }) : null);
  };
  const paint = () => {
    const total = Math.max(v.data.concertTotal, all.length);
    const next = all[0];
    const cities = [...new Set(all.map((c) => c.city).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (st.city && !cities.includes(st.city) && !loading) st.city = "";
    replace(head,
      next ? panel(t("radar.nextConcert"), h("ul", { class: "obr-events" }, row(v, next))) : null,
      near.length ? panel(t("radar.nearYou", { place: place || "—" }), h("ul", { class: "obr-events" }, ...near.slice(0, 5).map((c) => row(v, c)))) : nearby && !loading && !failed ? note(t("radar.noneNearby", { place: place || "—" })) : null,
      total ? note(t("radar.shownOf", { n: all.length, total }) + (failed ? ` ${t("radar.partial")}` : "")) : null);
    replace(tools,
      search,
      chips<"all" | "concert" | "festival">(t("radar.filter"), st.kind, [["all", t("all")], ["concert", t("radar.concerts")], ["festival", t("radar.festivals")]], (k) => { st.kind = k; paint(); }),
      cities.length > 1 ? Select(st.city, [["", t("radar.worldwide")], ...cities.map((c) => [c, c] as [string, string])], t("radar.city"), (c) => { st.city = c; paintList(); }) : null,
      Select(st.desc ? "desc" : "asc", [["asc", t("radar.sort.soonest")], ["desc", t("radar.sort.latest")]], t("radar.sort"), (o) => { st.desc = o === "desc"; paintList(); }));
    tools.hidden = !all.length;
    paintList();
  };
  const search = h("input", { type: "search", class: "ob-input obr-search", placeholder: t("radar.searchEvents"), "aria-label": t("radar.searchEvents"), value: st.text });
  search.addEventListener("input", () => { st.text = search.value; st.shown = 20; paintList(); });

  box.append(head, tools, list, note(t("radar.concertNote")));
  paint();
  v.service.concerts(v.uri, v.data.name, nearby).then(
    (r) => { if (scope.isDisposed) return; loading = false; all = upcomingOnly(mergeConcerts(v.data.concerts, r.all), Date.now()); near = upcomingOnly(mergeConcerts(r.near), Date.now()); place = r.place; paint(); },
    () => { if (scope.isDisposed) return; loading = false; failed = true; paint(); },
  );
  return box;
}
