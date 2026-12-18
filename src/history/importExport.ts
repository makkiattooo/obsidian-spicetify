/**
 * Local Spotify listening history import & export.
 *
 * Supported import formats:
 * 1. Spotify Extended Streaming History (`Streaming_History_Audio_*.json`):
 *    fields: ts, ms_played, master_metadata_track_name, master_metadata_album_artist_name,
 *            master_metadata_album_album_name, spotify_track_uri, skipped, reason_end
 * 2. Spotify Account Data (`StreamingHistory_music_*.json` / `StreamingHistory*.json`):
 *    fields: endTime, artistName, trackName, msPlayed
 * 3. Obsidian Native History Export (`obsidian-history-*.json`):
 *    fields: ListenEvent[]
 *
 * Privacy guarantee:
 * Sensitive fields (ip_addr, ip_addr_decrypted, user_agent_decrypted, conn_country,
 * platform, username, incognito_mode, offline_timestamp) are NEVER read or retained.
 */
import { HISTORY_SCHEMA, isQualifiedPlay, toDayKey, type EndReason, type ListenEvent } from "./tracker.ts";
import type { FullAnalytics } from "./analytics.ts";

export type ImportFormat = "spotify-extended" | "spotify-account" | "obsidian" | "unknown";

export interface ImportPreview {
  format: ImportFormat;
  totalRecords: number;
  validEvents: ListenEvent[];
  invalidCount: number;
  invalidSamples: string[];
  earliestTs: number | null;
  latestTs: number | null;
  totalListenedMs: number;
}

function mapReasonEnd(raw: unknown): EndReason {
  const s = String(raw ?? "").toLowerCase();
  if (s === "trackdone") return "completed";
  if (s === "fwdbtn" || s === "backbtn" || s === "endplay" || s === "clickrow") return "trackchange";
  if (s === "logout" || s === "unexpected-exit" || s === "unexpected-exit-while-paused") return "interrupted";
  if (s === "remote") return "devicechange";
  return "unknown";
}

function parseAccountDate(s: string): number {
  // Spotify Account Data format: "YYYY-MM-DD HH:MM" (UTC)
  const iso = s.includes("T") ? s : s.replace(" ", "T") + ":00Z";
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : NaN;
}

/** Parses one or more JSON strings into validated, privacy-stripped ListenEvents. */
export function parseImportPayloads(payloads: { name: string; text: string }[], accountHash = "default"): ImportPreview {
  const validEvents: ListenEvent[] = [];
  const invalidSamples: string[] = [];
  let totalRecords = 0;
  let invalidCount = 0;
  let detectedFormat: ImportFormat = "unknown";
  let earliestTs: number | null = null;
  let latestTs: number | null = null;
  let totalListenedMs = 0;

  for (const file of payloads) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.text);
    } catch {
      invalidCount++;
      if (invalidSamples.length < 5) invalidSamples.push(`${file.name}: invalid JSON`);
      continue;
    }

    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as any).events)
        ? (parsed as any).events
        : null;

    if (!list) {
      invalidCount++;
      if (invalidSamples.length < 5) invalidSamples.push(`${file.name}: expected JSON array`);
      continue;
    }

    for (let i = 0; i < list.length; i++) {
      totalRecords++;
      const row = list[i];
      if (!row || typeof row !== "object") {
        invalidCount++;
        continue;
      }

      let ev: ListenEvent | null = null;

      // Format 1: Spotify Extended Streaming History
      if ("ts" in row && "ms_played" in row) {
        if (detectedFormat === "unknown") detectedFormat = "spotify-extended";
        const ts = Date.parse(String((row as any).ts));
        const ms = Number((row as any).ms_played);
        const title = String((row as any).master_metadata_track_name ?? "").trim();
        const artist = String((row as any).master_metadata_album_artist_name ?? "").trim();
        const album = String((row as any).master_metadata_album_album_name ?? "").trim();
        const uri = String((row as any).spotify_track_uri ?? "").trim();
        if (!Number.isFinite(ts) || !Number.isFinite(ms) || ms < 0 || !title) {
          invalidCount++;
          if (invalidSamples.length < 5) invalidSamples.push(`${file.name}[${i}]: missing ts/ms_played/track`);
          continue;
        }
        const endReason = mapReasonEnd((row as any).reason_end);
        const skipped = typeof (row as any).skipped === "boolean" ? (row as any).skipped : endReason === "trackchange" && ms < 30_000;
        const completed = endReason === "completed";
        const trackId = uri.startsWith("spotify:track:") ? uri.slice("spotify:track:".length) : "";
        const startTs = Math.max(0, ts - ms);
        ev = {
          id: `imp:${uri || title}@${ts}`,
          uri: uri || `spotify:local:${encodeURIComponent(artist)}:${encodeURIComponent(title)}`,
          trackId,
          title,
          artists: artist ? [{ name: artist, uri: "" }] : [],
          album,
          albumUri: "",
          contextUri: "",
          durationMs: 0,
          sessionId: `imp:${toDayKey(ts)}`,
          startTs,
          endTs: ts,
          listenedMs: Math.round(ms),
          qualified: isQualifiedPlay(ms, 0),
          completed,
          skipped,
          replay: false,
          seeks: 0,
          pauses: 0,
          endReason,
          source: "imported",
          kind: "music",
          accountHash,
          dayKey: toDayKey(ts),
          schema: HISTORY_SCHEMA,
        };
      }
      // Format 2: Spotify Account Data StreamingHistory
      else if ("endTime" in row && "msPlayed" in row) {
        if (detectedFormat === "unknown") detectedFormat = "spotify-account";
        const ts = parseAccountDate(String((row as any).endTime));
        const ms = Number((row as any).msPlayed);
        const title = String((row as any).trackName ?? "").trim();
        const artist = String((row as any).artistName ?? "").trim();
        if (!Number.isFinite(ts) || !Number.isFinite(ms) || ms < 0 || !title) {
          invalidCount++;
          if (invalidSamples.length < 5) invalidSamples.push(`${file.name}[${i}]: invalid Account Data record`);
          continue;
        }
        const startTs = Math.max(0, ts - ms);
        ev = {
          id: `imp:${artist}:${title}@${ts}`,
          uri: `spotify:local:${encodeURIComponent(artist)}:${encodeURIComponent(title)}`,
          trackId: "",
          title,
          artists: artist ? [{ name: artist, uri: "" }] : [],
          album: "",
          albumUri: "",
          contextUri: "",
          durationMs: 0,
          sessionId: `imp:${toDayKey(ts)}`,
          startTs,
          endTs: ts,
          listenedMs: Math.round(ms),
          qualified: isQualifiedPlay(ms, 0),
          completed: false,
          skipped: ms < 30_000,
          replay: false,
          seeks: 0,
          pauses: 0,
          endReason: "unknown",
          source: "imported",
          kind: "music",
          accountHash,
          dayKey: toDayKey(ts),
          schema: HISTORY_SCHEMA,
        };
      }
      // Format 3: Obsidian Native JSON
      else if ("id" in row && "endTs" in row && "listenedMs" in row && "title" in row) {
        if (detectedFormat === "unknown") detectedFormat = "obsidian";
        const r = row as any;
        const endTs = Number(r.endTs);
        const listenedMs = Number(r.listenedMs);
        if (!Number.isFinite(endTs) || !Number.isFinite(listenedMs) || listenedMs < 0) {
          invalidCount++;
          continue;
        }
        ev = {
          id: String(r.id),
          uri: String(r.uri ?? ""),
          trackId: String(r.trackId ?? ""),
          title: String(r.title),
          artists: Array.isArray(r.artists) ? r.artists.map((a: any) => ({ name: String(a?.name ?? ""), uri: String(a?.uri ?? "") })) : [],
          album: String(r.album ?? ""),
          albumUri: String(r.albumUri ?? ""),
          contextUri: String(r.contextUri ?? ""),
          durationMs: Number(r.durationMs) || 0,
          sessionId: String(r.sessionId ?? `imp:${toDayKey(endTs)}`),
          startTs: Number(r.startTs) || Math.max(0, endTs - listenedMs),
          endTs,
          listenedMs: Math.round(listenedMs),
          qualified: typeof r.qualified === "boolean" ? r.qualified : isQualifiedPlay(listenedMs, Number(r.durationMs) || 0),
          completed: !!r.completed,
          skipped: !!r.skipped,
          replay: !!r.replay,
          seeks: Number(r.seeks) || 0,
          pauses: Number(r.pauses) || 0,
          endReason: (r.endReason as EndReason) || "unknown",
          source: r.source === "observed" ? "observed" : "imported",
          kind: r.kind === "episode" || r.kind === "local" ? r.kind : "music",
          accountHash,
          dayKey: toDayKey(endTs),
          schema: HISTORY_SCHEMA,
        };
      } else {
        invalidCount++;
        if (invalidSamples.length < 5) invalidSamples.push(`${file.name}[${i}]: unrecognized record shape`);
        continue;
      }

      if (ev) {
        validEvents.push(ev);
        totalListenedMs += ev.listenedMs;
        earliestTs = earliestTs === null ? ev.endTs : Math.min(earliestTs, ev.endTs);
        latestTs = latestTs === null ? ev.endTs : Math.max(latestTs, ev.endTs);
      }
    }
  }

  return {
    format: detectedFormat,
    totalRecords,
    validEvents,
    invalidCount,
    invalidSamples,
    earliestTs,
    latestTs,
    totalListenedMs,
  };
}

/** Exports aggregated statistics as RFC 4180 CSV (formula-injection safe). */
export function analyticsToCSV(a: FullAnalytics): string {
  const esc = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [
    "section,key,name,subtitle,listenedMs,qualifiedPlays,totalEvents,skips",
    `overview,summary,Total,${a.window.label},${a.overview.totalListenedMs},${a.overview.qualifiedPlays},${a.overview.totalEvents},${a.overview.skippedPlays}`,
  ];
  for (const t of a.topTracks.slice(0, 100)) {
    lines.push(["top_track", t.uri, t.name, t.subtitle, t.listenedMs, t.qualifiedPlays, t.totalEvents, t.skips].map(esc).join(","));
  }
  for (const ar of a.topArtists.slice(0, 100)) {
    lines.push(["top_artist", ar.uri, ar.name, "", ar.listenedMs, ar.qualifiedPlays, ar.totalEvents, ar.skips].map(esc).join(","));
  }
  for (const d of a.dailySeries) {
    lines.push(["daily", d.key, d.label, "", d.listenedMs, d.qualifiedPlays, d.events, 0].map(esc).join(","));
  }
  return lines.join("\r\n");
}
