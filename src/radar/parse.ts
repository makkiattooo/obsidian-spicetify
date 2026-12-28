/** Answers to models. Pure: no DOM, no requests. Shapes were read from a live client; anything else is treated as absent. */
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { pickSource } from "../pages/source.ts";
import type { Edition, MerchCategory, MerchTag, RadarConcert, RadarConcertDetail, RadarEntity, RadarMerch, RadarOverview, RadarPick, RadarRelease, RadarTrack, RadarUpcoming, ReleaseKind, Section } from "./types.ts";

const text = (v: unknown, max = 300): string => sanitizeText(String(v ?? ""), max).trim();
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const count = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const positive = (v: unknown): number | null => count(v) || null;
/** Only web addresses are ever opened. */
export const webUrl = (v: unknown): string => (typeof v === "string" && /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : "");
const spotifyUri = (v: unknown, type: string): string => (typeof v === "string" && new RegExp(`^spotify:${type}:[A-Za-z0-9]+$`).test(v) ? v : "");
const isoDate = (v: unknown): string => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : "");

/* ---------- upcoming release ---------- */
export function parseUpcoming(pre: any): RadarUpcoming | null {
  const uri = spotifyUri(pre?.uri, "prerelease"), c = pre?.preReleaseContent;
  const name = text(c?.name);
  if (!uri || !name) return null;
  return {
    uri, albumUri: spotifyUri(c.uri, "album"), name, type: text(c.type, 20).toUpperCase(), releaseAt: isoDate(pre.releaseDate?.isoString), precision: text(pre.releaseDate?.precision, 10),
    image: pickSource(c.coverArt?.sources, 640), label: text(c.label), copyright: text(c.copyright),
    tracks: list(c.tracks?.items).map((t, i) => parseTrack(t, i)).filter((t): t is RadarTrack => !!t), trackTotal: count(c.tracks?.totalCount),
  };
}
/** The Countdown Page's own answer: it knows the album behind the pre-release. */
export const parsePreReleaseLookup = (data: any): RadarUpcoming | null => parseUpcoming(data?.lookup?.[0]?.data);

export function parseTrack(raw: any, index: number): RadarTrack | null {
  const t = raw?.track ?? raw, uri = spotifyUri(t?.uri, "track"), name = text(t?.name);
  if (!uri || !name) return null;
  return {
    uri, name, no: count(t.trackNumber) || index + 1, durationMs: count(t.duration?.totalMilliseconds), playable: t.playability?.playable === true,
    explicit: t.contentRating?.label === "EXPLICIT", playcount: positive(t.playcount), artists: list(t.artists?.items).map((a) => text(a?.profile?.name ?? a?.data?.profile?.name, 200)).filter(Boolean),
  };
}

export interface AlbumFacts { label: string; copyright: string; tracks: RadarTrack[]; isPreRelease: boolean; endsAt: string }
export function parseAlbumFacts(data: any): AlbumFacts | null {
  const a = data?.albumUnion;
  if (!a?.name) return null;
  return {
    label: text(a.label), copyright: text(a.copyright?.items?.[0]?.text), isPreRelease: a.isPreRelease === true, endsAt: isoDate(a.preReleaseEndDateTime?.isoString ?? a.preReleaseEndDateTime),
    tracks: list(a.tracksV2?.items).map((t, i) => parseTrack(t, i)).filter((t): t is RadarTrack => !!t),
  };
}

/* ---------- releases ---------- */
const EDITIONS: [Edition, RegExp][] = [
  ["deluxe", /\b(deluxe|expanded|super edition|bonus track)/i],
  ["remix", /\b(remix(es|ed)?|rework(s|ed)?)\b/i],
  ["reissue", /\b(remaster(ed)?|anniversary|reissue)\b/i],
  ["live", /(\(|\[|- )\s*live\b|\blive (at|in|from)\b/i],
];
/** Only what the title itself says; no guessing from dates or track counts. */
export const editionsOf = (name: string): Edition[] => EDITIONS.filter(([, re]) => re.test(name)).map(([e]) => e);
const KINDS: Record<string, ReleaseKind> = { ALBUM: "album", EP: "ep", SINGLE: "single", COMPILATION: "compilation" };

export function parseRelease(d: any): RadarRelease | null {
  const uri = spotifyUri(d?.uri, "album"), name = text(d?.name);
  if (!uri || !name) return null;
  const x = d.date ?? {}, pad = (n: unknown) => String(n).padStart(2, "0");
  let date = "";
  if (x.year) date = x.precision === "YEAR" ? String(x.year) : x.precision === "MONTH" && x.month ? `${x.year}-${pad(x.month)}` : x.month && x.day ? `${x.year}-${pad(x.month)}-${pad(x.day)}` : String(x.year);
  if (x.isoString && date.length < 10 && x.precision === "DAY") date = String(x.isoString).slice(0, 10);
  return { uri, name, kind: KINDS[String(d.type ?? "").toUpperCase()] ?? "album", date, image: pickSource(d.coverArt?.sources, 300), label: text(d.label), tracks: count(d.tracks?.totalCount), editions: editionsOf(name) };
}
/** Discography groups nest one level deeper than the popular list. */
export const releaseItems = (items: unknown): RadarRelease[] => list(items).map((i) => parseRelease(i?.releases?.items?.[0] ?? i)).filter((r): r is RadarRelease => !!r);
/** One entry per album URI. Different URIs with one title are different releases and all stay. */
export function mergeReleases(...groups: RadarRelease[][]): RadarRelease[] {
  const by = new Map<string, RadarRelease>();
  for (const r of groups.flat()) { const had = by.get(r.uri); by.set(r.uri, had ? { ...had, date: had.date.length >= r.date.length ? had.date : r.date, label: had.label || r.label, image: had.image || r.image, tracks: had.tracks || r.tracks } : r); }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

/* ---------- concerts ---------- */
export function parseConcert(raw: any): RadarConcert | null {
  const d = raw?.data ?? raw, uri = spotifyUri(d?.uri, "concert"), start = isoDate(d?.startDateIsoString);
  if (!uri || !start) return null;
  return {
    uri, start, title: text(d.title), festival: d.festival === true, city: text(d.location?.city, 80), venue: text(d.location?.name, 120), country: /^[A-Z]{2}$/.test(d.location?.country ?? "") ? d.location.country : "",
    artists: list(d.artists?.items).map((a) => text(a?.data?.profile?.name ?? a?.profile?.name, 200)).filter(Boolean),
  };
}
export const concertItems = (items: unknown): RadarConcert[] => list(items).map(parseConcert).filter((c): c is RadarConcert => !!c);

export function parseConcertDetail(data: any): RadarConcertDetail | null {
  const d = data?.concert, base = parseConcert(d);
  if (!base) return null;
  return {
    ...base, doorsOpen: isoDate(d.doorsOpenTimeIsoString), ageRestriction: text(d.ageRestriction, 40), lat: num(d.location?.coordinates?.latitude), lon: num(d.location?.coordinates?.longitude),
    offers: list(d.offers?.items).map((o) => ({
      provider: text(o?.providerName, 80), url: webUrl(o?.url), availability: text(o?.availability, 30), saleType: text(o?.saleType, 30),
      min: num(o?.minPrice), max: num(o?.maxPrice), currency: /^[A-Z]{3}$/.test(o?.currency ?? "") ? o.currency : "",
    })).filter((o) => o.url),
  };
}

/* ---------- merchandise ---------- */
/** "50,00 USD", "1.299,00 SEK", "USD 25.50". Unreadable prices keep their text and are not compared. */
export function parsePrice(price: string): { amount: number | null; currency: string } {
  const currency = /\b[A-Z]{3}\b/.exec(price)?.[0] ?? ({ "$": "USD", "€": "EUR", "£": "GBP" } as Record<string, string>)[/[$€£]/.exec(price)?.[0] ?? ""] ?? "";
  let n = price.replace(/[^\d.,]/g, "");
  const last = Math.max(n.lastIndexOf(","), n.lastIndexOf("."));
  // a separator followed by one or two digits is the decimal one; any other is a thousands separator
  n = last >= 0 && n.length - last - 1 <= 2 ? `${n.slice(0, last).replace(/[.,]/g, "")}.${n.slice(last + 1)}` : n.replace(/[.,]/g, "");
  const amount = n ? Number(n) : NaN;
  return { amount: Number.isFinite(amount) ? amount : null, currency };
}
const CATEGORIES: [MerchCategory, RegExp][] = [
  ["vinyl", /\b(vinyl|lp|2lp|7"|12")(?![a-z])/i],
  ["cd", /\b(cd|compact disc)\b/i],
  ["clothing", /\b(t-?shirt|tee|hoodie|sweatshirt|longsleeve|long sleeve|crewneck|jacket|shorts|pants|sweatpants|jersey|socks|cap|hat|beanie|shirt|top|dress|skirt)\b/i],
  ["accessories", /\b(bag|tote|poster|mug|keychain|pin|patch|sticker|necklace|bracelet|ring|flag|towel|blanket|bottle|lighter|scarf|print|book|slipmat|phone case)s?\b/i],
];
export const categoryOf = (name: string): MerchCategory => CATEGORIES.find(([, re]) => re.test(name))?.[0] ?? "other";
const TAGS: [MerchTag, RegExp][] = [["signed", /\b(signed|autographed)\b/i], ["limited", /\b(limited|exclusive)\b/i], ["bundle", /\bbundle\b/i]];

export function parseMerch(raw: any, album: { uri: string; name: string } = { uri: "", name: "" }): RadarMerch | null {
  const id = text(raw?.uri, 80), name = text(raw?.nameV2 ?? raw?.name);
  if (!id || !name) return null;
  const price = text(raw.price, 40);
  return {
    id, name, description: text(raw.description, 2000), image: pickSource(raw.image?.sources, 640), price, ...parsePrice(price), url: webUrl(raw.url),
    category: categoryOf(name), tags: TAGS.filter(([, re]) => re.test(name)).map(([k]) => k), albumUri: album.uri, albumName: album.name,
  };
}
export const merchItems = (items: unknown, album?: { uri: string; name: string }): RadarMerch[] => list(items).map((i) => parseMerch(i, album)).filter((m): m is RadarMerch => !!m);
/** By product id. A later sighting only adds what was missing (the album it belongs to, a picture). */
export function mergeMerch(...groups: RadarMerch[][]): RadarMerch[] {
  const by = new Map<string, RadarMerch>();
  for (const m of groups.flat()) { const had = by.get(m.id); by.set(m.id, had ? { ...had, albumUri: had.albumUri || m.albumUri, albumName: had.albumName || m.albumName, image: had.image || m.image, description: had.description || m.description, price: had.price || m.price, amount: had.amount ?? m.amount, currency: had.currency || m.currency } : m); }
  return [...by.values()];
}

/* ---------- activity ---------- */
function parsePick(p: any): RadarPick | null {
  const uri = String(p?.itemV2?.data?.uri ?? p?.uri ?? "");
  const title = text(p?.title ?? p?.itemV2?.data?.name);
  if (!/^spotify:[a-z-]+:/.test(uri) || !title) return null;
  return { uri, title, subtitle: text(p.subtitle), comment: text(p.comment, 500), image: pickSource(p.thumbnailImage?.data?.sources, 640) || pickSource(p.itemV2?.data?.coverArt?.sources, 640), type: uri.split(":")[1] };
}
const entity = (uri: unknown, name: unknown, subtitle: unknown, sources: unknown): RadarEntity | null => {
  const u = String(uri ?? ""), n = text(name);
  return u.startsWith("spotify:") && n ? { uri: u, name: n, subtitle: text(subtitle), image: pickSource(sources, 320) } : null;
};

/* ---------- the overview ---------- */
/** Artists sharing a popular track or a release with this one, most shared first. */
function collaborators(a: any): RadarEntity[] {
  const found = new Map<string, { name: string; n: number }>();
  const groups = [...list(a.discography?.topTracks?.items).map((x) => x?.track), ...list(a.relatedContent?.appearsOn?.items).map((x) => x?.releases?.items?.[0])];
  for (const g of groups) for (const x of list(g?.artists?.items)) {
    const uri = String(x?.uri ?? ""), name = String(x?.profile?.name ?? "");
    if (!uri.startsWith("spotify:artist:") || uri === a.uri || !name || name === a.profile?.name || name === "Various Artists") continue;
    found.set(uri, { name, n: (found.get(uri)?.n ?? 0) + 1 });
  }
  return [...found].sort((x, y) => y[1].n - x[1].n).map(([uri, c]) => entity(uri, c.name, String(c.n), [])).filter((x): x is RadarEntity => !!x);
}

export function parseOverview(data: any): RadarOverview | null {
  const a = data?.artistUnion;
  const name = text(a?.profile?.name), uri = spotifyUri(a?.uri, "artist") || (a?.id ? `spotify:artist:${a.id}` : "");
  if (!name || !uri) return null;
  const broken: Section[] = [];
  const need = (section: Section, ok: boolean) => { if (!ok) broken.push(section); };
  const goods = a.goods, d = a.discography, stats = a.stats;
  need("upcoming", a.preRelease === null || a.preRelease === undefined || !!parseUpcoming(a.preRelease));
  need("concerts", Array.isArray(goods?.concerts?.items));
  need("merch", Array.isArray(goods?.merch?.items));
  need("releases", !!d && typeof d === "object");
  need("stats", !!stats && typeof stats === "object");
  need("activity", !!a.profile);
  const releases = mergeReleases(releaseItems(d?.albums?.items), releaseItems(d?.singles?.items), releaseItems(d?.compilations?.items), releaseItems(d?.popularReleasesAlbums?.items), releaseItems(d?.latest ? [d.latest] : []));
  return {
    uri, name,
    image: pickSource(a.visuals?.avatarImage?.sources, 640), header: safeImageUrl(a.headerImage?.data?.sources?.[0]?.url ?? a.visualIdentity?.wideFullBleedImage?.sources?.[0]?.url ?? ""),
    verified: a.onPlatformReputationTrait?.verification?.isVerified === true || a.profile.verified === true,
    upcoming: parseUpcoming(a.preRelease),
    concerts: concertItems(goods?.concerts?.items), concertTotal: count(goods?.concerts?.totalCount),
    merch: mergeMerch(merchItems(goods?.merch?.items)),
    releases, latest: parseRelease(d?.latest) ?? releases[0] ?? null,
    releaseTotals: { albums: count(d?.albums?.totalCount), singles: count(d?.singles?.totalCount), compilations: count(d?.compilations?.totalCount) },
    stats: {
      listeners: positive(stats?.monthlyListeners), followers: positive(stats?.followers), rank: positive(stats?.worldRank),
      cities: list(stats?.topCities?.items).map((c) => ({ city: text(c?.city, 80), country: text(c?.country, 4), region: text(c?.region, 8), listeners: count(c?.numberOfListeners) })).filter((c) => c.city),
    },
    activity: {
      pick: parsePick(a.profile.pinnedItem),
      videos: list(a.relatedMusicVideos?.items).map((v) => entity(v?._uri ?? v?.data?.uri, v?.data?.name, list(v?.data?.artists?.items).map((x) => x?.profile?.name).join(", "), v?.data?.albumOfTrack?.coverArt?.sources)).filter((x): x is RadarEntity => !!x),
      collabs: collaborators(a),
      related: list(a.relatedContent?.relatedArtists?.items).map((r) => entity(r?.uri, r?.profile?.name, "", r?.visuals?.avatarImage?.sources)).filter((x): x is RadarEntity => !!x),
      links: list(a.profile.externalLinks?.items).map((l) => ({ name: text(l?.name, 40), url: webUrl(l?.url) })).filter((l) => l.url && l.name),
      gallery: list(a.visuals?.gallery?.items).map((g) => pickSource(g?.sources, 700)).filter(Boolean),
    },
    broken,
  };
}
