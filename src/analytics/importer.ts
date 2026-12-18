/**
 * Spotify account-data import (local only).
 * Supports:
 *  - Extended streaming history: Streaming_History_Audio_*.json / endsong_*.json
 *    { ts, ms_played, master_metadata_track_name, master_metadata_album_artist_name,
 *      master_metadata_album_album_name, spotify_track_uri, skipped, reason_end, episode_name }
 *  - Basic account data: StreamingHistory*.json { endTime, artistName, trackName, msPlayed }
 */
import { HISTORY_SCHEMA, type ListenEvent } from "../history/tracker.ts";

export interface ImportStats {
  total: number;
  valid: number;
  invalid: number;
  skippedNonMusic: number;
  duplicatesInFile: number;
}

export type ImportFormat = "extended" | "basic" | "unknown";

export function detectFormat(arr: unknown): ImportFormat {
  if (!Array.isArray(arr) || arr.length === 0) return "unknown";
  const s = arr.find((x) => x && typeof x === "object") as Record<string, unknown> | undefined;
  if (!s) return "unknown";
  if ("ts" in s && "ms_played" in s) return "extended";
  if ("endTime" in s && "msPlayed" in s) return "basic";
  return "unknown";
}

const MIN_TS = Date.UTC(2006, 0, 1);

function parseBasicTime(v: unknown): number {
  // "2023-01-31 18:04" (UTC per Spotify docs)
  if (typeof v !== "string") return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(v.trim());
  if (!m) return Date.parse(v);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").slice(0, max) : "");

/** Converts one raw record into an event, or a reason it was rejected. */
export function convertRecord(r: unknown, fmt: ImportFormat, now: number): ListenEvent | "invalid" | "nonmusic" {
  if (!r || typeof r !== "object") return "invalid";
  const o = r as Record<string, unknown>;
  let endTs: number, ms: number, title: string, artist: string, album: string, uri: string, skipped: boolean;
  if (fmt === "extended") {
    endTs = Date.parse(String(o.ts));
    ms = Number(o.ms_played);
    title = str(o.master_metadata_track_name);
    artist = str(o.master_metadata_album_artist_name);
    album = str(o.master_metadata_album_album_name);
    uri = str(o.spotify_track_uri, 200);
    skipped = o.skipped === true || o.reason_end === "fwdbtn";
    if (!title && (o.episode_name || o.spotify_episode_uri)) return "nonmusic";
  } else if (fmt === "basic") {
    endTs = parseBasicTime(o.endTime);
    ms = Number(o.msPlayed);
    title = str(o.trackName);
    artist = str(o.artistName);
    album = "";
    uri = "";
    skipped = false;
  } else return "invalid";
  if (!Number.isFinite(endTs) || endTs < MIN_TS || endTs > now + 86_400_000) return "invalid";
  if (!Number.isFinite(ms) || ms < 0 || ms > 24 * 3_600_000) return "invalid";
  if (!title || !artist) return "invalid";
  if (uri && !/^spotify:track:[A-Za-z0-9]{22}$/.test(uri)) uri = "";
  const key = uri || `import:${artist.toLowerCase()}|${title.toLowerCase()}`;
  const startTs = endTs - ms;
  return {
    id: `imp:${key}@${Math.round(endTs / 1000)}`,
    uri: key,
    trackId: uri ? uri.split(":")[2] : "",
    title,
    artists: [{ name: artist, uri: "" }],
    album,
    albumUri: "",
    contextUri: "",
    durationMs: 0,
    sessionId: `imp-${Math.floor(startTs / 1_800_000)}`,
    startTs,
    endTs,
    listenedMs: Math.round(ms),
    completed: !skipped && ms >= 30_000 && (o.reason_end === undefined || o.reason_end === "trackdone"),
    skipped: skipped || ms < 30_000,
    replay: false,
    seeks: 0,
    pauses: 0,
    endReason: "trackchange",
    source: "imported",
    kind: "music",
    schema: HISTORY_SCHEMA,
  };
}

/**
 * Converts records in cooperative chunks (yields to the UI between chunks)
 * and supports cancellation via AbortSignal.
 */
export async function convertAll(
  arr: unknown[],
  fmt: ImportFormat,
  opts: { now: number; signal?: AbortSignal; chunk?: number; onProgress?: (done: number, total: number) => void; yieldFn?: () => Promise<void> },
): Promise<{ events: ListenEvent[]; stats: ImportStats }> {
  const stats: ImportStats = { total: arr.length, valid: 0, invalid: 0, skippedNonMusic: 0, duplicatesInFile: 0 };
  const seen = new Set<string>();
  const events: ListenEvent[] = [];
  const chunk = opts.chunk ?? 2000;
  const yieldFn = opts.yieldFn ?? (() => new Promise<void>((r) => setTimeout(r, 0)));
  for (let i = 0; i < arr.length; i += chunk) {
    if (opts.signal?.aborted) throw new DOMException("Import cancelled", "AbortError");
    const end = Math.min(arr.length, i + chunk);
    for (let j = i; j < end; j++) {
      const r = convertRecord(arr[j], fmt, opts.now);
      if (r === "invalid") stats.invalid++;
      else if (r === "nonmusic") stats.skippedNonMusic++;
      else if (seen.has(r.id)) stats.duplicatesInFile++;
      else {
        seen.add(r.id);
        events.push(r);
        stats.valid++;
      }
    }
    opts.onProgress?.(end, arr.length);
    if (end < arr.length) await yieldFn();
  }
  return { events, stats };
}

/**
 * Prevents double counting: drops imported events that overlap an observed
 * event for the same track within ±90 s of its end time.
 */
export function dropOverlaps(imported: ListenEvent[], observed: readonly ListenEvent[]): { kept: ListenEvent[]; overlaps: number } {
  const byUri = new Map<string, number[]>();
  const byName = new Map<string, number[]>();
  for (const o of observed) {
    (byUri.get(o.uri) ?? byUri.set(o.uri, []).get(o.uri)!).push(o.endTs);
    const nk = `${o.artists[0]?.name.toLowerCase()}|${o.title.toLowerCase()}`;
    (byName.get(nk) ?? byName.set(nk, []).get(nk)!).push(o.endTs);
  }
  let overlaps = 0;
  const kept = imported.filter((e) => {
    const cand = (e.trackId ? byUri.get(`spotify:track:${e.trackId}`) : undefined) ?? byName.get(`${e.artists[0]?.name.toLowerCase()}|${e.title.toLowerCase()}`);
    if (cand && cand.some((t) => Math.abs(t - e.endTs) <= 90_000)) {
      overlaps++;
      return false;
    }
    return true;
  });
  return { kept, overlaps };
}
