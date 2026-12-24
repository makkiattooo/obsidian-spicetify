/** Details of a track: Spotify's data and the user's own listening, kept apart. A field without a known value is left out. */
import { h, replace } from "../core/dom.ts";
import { formatClock, formatDuration, formatNumber } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, IconButton, openPanel } from "../components/ui.ts";
import { artwork, skeleton } from "../dashboard/kit.ts";
import type { HistoryService } from "../history/service.ts";
import type { ClientServices } from "../platform/client.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { Track } from "../platform/track.ts";
import type { ConfigStore } from "../state/store.ts";
import { sanitizeText } from "../core/dom.ts";
import { pickPlaylist, playlistsWith, setSaved } from "../pages/actions.ts";
import type { VideoService } from "./video.ts";

/** One line per right; labels often send the same owner as both © and ℗, or several times. */
export function rightsOf(items: unknown): [string, string][] {
  const out = new Map<string, string>();
  for (const c of Array.isArray(items) ? items : []) {
    const text = sanitizeText((c as any)?.text, 200).replace(/^\s*(?:\([CP]\)|[©℗])\s*/i, "").trim(), mark = (c as any)?.type === "P" ? "℗" : "©";
    if (text) { const had = out.get(text); out.set(text, had && !had.includes(mark) ? `${had} ${mark}` : had ?? mark); }
  }
  return [...out].slice(0, 2).map(([text, mark]) => [mark, text]);
}

export interface DetailsDeps { platform: SpotifyPlatform; store: ConfigStore; history: HistoryService; client: ClientServices; video: VideoService }

export function openDetails(anchor: HTMLElement, d: DetailsDeps, tr: Track): void {
  const { platform } = d, id = tr.uri.split(":")[2], isTrack = tr.uri.startsWith("spotify:track:");
  const go = (uri: string) => { const p = platform.uriToPath(uri); if (p) { close(); platform.navigate(p); } };
  const link = (name: string, uri?: string) => (uri && platform.uriToPath(uri) ? h("button", { type: "button", class: "ob-plink", onClick: () => go(uri) }, name) : h("span", null, name));
  const row = (label: string, ...v: (Node | string | null)[]) => h("div", { class: "ob-det-row" }, h("dt", null, label), h("dd", null, ...v));
  const spot = h("dl", { class: "ob-det" }, row(t("det.duration"), formatClock(tr.durationMs))), credits = h("div", null, isTrack ? skeleton(2) : null), mine = h("div", null, skeleton(2)), lists = h("div", null, isTrack ? skeleton(2) : null);
  const part = (title: string, source: string, ...body: (HTMLElement | null)[]) => h("section", null, h("header", null, h("h3", null, title), h("small", { class: "ob-muted" }, source)), ...body);
  const snap = platform.snapshot(), current = snap.track?.uri === tr.uri;
  const save = IconButton("favorite", t("dock_favorite_add"), () => void platform.savedStatus([tr.uri]).then((s) => setSaved(d, [tr.uri], !s?.[0])).then(like), { size: 20 });
  const like = () => void platform.savedStatus([tr.uri]).then((s) => { const on = s?.[0] === true; save.classList.toggle("is-active", on); replace(save, icon("favorite", { size: 20, fill: on })); save.setAttribute("aria-label", t(on ? "dock_favorite_remove" : "dock_favorite_add")); save.title = save.getAttribute("aria-label")!; });
  const body = h("div", { class: "ob-details" },
    h("header", { class: "ob-det-head" }, artwork(tr.image, "ob-det-art", "album"), h("div", null, h("h2", null, tr.title), h("p", null, ...tr.artists.flatMap((a, i) => [i ? ", " : null, link(a.name, a.uri)])), tr.album ? h("p", null, link(tr.album, tr.albumUri)) : null)),
    h("div", { class: "ob-inline" }, Button(t("home.action.play"), () => platform.play(tr.uri), { iconName: "play", variant: "primary" }), save, isTrack ? IconButton("add", t("page.addToPlaylist"), () => { const a = anchor.isConnected ? anchor : document.body; close(); pickPlaylist(a, d, [tr.uri]); }, { size: 20 }) : null,
      IconButton("queue", t("menu.queue"), () => void platform.addToQueue([tr.uri]).then((ok) => platform.notify(ok ? t("center_drop_added", { n: 1 }) : t("center_drop_failed"), !ok)), { size: 20 }), isTrack ? IconButton("radio", t("page.radio"), () => platform.play(`spotify:station:track:${id}`), { size: 20 }) : null,
      IconButton("copy", t("menu.copy"), () => void navigator.clipboard.writeText(`https://open.spotify.com/${tr.uri.split(":")[1]}/${id}`).then(() => platform.notify(t("menu.copied")), () => platform.notify(t("menu.copyFailed"), true)), { size: 20 })),
    part(t("det.about"), "Spotify", spot, credits), part(t("det.mine"), t("det.localOnly"), mine), isTrack ? part(t("det.playlists"), "Spotify", lists) : null);
  const close = openPanel(anchor, body, { label: t("act.player.details"), width: 460, maxHeight: 820 });
  const alive = () => body.isConnected, loc = locale(), date = (v: number | string, y = false) => new Date(v).toLocaleDateString(loc, y ? { year: "numeric", timeZone: "UTC" } : { dateStyle: "medium", timeZone: typeof v === "string" ? "UTC" : undefined });
  like();
  if (isTrack) {
    void platform.query("getTrack", { uri: tr.uri }).then((r) => {
      const x = r?.trackUnion, al = x?.albumOfTrack;
      if (!alive() || !x) return;
      const rel = al?.date, disc = Number(x.discNumber), no = Number(x.trackNumber), plays = Number(x.playcount);
      spot.append(...[
        rel?.isoString ? row(t("det.released"), date(rel.isoString, rel.precision === "YEAR")) : null,
        no ? row(t("det.number"), disc > 1 ? t("det.disc", { n: no, disc }) : String(no)) : null,
        plays > 0 ? row(t("det.plays"), formatNumber(plays, loc)) : null,
        x.contentRating?.label ? row(t("det.rating"), t(x.contentRating.label === "EXPLICIT" ? "det.explicit" : "det.clean")) : null,
        al?.label ? row(t("page.label"), sanitizeText(al.label, 120)) : null,
        al?.type ? row(t("det.type"), t(`album.${["SINGLE", "EP", "COMPILATION"].includes(al.type) ? al.type.toLowerCase() : "album"}`)) : null,
        row(t("det.video"), t(x.associationsV3?.videoAssociations?.totalCount > 0 || x.associations?.associatedVideos?.totalCount > 0 || (current && d.video.get().canVideo) ? "det.yes" : "det.no")),
        ...rightsOf(al?.copyright?.items).map(([k, v]) => row(k, v)),
      ].filter((n) => !!n) as Node[]);
    }, () => undefined);
    void platform.query("queryTrackCreditsGroupedModal", { trackUri: tr.uri, contributorsLimit: 100, contributorsOffset: 0 }).then((r) => {
      if (!alive()) return;
      const groups = (r?.trackUnion?.creditsTrait?.contributors?.items ?? r?.trackUnion?.creditsTrait?.groups?.items ?? []) as any[], by = new Map<string, { name: string; uri?: string }[]>();
      const put = (role: string, name: unknown, uri?: string) => { const n = sanitizeText(name, 120), k = sanitizeText(role, 60) || t("det.credits"); if (n) by.set(k, [...(by.get(k) ?? []).filter((q) => q.name !== n), { name: n, uri }]); };
      for (const g of groups) { if (g?.contributors?.items) for (const c of g.contributors.items) put(g.name ?? g.role ?? c.role, c.name, c.uri); else for (const role of [g?.role ?? g?.roles?.[0]?.name ?? ""].flat()) put(String(role), g?.name, g?.uri); }
      replace(credits, by.size ? h("dl", { class: "ob-det" }, ...[...by].map(([k, l]) => row(k, ...l.flatMap((c, i) => [i ? ", " : null, link(c.name, c.uri)])))) : null);
    }, () => replace(credits));
    void playlistsWith(tr.uri).then((l) => { if (alive()) replace(lists, l === null ? h("p", { class: "ob-muted" }, t("det.unknown")) : l.length ? h("div", { class: "ob-chips" }, ...l.map((p) => h("button", { type: "button", class: "ob-chip", onClick: () => go(p.uri) }, p.name))) : h("p", { class: "ob-muted" }, t("det.nowhere"))); });
  }
  if (current) spot.append(row(t("det.source"), snap.contextUri && platform.uriToPath(snap.contextUri) ? link(t(`home.kind.${snap.contextUri.split(":")[1]}`), snap.contextUri) : t("det.unknown")));
  void d.history.getTrackStats(tr.uri).then((s) => {
    if (!alive()) return;
    replace(mine, !s ? h("p", { class: "ob-muted" }, t("det.off")) : !s.listens ? h("p", { class: "ob-muted" }, t("det.never")) : h("dl", { class: "ob-det" }, row(t("det.myPlays"), String(s.qualifiedPlays)), row(t("det.myTime"), formatDuration(s.totalMs, loc)), s.firstTs ? row(t("det.first"), date(s.firstTs)) : null, s.lastTs ? row(t("det.last"), date(s.lastTs)) : null));
  }, () => replace(mine, h("p", { class: "ob-muted" }, t("det.off"))));
}
