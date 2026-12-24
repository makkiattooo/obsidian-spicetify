/** Profile of a user. Counts, playlists and people come from Spotify; the local summary of the signed-in user stays on this computer. */
import { h, replace, sanitizeText } from "../core/dom.ts";
import { formatDuration, formatNumber } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, Segmented, openPopoverMenu } from "../components/ui.ts";
import type { Person } from "../platform/client.ts";
import type { SpotifyEntity } from "../platform/spotify.ts";
import { change } from "./actions.ts";
import { cardGrid, expandable, section } from "./cards.ts";
import { fold } from "./model.ts";
import { pickSource } from "./source.ts";
import type { PageContext } from "./view.ts";

export function mountProfile(ctx: PageContext): void {
  const { client, platform, root, scope, uri } = ctx, id = decodeURIComponent(uri.split(":")[2] ?? ""), loc = locale();
  const people = (l: Person[]): SpotifyEntity[] => l.map((p) => ({ uri: p.uri, name: p.name, image: p.image || null, type: p.uri.split(":")[1], subtitle: p.followers !== null ? t("prf.followers", { n: formatNumber(p.followers, loc) }) : "" }));
  void client.profile(id).then((p) => {
    if (scope.isDisposed) return;
    const hero = h("header", { class: "ob-hero is-compact" }), lists = h("div"), tops = h("div"), local = h("div"), social = h("div");
    let following = p.isFollowing;
    const paintHero = () => {
      const more = Button(t("home.menu.more"), () => openPopoverMenu(more, [
        { label: t("menu.copy"), iconName: "copy", onSelect: () => void navigator.clipboard.writeText(`https://open.spotify.com/user/${encodeURIComponent(id)}`).then(() => platform.notify(t("menu.copied")), () => platform.notify(t("menu.copyFailed"), true)) },
        ...(p.self ? [{ label: t("prf.edit"), hint: t("acc.browser"), iconName: "edit" as const, onSelect: () => { window.open("https://www.spotify.com/account/profile/"); } }] : []),
        { label: t("page.native"), iconName: "swap", onSelect: () => ctx.store.update({ pageViews: { ...ctx.store.get().pageViews, profile: false } }) },
      ]), { iconName: "more" });
      replace(hero, h("div", { class: "ob-hero-art is-round" }, p.image ? h("img", { src: p.image, alt: "" }) : icon("person", { size: 40 })),
        h("div", { class: "ob-hero-txt" }, h("span", { class: "ob-hero-kind" }, t(p.self ? "prf.you" : "prf.kind")), h("h1", { class: p.name.length > 20 ? "is-mid" : "" }, p.name),
          h("div", { class: "ob-hero-facts" }, ...[p.playlists.length ? t("prf.playlists", { n: p.playlists.length }) : "", p.followers !== null ? t("prf.followers", { n: formatNumber(p.followers, loc) }) : "", p.following !== null ? t("prf.following", { n: formatNumber(p.following, loc) }) : ""].filter(Boolean).map((x) => h("span", null, x))),
          h("div", { class: "ob-inline" }, following === null ? null : Button(t(following ? "prf.unfollow" : "prf.follow"), () => { const on = !following; void change(ctx, () => client.follow(p.uri, on), "").then((ok) => { if (ok) { following = on; paintHero(); } }); }, { variant: following ? "default" : "primary" }), more)));
    };
    paintHero();
    const cards = p.playlists.map((x): SpotifyEntity => ({ uri: x.uri, name: x.name, image: x.image || null, type: "playlist", subtitle: x.followers ? t("page.likes", { n: formatNumber(x.followers, loc) }) : x.owner }));
    if (cards.length) {
      const grid = h("div"), find = h("input", { type: "search", class: "ob-input", placeholder: t("page.findPlaylist"), "aria-label": t("page.findPlaylist") }), draw = () => { const q = fold(find.value.trim()), hit = cards.filter((c) => !q || fold(c.name).includes(q)); replace(grid, hit.length ? cardGrid(ctx, hit) : h("p", { class: "ob-muted" }, t("lib.noMatch"))); };
      find.addEventListener("input", draw); draw();
      replace(lists, cards.length > 8 ? section("lists", t("prf.public"), grid, find) : expandable(ctx, "lists", t("prf.public"), cards));
    } else replace(lists, section("lists", t("prf.public"), h("p", { class: "ob-muted" }, t("prf.noLists"))));
    replace(root, hero, h("div", { class: "ob-prf" }, local, tops, lists, social));
    ctx.ready();
    for (const kind of ["following", "followers"] as const) void client.people(id, kind).then((l) => {
      if (scope.isDisposed || !l.length) return;
      const artists = l.filter((x) => x.uri.startsWith("spotify:artist:")), users = l.filter((x) => x.uri.startsWith("spotify:user:"));
      const add = (key: string, some: Person[]) => { const e = expandable(ctx, key, t(`prf.s.${key}`), people(some)); if (e) social.append(e); };
      if (kind === "following") { add("artists", artists); add("users", users); } else add("followers", l);
    }, () => undefined);
    if (!p.self) return;
    let range: "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM" = "SHORT_TERM";
    const loadTop = () => void client.top(range).then((r) => {
      if (scope.isDisposed) return;
      const artists = r.artists.map((a: any): SpotifyEntity => ({ uri: a.uri, name: sanitizeText(a.profile?.name, 200), image: pickSource(a.visuals?.avatarImage?.sources) || null, type: "artist", subtitle: t("home.kind.artist") })).filter((x) => x.name);
      const tracks = r.tracks.map((a: any): SpotifyEntity => ({ uri: a.uri, name: sanitizeText(a.name, 200), image: pickSource(a.albumOfTrack?.coverArt?.sources) || null, type: "track", subtitle: (a.artists?.items ?? []).map((x: any) => sanitizeText(x?.profile?.name, 120)).join(", ") })).filter((x) => x.name);
      replace(tops, h("div", { class: "ob-inline ob-prf-range" }, Segmented(range, (["SHORT_TERM", "MEDIUM_TERM", "LONG_TERM"] as const).map((k) => [k, t(`prf.r.${k}`)]), (k) => { range = k; loadTop(); }), h("small", { class: "ob-muted" }, t("prf.onlyYou"))), expandable(ctx, "topa", t("prf.topArtists"), artists), expandable(ctx, "topt", t("prf.topTracks"), tracks));
    }, () => { if (!scope.isDisposed) replace(tops, section("topa", t("prf.topArtists"), h("p", { class: "ob-muted" }, t("prf.topFailed")), Button(t("retry"), () => { platform.remote.allowRetry(`client:top:${range}`); loadTop(); }))); });
    loadTop();
    if (ctx.store.get().historyEnabled) void Promise.all([ctx.history.getAnalytics("30d", { includeComparison: false }), ctx.history.getHeaderStats()]).then(([a, s]) => {
      if (scope.isDisposed || !s.hasHistory) return;
      const kpi = (v: string, l: string) => h("div", { class: "ob-sum-kpi" }, h("strong", null, v), h("span", null, l));
      replace(local, section("local", t("prf.local"), [h("div", { class: "ob-sum-kpis" }, kpi(formatDuration(a.overview.totalListenedMs, loc), t("prf.month")), kpi(formatNumber(a.overview.qualifiedPlays, loc), t("sum.plays")), kpi(String(s.currentStreak), t("prf.streak"))), h("p", { class: "ob-hint" }, t("prf.localHint"))], h("button", { type: "button", class: "ob-plink", onClick: () => ctx.openInsights() }, t("insights.title"))));
    }, () => undefined);
  }, (e) => ctx.giveUp(e));
}
