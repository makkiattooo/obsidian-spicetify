/** Artist page: one Spotify answer (`queryArtistOverview`) plus the listening recorded on this computer. */
import { h, replace, safeImageUrl, sanitizeText, setAttr } from "../core/dom.ts";
import { formatDuration, formatNumber, formatRelative } from "../core/format.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { IconButton, openPopoverMenu } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import type { SpotifyEntity } from "../platform/spotify.ts";
import { TRACK_COLUMNS } from "../state/config.ts";
import { gqlCards, gqlRow, pickSource } from "./source.ts";
import { DEFAULT_SORT, type Row, type Stats } from "./model.ts";
import { TrackList, type ListOptions } from "./list.ts";
import { membership } from "../playlists/membership.ts";
import { change, openRowMenu, pickPlaylist, setSaved } from "./actions.ts";
import { cardGrid, expandable, section } from "./cards.ts";
import type { PageContext } from "./view.ts";
import { overviewRaw } from "../radar/service.ts";
import { radarButton } from "../radar/entry.ts";

interface Artist {
  name: string; image: string; header: string; verified: boolean; listeners: number | null; followers: number | null; rank: number | null; bio: string[]; links: { name: string; url: string }[];
  cities: { name: string; n: number }[]; top: Row[]; saved: boolean | null; gallery: string[];
  releases: Record<"popular" | "albums" | "singles" | "compilations", SpotifyEntity[]>; totals: Record<string, number>;
  playlists: SpotifyEntity[]; featuring: SpotifyEntity[]; related: SpotifyEntity[]; appears: SpotifyEntity[]; videos: SpotifyEntity[];
}
const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

/** Biography text without markup: the parser never runs scripts and only text is taken out. */
function plain(html: string): string[] {
  if (!html) return [];
  const text = typeof DOMParser === "undefined" ? html.replace(/<[^>]+>/g, "") : new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n"), "text/html").body.textContent ?? "";
  return text.split(/\n+/).map((x) => sanitizeText(x.trim(), 4000)).filter(Boolean);
}

export function parseArtist(a: any): Artist | null {
  if (!a?.profile?.name) return null;
  const d = a.discography ?? {}, rel = a.relatedContent ?? {};
  return {
    name: sanitizeText(a.profile.name, 300), image: pickSource(a.visuals?.avatarImage?.sources, 640), header: safeImageUrl(a.headerImage?.data?.sources?.[0]?.url ?? ""),
    verified: a.onPlatformReputationTrait?.verification?.isVerified === true || a.profile.verified === true, listeners: num(a.stats?.monthlyListeners), followers: num(a.stats?.followers), rank: num(a.stats?.worldRank),
    bio: plain(a.profile.biography?.text ?? ""), links: (a.profile.externalLinks?.items ?? []).map((l: any) => ({ name: sanitizeText(l?.name, 40), url: String(l?.url ?? "") })).filter((l: any) => /^https:\/\//.test(l.url) && l.name),
    cities: (a.stats?.topCities?.items ?? []).map((c: any) => ({ name: sanitizeText(c?.city, 80), n: Number(c?.numberOfListeners) || 0 })).filter((c: any) => c.name),
    top: (d.topTracks?.items ?? []).map((x: any, i: number) => gqlRow(x, i)).filter((r: Row | null): r is Row => !!r), saved: typeof a.saved === "boolean" ? a.saved : null,
    gallery: (a.visuals?.gallery?.items ?? []).map((g: any) => pickSource(g?.sources, 700)).filter(Boolean),
    releases: { popular: gqlCards(d.popularReleasesAlbums?.items), albums: gqlCards(d.albums?.items), singles: gqlCards(d.singles?.items), compilations: gqlCards(d.compilations?.items) },
    totals: { popular: Number(d.popularReleasesAlbums?.totalCount) || 0, albums: Number(d.albums?.totalCount) || 0, singles: Number(d.singles?.totalCount) || 0, compilations: Number(d.compilations?.totalCount) || 0 },
    playlists: gqlCards(a.profile.playlistsV2?.items), featuring: gqlCards(rel.featuringV2?.items), related: gqlCards(rel.relatedArtists?.items), appears: gqlCards(rel.appearsOn?.items), videos: gqlCards(a.relatedMusicVideos?.items),
  };
}

export function mountArtist(ctx: PageContext): void {
  const { platform, store, history, scope, root, uri } = ctx;
  let data: Artist | null = null, stats: Stats = new Map(), all = false, saved: boolean | null = null;
  const likes = new Map<string, boolean>();
  const here = (): boolean => platform.snapshot().contextUri === uri;

  const opts = (): ListOptions => ({ layout: "classic", density: store.get().listDensity, album: false, reorder: false, columns: { ...Object.fromEntries(TRACK_COLUMNS.map((k) => [k, false])) as ListOptions["columns"], index: true, cover: true, playcount: true, lists: true, like: true, duration: true } });
  const list = new TrackList(root, opts(), {
    membership: membership(platform), onLists: (rows, anchor) => pickPlaylist(anchor, ctx, rows.map((r) => r.uri)),
    stats: () => stats, liked: (u) => likes.get(u) ?? null, sort: () => DEFAULT_SORT, onSort: () => {},
    playing: () => { const s = platform.snapshot(); return s.track ? { uri: s.track.uri, paused: s.isPaused } : null; },
    onPlay: (r) => { const s = platform.snapshot(); if (s.track?.uri === r.uri && here()) platform.togglePlay(); else void platform.playList(uri, null, { uri: r.uri, uid: r.uid, index: r.index }).then((ok) => { if (!ok) platform.notify(t("page.changeFailed"), true); }); },
    onLike: (r) => void setSaved(ctx, [r.uri], likes.get(r.uri) !== true).then(() => readLikes([r], true)),
    onMenu: (rows, e) => openRowMenu(ctx, rows, e, { liked: (u) => likes.get(u) ?? null }),
    onLink: (u) => { const p = platform.uriToPath(u); if (p) platform.navigate(p); },
    onMove: () => {}, onRemove: () => {}, onVisible: (rows) => void readLikes(rows), onSelection: () => {},
  });
  scope.add(() => list.dispose());
  async function readLikes(rows: Row[], again = false): Promise<void> {
    const want = rows.map((r) => r.uri).filter((u) => again || !likes.has(u));
    const got = want.length ? await platform.savedStatus(want) : null;
    if (!got || scope.isDisposed) return;
    want.forEach((u, i) => likes.set(u, got[i]));
    list.paintStates();
  }

  const playBtn = h("button", { type: "button", class: "ob-play-lg", onClick: () => { if (here()) platform.togglePlay(); else platform.play(uri); } }, icon("play", { size: 28, fill: true }));
  const follow = h("button", { type: "button", class: "ob-btn", onClick: () => { const on = !saved; void change(ctx, () => (globalThis as any).Spicetify.Platform.LibraryAPI[on ? "add" : "remove"]({ uris: [uri] }), t(on ? "artist.followed" : "artist.unfollowed")).then(() => readFollow()); } });
  async function readFollow(): Promise<void> { const r = await platform.savedStatus([uri]); if (scope.isDisposed) return; if (r) saved = r[0]; paintFollow(); }
  function paintFollow(): void { follow.hidden = saved === null; follow.textContent = t(saved ? "artist.following" : "artist.follow"); setAttr(follow, "aria-pressed", String(saved === true)); follow.classList.toggle("is-on", saved === true); }
  const playState = () => {
    const on = here() && !platform.snapshot().isPaused;
    setIcon(playBtn.firstElementChild as SVGSVGElement, on ? "pause" : "play", true);
    setAttr(playBtn, "aria-label", t(on ? "dock_pause" : "home.action.play"));
    list.paintStates();
  };

  const mine = h("div", { class: "ob-amine", hidden: true });
  async function paintMine(): Promise<void> {
    if (!data) return;
    const s = await history.getArtistStats(data.name, "all").catch(() => null);
    if (scope.isDisposed) return;
    mine.hidden = !s?.listens;
    if (!s?.listens) return;
    const loc = locale(), kpi = (v: string, l: string) => h("div", { class: "ob-sum-kpi" }, h("strong", null, v), h("span", null, l));
    replace(mine, section("mine", t("artist.mine"), [
      h("div", { class: "ob-sum-kpis" }, kpi(formatNumber(s.qualifiedPlays, loc), t("sum.plays")), kpi(formatDuration(s.totalMs, loc), t("sum.time")), s.rank ? kpi(`#${s.rank}`, t("artist.myRank", { n: s.ofArtists ?? 0 })) : null, s.lastTs ? kpi(formatRelative(s.lastTs, Date.now(), loc), t("artist.last")) : null),
    ]));
    list.invalidateOffset();
  }

  function discography(d: Artist): HTMLElement | null {
    const kinds = (["popular", "albums", "singles", "compilations"] as const).filter((k) => d.releases[k].length);
    if (!kinds.length) return null;
    let tab = kinds[0] as (typeof kinds)[number];
    const box = h("div"), tabs = h("div", { class: "ob-page-chips", role: "tablist" });
    const id = uri.split(":")[2];
    const paint = () => {
      replace(tabs, ...kinds.map((k) => h("button", { type: "button", role: "tab", "aria-selected": String(k === tab), class: `ob-chip2${k === tab ? " is-on" : ""}`, onClick: () => { tab = k; paint(); } }, t(`artist.${k}`), k !== "popular" && d.totals[k] ? h("small", null, String(d.totals[k])) : null)));
      replace(box, cardGrid(ctx, d.releases[tab], { rows: tab === "popular" ? 2 : 2 }));
    };
    paint();
    return section("disc", t("artist.discography"), [tabs, box], h("button", { type: "button", class: "ob-plink", onClick: () => platform.navigate(`/artist/${id}/discography/all`) }, t("page.showAll")));
  }

  function about(d: Artist): HTMLElement | null {
    if (!d.bio.length && !d.cities.length && !d.gallery.length) return null;
    const loc = locale(), max = Math.max(1, ...d.cities.map((c) => c.n));
    const text = h("div", { class: "ob-about-bio" }, ...d.bio.map((p) => h("p", null, p)));
    const more = d.bio.join("").length > 700 ? h("button", { type: "button", class: "ob-plink", "aria-expanded": "false", onClick: () => { const on = text.classList.toggle("is-all"); setAttr(more!, "aria-expanded", String(on)); more!.textContent = t(on ? "page.showLess" : "page.showMore"); } }, t("page.showMore")) : null;
    return section("about", t("artist.about"), h("div", { class: "ob-about" },
      h("div", null, d.gallery.length ? h("div", { class: "ob-about-gal" }, ...d.gallery.slice(0, 4).map((g) => h("img", { src: g, alt: "", loading: "lazy", decoding: "async" }))) : null, text, more),
      h("aside", null,
        h("div", { class: "ob-sum-kpis" }, d.followers ? h("div", { class: "ob-sum-kpi" }, h("strong", null, formatNumber(d.followers, loc)), h("span", null, t("artist.followers"))) : null, d.rank ? h("div", { class: "ob-sum-kpi" }, h("strong", null, `#${d.rank}`), h("span", null, t("artist.rank"))) : null),
        d.cities.length ? h("div", { class: "ob-sum-bars" }, h("h3", null, t("artist.cities")), ...d.cities.map((c) => h("div", { class: "ob-sum-bar" }, h("span", null, c.name), h("i", { style: `--v:${c.n / max}` }), h("b", null, formatNumber(c.n, loc, { notation: "compact" }))))) : null,
        d.links.length ? h("div", { class: "ob-page-chips" }, ...d.links.map((l) => h("a", { class: "ob-chip2", href: l.url, target: "_blank", rel: "noopener noreferrer" }, icon("openNew", { size: 16 }), l.name))) : null)));
  }

  function build(d: Artist): void {
    const loc = locale(), style = store.get().artistHeader, wide = d.header || "";
    const more = d.top.length > 5 ? h("button", { type: "button", class: "ob-plink", onClick: () => { all = !all; list.setRows(d.top.slice(0, all ? 10 : 5)); more!.textContent = t(all ? "page.showLess" : "page.showMore"); } }, t("page.showMore")) : null;
    type Tab = "overview" | "music" | "about";
    const present = (l: (HTMLElement | null)[]) => l.filter((x): x is HTMLElement => !!x);
    const panes: Record<Tab, () => HTMLElement[]> = {
      overview: () => present([d.top.length ? section("top", t("artist.top"), list.el, more) : null, mine,
        expandable(ctx, "latest", t("artist.popular"), d.releases.popular), expandable(ctx, "related", t("artist.related"), d.related)]),
      music: () => present([discography(d), expandable(ctx, "videos", t("artist.videos"), d.videos, { wide: true }), expandable(ctx, "appears", t("artist.appears"), d.appears)]),
      about: () => present([about(d), expandable(ctx, "feat", t("artist.featuring", { name: d.name }), [...d.playlists, ...d.featuring].filter((e, i, l) => l.findIndex((x) => x.uri === e.uri) === i))]),
    };
    const labels: Record<Tab, string> = { overview: t("radar.tab.overview"), music: t("artist.discography"), about: t("artist.about") };
    const body = h("div", { class: "ob-abody" }), tabs = h("div", { class: "ob-atabs", role: "tablist" });
    const show = (tab: Tab) => {
      replace(tabs, ...(Object.keys(panes) as Tab[]).map((k) => h("button", { type: "button", role: "tab", "aria-selected": String(k === tab), class: k === tab ? "is-on" : "", onClick: () => show(k) }, labels[k])));
      replace(body, ...panes[tab]());
      list.invalidateOffset();
    };
    const hero = h("header", { class: `ob-hero is-artist is-${style}${wide ? " has-photo" : ""}` },
      wide ? h("div", { class: "ob-hero-photo", style: `background-image:url("${wide}")`, "aria-hidden": "true" }) : null,
      !wide || style === "compact" ? h("div", { class: "ob-hero-art is-round" }, d.image ? h("img", { src: d.image, alt: "" }) : icon("artist", { size: 40 })) : null,
      h("div", { class: "ob-hero-txt" }, d.verified ? h("span", { class: "ob-hero-kind" }, icon("verified", { size: 20, fill: true }), t("artist.verified")) : h("span", { class: "ob-hero-kind" }, t("artist.artist")),
        h("h1", { class: d.name.length > 24 ? "is-mid" : "" }, d.name), d.listeners ? h("div", { class: "ob-hero-facts" }, h("span", null, t("artist.listeners", { n: formatNumber(d.listeners, loc) }))) : null));
    const moreBtn = IconButton("more", t("dock_overflow"), () => openPopoverMenu(moreBtn, [...entityMenuItems(ctx, uri, undefined, { name: d.name, image: d.image }).filter((i) => i.iconName !== "openNew"), { label: t("page.radio"), iconName: "queueAuto", onSelect: () => platform.play(`spotify:station:artist:${uri.split(":")[2]}`) }, { label: t("page.native"), iconName: "swap", onSelect: () => store.update({ pageViews: { ...store.get().pageViews, artist: false } }) }]), { size: 24, className: "ob-page-ic" });
    replace(root, hero, h("div", { class: "ob-page-bar" }, playBtn, IconButton("shuffle", t("page.shufflePlay"), () => { platform.setShuffle(true); platform.play(uri); }, { size: 24, className: "ob-page-ic" }), follow, store.get().radar.enabled && store.get().radar.entry ? radarButton(platform, uri) : null, moreBtn), tabs, body);
    list.setOptions(opts());
    list.setRows(d.top.slice(0, all ? 10 : 5));
    show("overview");
    scope.resize(hero, () => list.invalidateOffset());
  }

  // the same request and cache entry Radar reads, so opening Radar from here costs nothing
  overviewRaw(platform.remote, uri, platform.spotifyLocale() ?? "", 30 * 60_000).then((raw) => parseArtist(raw.data?.artistUnion)).then((d) => {
    if (scope.isDisposed) return;
    if (!d) { ctx.giveUp("no data"); return; }
    data = d; saved = d.saved;
    build(d); paintFollow(); playState(); ctx.ready();
    void readFollow(); void paintMine();
  }, ctx.giveUp);
  void history.getSignals().then((m) => { if (scope.isDisposed) return; stats = m; if (data) { list.setOptions(opts()); list.setRows(data.top.slice(0, all ? 10 : 5)); } }, () => undefined);
  scope.add(platform.events.on("song", playState));
  scope.add(platform.events.on("playpause", playState));
  scope.add(platform.events.on("library", () => { void readFollow(); if (data) void readLikes(data.top, true); }));
  scope.add(history.events.on("recorded", () => void paintMine()));
}
