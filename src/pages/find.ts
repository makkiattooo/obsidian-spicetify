/** Spotify's catalogue search and browse answers, mapped to rows and cards. */
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { Row } from "./model.ts";
import { gqlCard, gqlCards, gqlRow, pickSource } from "./source.ts";

export const SEARCH_KINDS = ["tracks", "artists", "albums", "playlists", "videos", "shows", "episodes", "audiobooks", "users", "genres"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
/** What each kind is called in Spotify's answers. */
const SPOTIFY: Record<SearchKind, [query: string, field: string]> = {
  tracks: ["searchTracks", "tracksV2"], artists: ["searchArtists", "artists"], albums: ["searchAlbums", "albumsV2"], playlists: ["searchPlaylists", "playlists"], videos: ["searchVideos", "topResultsV2"],
  shows: ["searchPodcasts", "podcasts"], episodes: ["searchEpisodes", "episodes"], audiobooks: ["searchAudiobooks", "audiobooks"], users: ["searchUsers", "users"], genres: ["searchGenres", "genres"],
};
export interface Found { rows: Row[]; cards: SpotifyEntity[]; total: number }
export interface SearchAnswer { top: SpotifyEntity[]; kinds: Record<SearchKind, Found> }

const label = (v: any): string => sanitizeText(v?.transformedLabel ?? "", 200);
const vars = (q: string, offset: number, limit: number, top: number) => ({
  searchTerm: q, offset, limit, numberOfTopResults: top, includeAudiobooks: true, includeArtistHasConcertsField: false, includePreReleases: false, includeAlbumPreReleases: false,
  includeEpisodeContentRatingsV2: false, includeLocalConcertsField: false, includeAuthors: false, sectionFilters: ["GENERIC"],
});

function cardOf(x: any): SpotifyEntity | null {
  const d = x?.item?.data ?? x?.data ?? x;
  if (d?.__typename === "Genre") return { uri: String(d.uri), name: sanitizeText(d.name, 200), subtitle: "", image: pickSource(d.image?.sources, 640), type: "genre" };
  return gqlCard(d);
}
function read(v: any, kind: SearchKind): Found {
  const f = v?.[SPOTIFY[kind][1]], items: any[] = f?.items ?? (kind === "videos" ? f?.itemsV2 : null) ?? [];
  const seen = new Set<string>(), fresh = (e: { uri: string } | null): boolean => !!e && !seen.has(e.uri) && !!seen.add(e.uri);
  const rows = kind === "tracks" ? items.map((x, i) => gqlRow(x?.item?.data ?? x?.data ?? x, i)).filter((r): r is Row => fresh(r)) : [];
  const cards = kind === "tracks" ? [] : items.map(cardOf).filter((e): e is SpotifyEntity => fresh(e));
  return { rows, cards, total: Number(f?.totalCount) || rows.length || cards.length };
}
export function parseSearch(v: any): SearchAnswer {
  return { top: gqlCards(v?.topResultsV2?.itemsV2), kinds: Object.fromEntries(SEARCH_KINDS.map((k) => [k, k === "videos" ? { rows: [], cards: [], total: 0 } : read(v, k)])) as SearchAnswer["kinds"] };
}

const TTL = 10 * 60_000;
export const searchAll = (p: SpotifyPlatform, q: string): Promise<SearchAnswer> => p.remote.get(`find:${q}`, TTL, async () => {
  const v = (await p.queryWhenReady("searchDesktop", vars(q, 0, 20, 8)))?.searchV2;
  if (!v) throw new Error("no search answer");
  return parseSearch(v);
});
export const SEARCH_PAGE = 50;
/** Videos have no paging: Spotify only gives a longer list of top results, so each page asks for all of them again. */
export const searchKind = (p: SpotifyPlatform, q: string, kind: SearchKind, offset: number): Promise<Found> => p.remote.get(`find:${kind}:${offset}:${q}`, TTL, async () => {
  const v = (await p.queryWhenReady(SPOTIFY[kind][0], vars(q, offset, SEARCH_PAGE, kind === "videos" ? offset + SEARCH_PAGE : 0)))?.searchV2;
  if (!v) throw new Error("no search answer");
  return read(v, kind);
});

/** Suggested words and direct hits while typing. */
export async function suggest(p: SpotifyPlatform, q: string): Promise<{ words: string[]; hits: SpotifyEntity[] }> {
  return p.remote.get(`suggest:${q}`, TTL, async () => {
    const v = (await p.queryWhenReady("searchSuggestions", { query: q, limit: 30, numberOfTopResults: 30, offset: 0, searchTerm: q, includeAuthors: false, includeEpisodeContentRatingsV2: false }))?.searchV2;
    const items: any[] = v?.topResultsV2?.itemsV2 ?? [];
    return { words: items.map((x) => sanitizeText(x?.item?.data?.text ?? "", 100)).filter(Boolean), hits: gqlCards(items.filter((x) => !x?.item?.data?.text)) };
  });
}
/** What was opened from Spotify's search lately, on any of the user's devices. */
export const recentSearches = (p: SpotifyPlatform): Promise<SpotifyEntity[]> => p.remote.get("suggest-recent", 60_000, async () =>
  gqlCards((await p.queryWhenReady("recentSearches", { limit: 20, offset: 0, includeAuthors: false, includeEpisodeContentRatingsV2: false }))?.recentSearches?.recentSearchesItems?.items));

/* ---- browse ---- */
export interface Category { uri: string; name: string; image: string; color: string }
export interface BrowseSection { uri: string; title: string; cards: SpotifyEntity[]; categories: Category[]; total: number }
export interface BrowsePage { title: string; subtitle: string; image: string; color: string; sections: BrowseSection[]; total: number }
const color = (v: any): string => (/^#[0-9a-f]{6}$/i.test(v?.hex ?? "") ? v.hex : "");

export function parseSection(s: any): BrowseSection {
  const items: any[] = s?.sectionItems?.items ?? [], categories: Category[] = [], cards: any[] = [];
  for (const x of items) {
    const c = x?.content?.data?.data?.cardRepresentation;
    if (c) categories.push({ uri: String(x.uri), name: label(c.title), image: safeImageUrl(c.artwork?.sources?.[0]?.url ?? ""), color: color(c.backgroundColor) });
    else if (x?.content?.data) cards.push(x.content);
  }
  return { uri: String(s?.uri ?? ""), title: label(s?.data?.title), cards: gqlCards(cards), categories: categories.filter((c) => c.name), total: Number(s?.sectionItems?.totalCount) || items.length };
}
const BROWSE = { browseEndUserIntegration: "INTEGRATION_DESKTOP" };
export const browseAll = (p: SpotifyPlatform): Promise<Category[]> => p.remote.get("browse:all", 6 * 3_600_000, async () => {
  const s = (await p.queryWhenReady("browseAll", { pagePagination: { offset: 0, limit: 10 }, sectionPagination: { offset: 0, limit: 99 }, ...BROWSE }))?.browseStart?.sections?.items ?? [];
  const list = s.flatMap((x: any) => parseSection(x).categories);
  if (!list.length) throw new Error("no categories");
  return list;
});
export const browsePage = (p: SpotifyPlatform, uri: string, offset = 0): Promise<BrowsePage> => p.remote.get(`browse:${uri}:${offset}`, 30 * 60_000, async () => {
  const b = (await p.queryWhenReady("browsePage", { uri, pagePagination: { offset, limit: 20 }, sectionPagination: { offset: 0, limit: 20 }, ...BROWSE, includeEpisodeContentRatingsV2: true }))?.browse;
  if (!b?.sections) throw new Error("no such page");
  return { title: label(b.header?.title), subtitle: label(b.header?.subtitle), image: pickSource(b.header?.backgroundImage?.sources, 1600), color: color(b.header?.color), sections: b.sections.items.map(parseSection).filter((s: BrowseSection) => s.cards.length || s.categories.length), total: Number(b.sections.totalCount) || 0 };
});
export const browseSection = (p: SpotifyPlatform, uri: string, offset = 0): Promise<BrowseSection> => p.remote.get(`browse:${uri}:${offset}`, 30 * 60_000, async () => {
  const s = (await p.queryWhenReady("browseSection", { uri, pagination: { offset, limit: 50 }, ...BROWSE, includeEpisodeContentRatingsV2: true }))?.browseSection;
  if (!s) throw new Error("no such section");
  return parseSection({ uri, ...s });
});

/** Spotify's own home feed: what the client recommends this account right now. Sections with one title become one. */
export const homeFeed = (p: SpotifyPlatform): Promise<{ id: string; title: string; cards: SpotifyEntity[] }[]> => p.remote.get("home-feed", 30 * 60_000, async () => {
  // the query definition arrives with the native home code, which may still be loading at start-up
  const res = await p.queryWhenReady("home", { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, sp_t: "", facet: "", sectionItemsLimit: 20, homeEndUserIntegration: "INTEGRATION_DESKTOP", includeEpisodeContentRatingsV2: false }, 15_000);
  const by = new Map<string, { id: string; title: string; cards: SpotifyEntity[] }>();
  for (const s of res?.home?.sectionContainer?.sections?.items ?? []) {
    const title = sanitizeText(s?.data?.title?.transformedLabel ?? s?.data?.title?.text, 200), cards = gqlCards(s?.sectionItems?.items);
    if (!title || !cards.length) continue;
    const old = by.get(title);
    if (old) old.cards.push(...cards.filter((c) => !old.cards.some((x) => x.uri === c.uri)));
    else by.set(title, { id: String(s.uri).split(":").pop() ?? "", title, cards });
  }
  if (!by.size) throw new Error("empty home feed");
  return [...by.values()];
});
