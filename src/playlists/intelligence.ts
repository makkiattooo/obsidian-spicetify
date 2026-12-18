/** Playlist Intelligence (pure, read-only analysis; never modifies playlists). */
import type { Track } from "../platform/track.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

export interface PlaylistReport {
  trackCount: number;
  totalMs: number;
  duplicates: { key: string; title: string; artist: string; count: number; reason: "uri" | "name" }[];
  artists: { name: string; count: number }[];
  albums: { name: string; count: number }[];
  diversity: number; // unique artists / tracks
  recentlyPlayed: Track[];
  rarelyPlayed: Track[];
  neverObserved: number;
  frequentlySkipped: Track[];
  mostPlayed: { track: Track; plays: number }[];
}

const norm = (s: string) => s.toLowerCase().replace(/\s*[([].*?(remaster|version|edit|mix|live|mono|stereo).*?[)\]]/g, "").replace(/\s+-\s+.*(remaster|version).*$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function analyzePlaylist(tracks: readonly Track[], signals: Map<string, TrackSignals>, now: number): PlaylistReport {
  const byUri = new Map<string, Track[]>();
  const byName = new Map<string, Track[]>();
  const artists = new Map<string, number>();
  const albums = new Map<string, number>();
  let totalMs = 0;
  for (const t of tracks) {
    totalMs += t.durationMs;
    (byUri.get(t.uri) ?? byUri.set(t.uri, []).get(t.uri)!).push(t);
    const nk = `${norm(t.title)}|${norm(t.artists[0]?.name ?? "")}`;
    (byName.get(nk) ?? byName.set(nk, []).get(nk)!).push(t);
    for (const a of t.artists) artists.set(a.name, (artists.get(a.name) ?? 0) + 1);
    if (t.album) albums.set(t.album, (albums.get(t.album) ?? 0) + 1);
  }
  const duplicates: PlaylistReport["duplicates"] = [];
  const reported = new Set<string>();
  for (const [k, list] of byUri) if (list.length > 1) {
    duplicates.push({ key: k, title: list[0].title, artist: list[0].artists[0]?.name ?? "", count: list.length, reason: "uri" });
    reported.add(`${norm(list[0].title)}|${norm(list[0].artists[0]?.name ?? "")}`);
  }
  for (const [k, list] of byName) {
    if (list.length > 1 && !reported.has(k) && new Set(list.map((t) => t.uri)).size > 1) duplicates.push({ key: k, title: list[0].title, artist: list[0].artists[0]?.name ?? "", count: list.length, reason: "name" });
  }
  const sorted = (m: Map<string, number>) => [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const uniq = [...byUri.values()].map((l) => l[0]);
  const withSig = uniq.map((t) => ({ t, s: signals.get(t.uri) }));
  const week = 7 * 86_400_000;
  return {
    trackCount: tracks.length,
    totalMs,
    duplicates,
    artists: sorted(artists),
    albums: sorted(albums),
    diversity: tracks.length ? artists.size / tracks.length : 0,
    recentlyPlayed: withSig.filter((x) => x.s?.lastPlayed && now - x.s.lastPlayed < week).sort((a, b) => (b.s!.lastPlayed ?? 0) - (a.s!.lastPlayed ?? 0)).slice(0, 10).map((x) => x.t),
    rarelyPlayed: withSig.filter((x) => x.s && x.s.plays > 0 && x.s.plays <= 1).slice(0, 10).map((x) => x.t),
    neverObserved: withSig.filter((x) => !x.s).length,
    frequentlySkipped: withSig.filter((x) => x.s && x.s.plays >= 2 && x.s.skips / x.s.plays >= 0.5).sort((a, b) => b.s!.skips - a.s!.skips).slice(0, 10).map((x) => x.t),
    mostPlayed: withSig.filter((x) => x.s).sort((a, b) => b.s!.plays - a.s!.plays).slice(0, 10).map((x) => ({ track: x.t, plays: x.s!.plays })),
  };
}

/** Queue analysis for Smart Queue. */
export function analyzeQueue(tracks: readonly Track[], signals: Map<string, TrackSignals>, now: number, recentHours = 6) {
  const seen = new Map<string, number>();
  const artistCounts = new Map<string, number>();
  let totalMs = 0;
  const recent: Track[] = [];
  for (const t of tracks) {
    totalMs += t.durationMs;
    seen.set(t.uri, (seen.get(t.uri) ?? 0) + 1);
    const a = t.artists[0]?.name ?? "";
    artistCounts.set(a, (artistCounts.get(a) ?? 0) + 1);
    const lp = signals.get(t.uri)?.lastPlayed;
    if (lp && now - lp < recentHours * 3_600_000) recent.push(t);
  }
  return {
    totalMs,
    duplicates: [...seen.entries()].filter(([, n]) => n > 1).map(([uri, n]) => ({ uri, n })),
    artists: [...artistCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    recentlyPlayed: recent,
  };
}
