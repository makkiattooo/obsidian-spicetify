/**
 * Track metadata normalized from the many shapes Spicetify/Spotify return.
 * Everything here is treated as untrusted input.
 */
import { sanitizeText, safeImageUrl } from "../core/dom.ts";

export interface Track {
  uri: string;
  uid?: string;
  id: string;
  title: string;
  artists: { name: string; uri: string }[];
  album: string;
  albumUri: string;
  image: string;
  durationMs: number;
  isLocal: boolean;
  isEpisode: boolean;
  provider?: "queue" | "context" | "autoplay" | string;
}

export function trackId(uri: string): string {
  const parts = String(uri || "").split(":");
  return parts.length >= 3 ? parts[parts.length - 1] : "";
}

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

/** Normalizes Player.data.item, Queue contextTrack, PlaylistAPI items and LibraryAPI items. */
export function normalizeTrack(raw: any): Track | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw.contextTrack ?? raw;
  const uri = sanitizeText(src.uri, 200);
  if (!uri.startsWith("spotify:")) return null;
  const md = src.metadata ?? {};
  let artists: { name: string; uri: string }[] = [];
  if (Array.isArray(src.artists) && src.artists.length) {
    artists = src.artists.map((a: any) => ({ name: sanitizeText(a?.name, 200), uri: sanitizeText(a?.uri, 200) })).filter((a: any) => a.name);
  } else if (md.artist_name) {
    const names = String(md.artist_name).split(", ");
    const uris = [md.artist_uri, ...Object.keys(md).filter((k) => /^artist_uri:\d+$/.test(k)).sort().map((k) => md[k])];
    artists = names.map((n, i) => ({ name: sanitizeText(n, 200), uri: sanitizeText(uris[i] ?? "", 200) }));
  }
  const album = src.album ?? {};
  const images: any[] = Array.isArray(album.images) ? album.images : Array.isArray(src.images) ? src.images : [];
  const imgCandidate =
    md.image_xlarge_url || md.image_large_url || md.image_url || md.image_small_url ||
    [...images].sort((a, b) => num(b?.width) - num(a?.width))[0]?.url || src.image || "";
  const durationMs = num(src.duration?.milliseconds ?? src.duration_ms ?? src.durationMs ?? md.duration ?? src.duration);
  return {
    uri,
    uid: typeof src.uid === "string" ? src.uid : typeof raw.uid === "string" ? raw.uid : undefined,
    id: trackId(uri),
    title: sanitizeText(src.name ?? md.title ?? "", 300),
    artists,
    album: sanitizeText(album.name ?? md.album_title ?? "", 300),
    albumUri: sanitizeText(album.uri ?? md.album_uri ?? "", 200),
    image: safeImageUrl(imgCandidate),
    durationMs,
    isLocal: uri.startsWith("spotify:local:"),
    isEpisode: uri.startsWith("spotify:episode:") || src.type === "episode" || md.media_type === "audio" && !!md.show_name,
    provider: typeof raw.provider === "string" ? raw.provider : undefined,
  };
}

export function artistLine(t: Pick<Track, "artists">): string {
  return t.artists.map((a) => a.name).join(", ");
}
