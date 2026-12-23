/** Loads what a page shows from the client's own APIs. Every reader returns null for "not available" and throws for "could not load". */
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { normalizeTrack, trackId } from "../platform/track.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { Row } from "./model.ts";

export const LIKED = "spotify:collection:tracks";
export type PageKind = "playlist" | "liked" | "album";

export interface Collection {
  kind: PageKind;
  uri: string;
  name: string;
  description: string;
  image: string;
  /** Colour Spotify extracted from the cover, "" when unknown. */
  tint: string;
  owner: { name: string; uri: string; image: string }[];
  total: number;
  saved: boolean | null;
  own: boolean;
  canEditItems: boolean;
  canEditMetadata: boolean;
  isPrivate: boolean | null;
  likes: number | null;
  /** Album facts. */
  albumType: string; date: string; label: string; copyright: string[];
  more: SpotifyEntity[];
  rows: Row[];
}

const S = (): any => (globalThis as any).Spicetify;
const rgb = (c: any): string => (c && Number.isFinite(c.r) ? `rgb(${c.r} ${c.g} ${c.b})` : "");
const hex = (v: unknown): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "");
const text = (v: unknown, max = 300): string => sanitizeText(String(v ?? ""), max);
const year = (v: unknown): number | null => { const y = Number(String(v ?? "").slice(0, 4)); return y > 1000 && y < 3000 ? y : null; };
/** Largest picture up to `max`, else the smallest above it. */
export function pickSource(list: any, max = 640): string {
  const l = (Array.isArray(list) ? list : []).filter((x) => x?.url).map((x) => ({ url: String(x.url), w: Number(x.width ?? x.maxWidth ?? 0) || 0 }));
  l.sort((a, b) => a.w - b.w);
  return safeImageUrl(([...l].reverse().find((x) => x.w <= max) ?? l[0])?.url ?? "");
}

export function toRow(raw: any, index: number): Row | null {
  const tr = normalizeTrack(raw);
  if (!tr) return null;
  const added = Date.parse(raw.addedAt ?? "");
  return {
    ...tr, index,
    addedAt: Number.isFinite(added) && added > 0 ? added : null,
    addedBy: text(raw.addedBy?.displayName, 80),
    year: year(raw.release?.isoString ?? raw.releaseDate?.isoString ?? raw.album?.releaseDate),
    explicit: raw.isExplicit === true || raw.is19PlusOnly === true,
    playable: raw.isPlayable !== false && raw.isBanned !== true,
    video: raw.hasAssociatedVideo === true,
    playcount: null,
    disc: Number(raw.discNumber) || 1,
    no: Number(raw.trackNumber) || index + 1,
  };
}
const rowsOf = (items: any): Row[] => (Array.isArray(items) ? items : []).map(toRow).filter((r: Row | null): r is Row => !!r);

/** Track objects of GraphQL answers (album pages, popular tracks, search). */
export function gqlRow(x: any, index: number, album?: { name: string; uri: string; image: string }): Row | null {
  const tr = x?.track ?? x;
  const uri = String(tr?.uri ?? "");
  if (!/^spotify:(track|episode|local):/.test(uri)) return null;
  const al = tr.albumOfTrack;
  return {
    uri, id: trackId(uri), uid: typeof x?.uid === "string" ? x.uid : undefined, index,
    title: text(tr.name), artists: (tr.artists?.items ?? []).map((a: any) => ({ name: text(a?.profile?.name, 200), uri: text(a?.uri, 200) })).filter((a: any) => a.name),
    album: text(al?.name ?? album?.name), albumUri: text(al?.uri ?? album?.uri, 200), image: pickSource(al?.coverArt?.sources, 300) || album?.image || "",
    durationMs: Number(tr.duration?.totalMilliseconds) || 0, isLocal: uri.startsWith("spotify:local:"), isEpisode: uri.startsWith("spotify:episode:"),
    addedAt: null, addedBy: "", year: year(al?.date?.year), explicit: tr.contentRating?.label === "EXPLICIT", playable: tr.playability?.playable !== false,
    video: Number(tr.associationsV3?.videoAssociations?.totalCount) > 0, playcount: tr.playcount != null && Number.isFinite(Number(tr.playcount)) ? Number(tr.playcount) : null,
    disc: Number(tr.discNumber) || 1, no: Number(tr.trackNumber) || index + 1,
  };
}

export function gqlCard(d: any): SpotifyEntity | null {
  const uri = String(d?.uri ?? d?._uri ?? "");
  const type = uri.split(":")[1] ?? "";
  if (!uri.startsWith("spotify:")) return null;
  const name = text(d.name ?? d.profile?.name ?? d.displayName ?? d.title);
  if (!name) return null;
  const image = type === "artist" ? pickSource(d.visuals?.avatarImage?.sources, 320) : type === "user" ? pickSource(d.avatar?.sources, 320)
    : type === "playlist" ? pickSource(d.images?.items?.[0]?.sources, 640) : pickSource((d.coverArt ?? d.albumOfTrack?.coverArt)?.sources, 300);
  const y = d.date?.year ?? year(d.date?.isoString) ?? "";
  const artists = (d.artists?.items ?? []).map((a: any) => text(a?.profile?.name, 100)).filter(Boolean).join(", ");
  const subtitle = type === "album" ? [y, artists].filter(Boolean).join(" · ") : type === "track" ? artists : type === "playlist" ? text(d.ownerV2?.data?.name, 100)
    : type === "show" ? text(d.publisher?.name ?? d.authorsV2?.map((a: any) => a.name).join(", "), 100) : type === "episode" ? text(d.podcastV2?.data?.name, 100) : "";
  return { uri, name, subtitle, image, type: d.__typename === "Audiobook" ? "audiobook" : type };
}
export const gqlCards = (items: any): SpotifyEntity[] => {
  const seen = new Set<string>();
  return (Array.isArray(items) ? items : []).map((x: any) => gqlCard(x?.data ?? x?.content?.data ?? x?.item?.data ?? x?.releases?.items?.[0] ?? x)).filter((e): e is SpotifyEntity => !!e && !seen.has(e.uri) && !!seen.add(e.uri));
};

async function playlist(uri: string): Promise<Collection | null> {
  const api = S()?.Platform?.PlaylistAPI;
  if (typeof api?.getContents !== "function") return null;
  const [m, c] = await Promise.all([api.getMetadata(uri), api.getContents(uri, { limit: 1e6 })]);
  if (!m) return null;
  return {
    kind: "playlist", uri, name: text(m.name), description: text(decode(m.description), 600), image: pickLabel(m.images), tint: rgb(m.dynamicColors?.minContrast?.backgroundBase?.rgb),
    owner: [{ name: text(m.owner?.displayName, 100), uri: text(m.owner?.uri, 200), image: safeImageUrl(m.owner?.images?.[1]?.url ?? m.owner?.images?.[0]?.url ?? "") }].filter((o) => o.name),
    total: Number(m.totalLength) || 0, saved: typeof m.isSaved === "boolean" ? m.isSaved : null, own: m.isOwnedBySelf === true, canEditItems: m.canEditItems === true, canEditMetadata: m.canEditMetadata === true,
    isPrivate: typeof m.permissions?.isPrivate === "boolean" ? m.permissions.isPrivate : null, likes: Number(m.totalLikes) || null,
    albumType: "", date: "", label: "", copyright: [], more: [], rows: rowsOf(c?.items),
  };
}

async function liked(name: string): Promise<Collection | null> {
  const api = S()?.Platform?.LibraryAPI;
  if (typeof api?.getTracks !== "function") return null;
  const c = await api.getTracks({ limit: 1e6, offset: 0 });
  return {
    kind: "liked", uri: LIKED, name, description: "", image: "", tint: "", owner: [], total: Number(c?.unfilteredTotalLength ?? c?.totalLength) || 0, saved: null, own: true, canEditItems: false,
    canEditMetadata: false, isPrivate: null, likes: null, albumType: "", date: "", label: "", copyright: [], more: [], rows: rowsOf(c?.items),
  };
}

async function album(uri: string, p: SpotifyPlatform): Promise<Collection | null> {
  const PAGE = 300;
  const load = (offset: number) => p.query("getAlbum", { uri, locale: "", offset, limit: PAGE }).then((d) => d?.albumUnion);
  const a = await load(0);
  if (!a?.name) return null;
  const items = [...(a.tracksV2?.items ?? [])];
  const total = Number(a.tracksV2?.totalCount) || items.length;
  while (items.length < total) { const more = (await load(items.length))?.tracksV2?.items ?? []; if (!more.length) break; items.push(...more); }
  const image = pickSource(a.coverArt?.sources, 640);
  const self = { name: text(a.name), uri, image };
  return {
    kind: "album", uri, name: self.name, description: "", image, tint: hex(a.coverArt?.extractedColors?.colorDark?.hex),
    owner: (a.artists?.items ?? []).map((x: any) => ({ name: text(x?.profile?.name, 200), uri: text(x?.uri, 200), image: pickSource(x?.visuals?.avatarImage?.sources, 160) })),
    total, saved: typeof a.saved === "boolean" ? a.saved : null, own: false, canEditItems: false, canEditMetadata: false, isPrivate: null, likes: null,
    albumType: String(a.type ?? ""), date: a.date?.precision === "YEAR" ? String(year(a.date.isoString) ?? "") : String(a.date?.isoString ?? "").slice(0, 10), label: text(a.label),
    copyright: (a.copyright?.items ?? []).map((c: any) => text(c?.text)).filter(Boolean),
    more: gqlCards(a.moreAlbumsByArtist?.items?.[0]?.discography?.popularReleasesAlbums?.items).filter((e) => e.uri !== uri),
    rows: items.map((x, i) => gqlRow(x, i, self)).filter((r): r is Row => !!r).map((r) => ({ ...r, year: year(a.date?.isoString) })),
  };
}

const decode = (v: unknown): string => String(v ?? "").replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" } as Record<string, string>)[e]);
const pickLabel = (images: any): string => { const l = Array.isArray(images) ? images : []; return safeImageUrl((l.find((x) => x?.label === "large") ?? l.find((x) => x?.label === "xlarge") ?? l[0])?.url ?? ""); };

export const loadCollection = (kind: PageKind, uri: string, p: SpotifyPlatform, likedName: string): Promise<Collection | null> =>
  kind === "playlist" ? playlist(uri) : kind === "liked" ? liked(likedName) : album(uri, p);
