/**
 * The Radar view of one artist: header, sections, one shared clock. Loaded by the page host only when opened; leaving it
 * disposes every listener, timer and pending draw.
 */
import { h, replace, setText } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { icon } from "../../icons/index.ts";
import { t } from "../../i18n/index.ts";
import { IconButton } from "../../components/ui.ts";
import type { PageContext } from "../../pages/view.ts";
import { countdown, upcomingOnly } from "../logic.ts";
import { ExternalSources } from "../providers.ts";
import { RadarService, type Loaded } from "../service.ts";
import { art, badge, empty, note, panel, problem, RADAR_SECTIONS, skeleton, viewState, when, type RadarSection, type RadarView } from "./kit.ts";
import { historySection, releaseCard, upcomingHero, upcomingSection } from "./releases.ts";
import { liveSection, nextConcertCard } from "./live.ts";
import { merchSection, productCard } from "./merch.ts";
import { dnaSection } from "./dna.ts";
import { activitySection, analyticsSection, changeRow, changesSection, externalSection, pickCard, statCards } from "./data.ts";

/** One service per store: its bookkeeping outlives single visits, and nothing exists before the first one. */
const services = new WeakMap<object, RadarService>();
const external = new ExternalSources();

export function radarService(ctx: PageContext): RadarService {
  let s = services.get(ctx.store);
  if (!s) {
    s = new RadarService({
      remote: ctx.platform.remote, kv: ctx.store.storage,
      settings: () => ctx.store.get().radar,
      locale: () => ctx.platform.spotifyLocale() ?? "",
      announce: (name, n) => ctx.platform.notify(t("radar.notify", { name, n })),
    });
    services.set(ctx.store, s);
  }
  return s;
}

export const sectionOf = (search: string): RadarSection => {
  const s = new URLSearchParams(search).get("radar") as RadarSection;
  return RADAR_SECTIONS.includes(s) ? s : "overview";
};

export function mountRadar(ctx: PageContext): void {
  const { scope, root, uri, platform, store } = ctx;
  const service = radarService(ctx), id = uri.split(":")[2];
  let loaded: Loaded | null = null, section = sectionOf(platform.search()), sectionScope = new Scope("radar-section"), busy = false, refreshError: unknown = null, zeroRefreshed = "";
  scope.add(() => sectionScope.dispose());

  const head = h("header", { class: "obr-head" }), tabs = h("div", { class: "obr-tabs", role: "tablist", "aria-label": t("radar.sections") }), banner = h("div"), body = h("div", { class: "obr-body", role: "tabpanel", id: "obr-panel", tabindex: "-1" });
  replace(root, head, tabs, banner, body);

  const visible = (): RadarSection[] => {
    const d = loaded!.data, a = d.activity, radar = store.get().radar;
    return RADAR_SECTIONS.filter((s) => s === section
      || (s === "upcoming" ? !!d.upcoming
        : s === "live" ? d.concerts.length > 0 || d.concertTotal > 0 || d.broken.includes("concerts")
        : s === "activity" ? !!a.pick || a.videos.length + a.related.length + a.links.length > 0
        : s === "dna" ? a.related.length + (a.collabs?.length ?? 0) > 0
        : s === "external" ? radar.external
        : true));
  };

  function paintHead(): void {
    const d = loaded?.data;
    const refresh = store.get().radar.refresh ? IconButton("refresh", t("refresh"), () => void reload(true), { size: 20, className: "ob-page-ic" }) : null;
    refresh?.classList.toggle("is-busy", busy);
    replace(head,
      IconButton("back", t("back"), () => platform.back(), { size: 24, className: "ob-page-ic" }),
      art(d?.image ?? "", "artist", "obr-avatar"),
      h("div", { class: "obr-head-txt" },
        h("span", { class: "obr-kicker" }, icon("radar", { size: 16 }), "Obsidian Radar", badge("Beta", "is-accent")),
        h("h1", null, d?.name ?? t("loading")),
        loaded ? h("small", null, t("radar.updated", { when: when(loaded.at) })) : null),
      h("button", { type: "button", class: "ob-btn", onClick: () => platform.navigate(`/artist/${id}`) }, t("radar.artistPage")),
      refresh);
  }

  function paintTabs(): void {
    const unread = service.seen(uri)?.events.filter((e) => !e.read).length ?? 0, focused = tabs.contains(document.activeElement);
    replace(tabs, ...visible().map((s) => h("button", { type: "button", role: "tab", id: `obr-tab-${s}`, "aria-selected": String(s === section), "aria-controls": "obr-panel", tabindex: s === section ? "0" : "-1", class: s === section ? "is-on" : "", onClick: () => open(s) },
      t(`radar.tab.${s}`), s === "changes" && unread ? h("span", { class: "obr-count-badge" }, String(unread)) : null)));
    body.setAttribute("aria-labelledby", `obr-tab-${section}`);
    if (focused) tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }
  scope.on(tabs, "keydown", (e: KeyboardEvent) => {
    const all = visible(), i = all.indexOf(section);
    const to = e.key === "ArrowRight" ? all[(i + 1) % all.length] : e.key === "ArrowLeft" ? all[(i + all.length - 1) % all.length] : e.key === "Home" ? all[0] : e.key === "End" ? all.at(-1) : null;
    if (!to) return;
    e.preventDefault(); open(to);
    tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  });

  function view(): RadarView {
    return { page: ctx, service, external, uri, data: loaded!.data, scope: sectionScope, state: viewState(uri), open, repaint: () => { paintSection(); paintTabs(); } };
  }

  function overview(v: RadarView): HTMLElement {
    const d = v.data, next = upcomingOnly(d.concerts, Date.now())[0], events = (service.seen(uri)?.events ?? []).filter((e) => !e.read).slice(0, 3);
    const parts = [
      d.upcoming ? upcomingHero(v, d.upcoming, true) : null,
      events.length ? panel(t("radar.tab.changes"), h("ul", { class: "obr-changes" }, ...events.map((e) => changeRow(v, e)))) : null,
      statCards(v),
      next ? nextConcertCard(v, next) : null,
      h("div", { class: "obr-duo" },
        d.latest ? panel(t("radar.latest"), h("div", { class: "obr-grid" }, releaseCard(v, d.latest))) : null,
        pickCard(v)),
      d.merch.length ? panel(t("radar.tab.merch"), h("div", { class: "obr-products" }, ...d.merch.slice(0, 4).map((m) => productCard(v, m)))) : null,
      // what is not there takes one quiet line, not an empty section
      h("div", { class: "obr-quiet" }, !d.upcoming && !d.broken.includes("upcoming") ? note(t("radar.noUpcoming")) : null, !next && !d.broken.includes("concerts") ? note(t("radar.noConcerts")) : null, d.broken.length ? note(t("radar.err.shape")) : null),
    ];
    return h("div", { class: "obr-stack" }, ...parts.filter((x): x is HTMLElement => !!x));
  }

  const SECTION: Record<RadarSection, (v: RadarView) => HTMLElement> = {
    overview, upcoming: upcomingSection, live: liveSection, merch: merchSection, analytics: analyticsSection, history: historySection, activity: activitySection, dna: dnaSection, external: externalSection, changes: changesSection,
  };
  function paintSection(): void {
    sectionScope.dispose();
    sectionScope = new Scope("radar-section");
    // one failing section must leave the others usable
    try { replace(body, SECTION[section](view())); }
    catch (e) { console.warn(`[Obsidian] radar section ${section}`, e); replace(body, empty("warning", t("radar.err.shape"))); }
    tick(true);
  }
  function open(next: RadarSection): void {
    if (next === section) return;
    section = next;
    // kept in the address, so Back from an album or event returns to the same section
    platform.replacePath(`/artist/${id}?radar=${next}`);
    paintTabs(); paintSection();
    root.scrollTop = Math.min(root.scrollTop, head.offsetHeight);
  }

  function paintAll(): void { paintHead(); paintTabs(); paintSection(); }

  async function reload(force: boolean): Promise<void> {
    if (busy) return;
    busy = true; refreshError = null;
    if (force) service.refresh(uri);
    paintHead();
    try {
      const next = await service.overview(uri);
      if (scope.isDisposed) return; // the user has moved on; this answer belongs to another artist
      const changed = !loaded || force || next.at !== loaded.at;
      loaded = next; busy = false; replace(banner);
      if (changed) paintAll(); else paintHead();
      ctx.ready();
    } catch (e) {
      if (scope.isDisposed) return;
      busy = false; refreshError = e;
      // an older answer stays on screen; without one the error takes its place
      if (loaded) { paintHead(); replace(banner, h("p", { class: "obr-banner", role: "status" }, t("radar.stale", { when: when(loaded.at) }))); }
      else replace(body, problem(e, () => void reload(true)));
    }
  }

  /** The one clock of the view: every countdown on screen, once a second, nothing while the window is hidden. */
  function tick(draw = false): void {
    // a hidden window still gets its first values; only the ticking stops
    if (document.hidden && !draw) return;
    const now = Date.now();
    for (const el of root.querySelectorAll<HTMLElement>("[data-countdown]")) {
      const left = countdown(el.getAttribute("data-countdown")!, now);
      if (!left) continue;
      el.classList.toggle("is-done", left.done);
      el.querySelector<HTMLElement>(".obr-count-done")!.hidden = !left.done;
      for (const unit of el.querySelectorAll<HTMLElement>("[data-unit]")) setText(unit, String(left[unit.dataset.unit as "days"]).padStart(2, "0"));
      // the release moment passed while watching: ask Spotify once what is true now
      const at = el.getAttribute("data-countdown")!;
      if (left.done && loaded && loaded.at < Date.parse(at) && zeroRefreshed !== at && !refreshError) { zeroRefreshed = at; void reload(true); }
    }
  }
  scope.interval(() => tick(), 1000);
  scope.on(document, "visibilitychange", () => tick());
  scope.add(platform.events.on("online", (up) => { if (up && (refreshError || !loaded)) void reload(true); }));
  scope.add(store.events.on("change", ({ keys }) => { if (keys.includes("radar") && loaded) { if (section === "external" && !store.get().radar.external) section = "overview"; paintAll(); } }));

  // the address can change under the mounted view (a link to another section of the same artist)
  scope.add(platform.events.on("route", () => { const q = platform.search(); if (!scope.isDisposed && loaded && q.includes("radar=")) open(sectionOf(q)); }));

  loaded = service.peek(uri);
  paintHead();
  if (loaded) { paintAll(); ctx.ready(); } else replace(body, skeleton(8));
  if (!loaded || !service.isFresh(loaded.at)) void reload(false);
}
