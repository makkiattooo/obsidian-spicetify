/** Upcoming release and release history. */
import { h, replace } from "../../core/dom.ts";
import { formatDuration, formatNumber } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import { locale, t } from "../../i18n/index.ts";
import { Button, Select } from "../../components/ui.ts";
import { availability } from "../logic.ts";
import { mergeReleases, type AlbumFacts } from "../parse.ts";
import type { RadarRelease, RadarTrack, RadarUpcoming, ReleaseKind } from "../types.ts";
import { art, badge, block, chips, dateText, empty, go, note, panel, pre, problem, skeleton, type RadarView } from "./kit.ts";

/** Updated by the view's one shared clock. */
export function countdownEl(releaseAt: string): HTMLElement {
  const units = ["days", "hours", "minutes", "seconds"] as const;
  return h("div", { class: "obr-count", role: "timer", "data-countdown": releaseAt },
    ...units.map((u) => h("span", { class: "obr-count-cell" }, h("strong", { "data-unit": u }, "–"), h("small", null, t(`radar.cd.${u}`)))),
    h("span", { class: "obr-count-done", hidden: true }, icon("check", { size: 20 }), t("radar.released")));
}

export function upcomingHero(v: RadarView, u: RadarUpcoming, compact = false): HTMLElement {
  return h("article", { class: `obr-hero${compact ? " is-compact" : ""}` },
    art(u.image, "album", "obr-cover"),
    h("div", { class: "obr-hero-txt" },
      h("span", { class: "obr-kicker" }, t("radar.upcoming"), u.type ? badge(t(`radar.type.${["ALBUM", "EP", "SINGLE", "COMPILATION"].includes(u.type) ? u.type.toLowerCase() : "album"}`)) : null),
      h("h3", null, u.name),
      u.releaseAt ? h("time", { datetime: u.releaseAt }, dateText(u.releaseAt, u.precision !== "DAY")) : note(t("radar.noDate")),
      u.releaseAt ? countdownEl(u.releaseAt) : null,
      h("div", { class: "obr-actions" },
        Button(t("radar.presave"), () => pre(v, u.uri), { variant: "primary", iconName: "openNew" }),
        u.albumUri ? Button(t("radar.openAlbum"), () => go(v, u.albumUri), { iconName: "album" }) : null,
        compact ? Button(t("radar.details"), () => v.open("upcoming"), { variant: "ghost" }) : null)));
}

function trackRow(v: RadarView, tr: RadarTrack): HTMLElement {
  return h("li", { class: `obr-track${tr.playable ? "" : " is-locked"}` },
    h("span", { class: "obr-track-no" }, String(tr.no)),
    tr.playable ? h("button", { type: "button", class: "obr-track-play", "aria-label": `${t("home.action.play")}: ${tr.name}`, onClick: () => v.page.platform.play(tr.uri) }, icon("play", { size: 16, fill: true })) : h("span", { class: "obr-track-play", title: t("radar.unreleased") }, icon("lock", { size: 16 })),
    h("span", { class: "obr-track-name" }, h("strong", null, tr.name, tr.explicit ? icon("explicit", { size: 16 }) : null), h("small", null, tr.artists.join(", "))),
    h("span", { class: "obr-track-state" }, tr.playable ? (tr.playcount ? formatNumber(tr.playcount, locale(), { notation: "compact" }) : t("radar.outNow")) : t("radar.unreleased")),
    h("span", { class: "obr-track-time" }, tr.durationMs ? `${Math.floor(tr.durationMs / 60000)}:${String(Math.round(tr.durationMs / 1000) % 60).padStart(2, "0")}` : ""));
}

export function upcomingSection(v: RadarView): HTMLElement {
  const u = v.data.upcoming;
  if (v.data.broken.includes("upcoming")) return empty("warning", t("radar.err.shape"));
  if (!u) return empty("calendar", t("radar.noUpcoming"), t("radar.noUpcomingHint"));
  const detail = block(v, () => v.service.preRelease(u.uri), (d) => {
    const albumUri = d.albumUri || u.albumUri;
    const box = h("div");
    const paint = (facts: AlbumFacts | null) => {
      // the album page knows play counts; the Countdown Page knows the complete running order
      const tracks = (d.tracks.length ? d.tracks : facts?.tracks ?? []).map((x) => ({ ...x, playcount: facts?.tracks.find((f) => f.uri === x.uri)?.playcount ?? x.playcount }));
      const a = availability(tracks, d.trackTotal);
      const label = facts?.label || d.label, copyright = facts?.copyright || d.copyright;
      replace(box,
        tracks.length ? h("div", { class: "obr-progress" },
          h("span", null, t("radar.available", { n: a.playable, total: a.total })),
          h("span", { class: "obr-meter", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(a.total), "aria-valuenow": String(a.playable) }, h("i", { style: `--v:${a.total ? a.playable / a.total : 0}` })),
          a.runtimeMs ? h("span", null, t(a.complete ? "radar.runtime" : "radar.runtimeKnown", { time: formatDuration(a.runtimeMs, locale()) })) : null) : null,
        tracks.length ? h("ol", { class: "obr-tracks" }, ...tracks.map((x) => trackRow(v, x))) : empty("library", t("radar.noTracks")),
        label || copyright ? h("p", { class: "obr-note" }, [label && `${t("radar.label")}: ${label}`, copyright].filter(Boolean).join(" · ")) : null);
    };
    paint(null);
    const scope = v.scope;
    if (albumUri) v.service.album(albumUri).then((f) => { if (!scope.isDisposed) paint(f); }, () => undefined);
    return box;
  }, 6);
  return h("div", { class: "obr-stack" }, upcomingHero(v, u), panel(t("radar.tracklist"), detail), note(t("radar.upcomingNote")));
}

export function releaseCard(v: RadarView, r: RadarRelease): HTMLElement {
  return h("button", { type: "button", class: "obr-release", onClick: () => go(v, r.uri) },
    art(r.image, "album"),
    h("span", { class: "obr-release-txt" }, h("strong", { title: r.name }, r.name),
      h("span", null, [dateText(r.date), t(`radar.type.${r.kind}`)].filter(Boolean).join(" · ")),
      r.editions.length ? h("span", { class: "obr-tags" }, ...r.editions.map((e) => badge(t(`radar.ed.${e}`)))) : null));
}

export function historySection(v: RadarView): HTMLElement {
  if (v.data.broken.includes("releases")) return empty("warning", t("radar.err.shape"));
  const st = v.state.history, scope = v.scope;
  let loaded: RadarRelease[] = v.data.releases, total = 0, pages = 0, busy = false, failed: unknown = null;
  const known = v.data.releaseTotals.albums + v.data.releaseTotals.singles + v.data.releaseTotals.compilations;
  const box = h("div", { class: "obr-stack" });
  const paint = () => {
    const rows = loaded.filter((r) => st.kind === "all" || r.kind === st.kind);
    if (st.order === "old") rows.reverse(); else if (st.order === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
    const years = new Map<string, RadarRelease[]>();
    for (const r of rows) { const y = st.order === "name" ? "" : r.date.slice(0, 4) || "—"; const g = years.get(y); if (g) g.push(r); else years.set(y, [r]); }
    const more = total ? pages * 50 < total : true;
    replace(box,
      h("div", { class: "obr-tools" },
        chips<ReleaseKind | "all">(t("radar.filter"), st.kind, [["all", t("all")], ["album", t("radar.type.album")], ["ep", t("radar.type.ep")], ["single", t("radar.type.single")], ["compilation", t("radar.type.compilation")]], (k) => { st.kind = k; paint(); }),
        Select(st.order, [["new", t("radar.sort.newest")], ["old", t("radar.sort.oldest")], ["name", t("radar.sort.name")]], t("radar.sort"), (o) => { st.order = o; paint(); })),
      note(t("radar.shownOf", { n: loaded.length, total: Math.max(total || known, loaded.length) })),
      rows.length ? h("div", { class: "obr-timeline" }, ...[...years].map(([y, list]) => h("div", { class: "obr-year" }, y ? h("h3", null, y) : null, h("div", { class: "obr-grid" }, ...list.map((r) => releaseCard(v, r)))))) : empty("album", t("radar.noMatch")),
      busy ? skeleton(2) : failed ? problem(failed, () => { v.service.refresh(v.uri); void load(); }) : more ? Button(t("radar.loadMore"), () => { st.pages++; void load(); }) : null);
  };
  async function load(): Promise<void> {
    if (busy) return;
    busy = true; failed = null; paint();
    try {
      // one page at a time; coming back restores as many pages as were open, from the cache
      while (pages < st.pages && (!total || pages * 50 < total)) {
        const page = await v.service.discography(v.uri, pages * 50);
        if (scope.isDisposed) return;
        total = page.total; pages++;
        loaded = mergeReleases(loaded, page.items);
      }
    } catch (e) { failed = e; }
    busy = false;
    if (!scope.isDisposed) paint();
  }
  paint();
  void load();
  return box;
}
