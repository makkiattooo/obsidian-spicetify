/** Shared Listening History utilities (signals for Intelligent Shuffle, CSV/JSON export). */
import { h } from "../core/dom.ts";
import type { ListenEvent } from "./tracker.ts";
import type { TrackSignals } from "../shuffle/engine.ts";

export function trackSignals(events: readonly ListenEvent[]): Map<string, TrackSignals & { firstPlayed: number }> {
  const m = new Map<string, TrackSignals & { firstPlayed: number }>();
  for (const e of events) {
    let s = m.get(e.uri);
    if (!s) m.set(e.uri, (s = { plays: 0, completed: 0, skips: 0, listenedMs: 0, lastPlayed: null, firstPlayed: e.endTs }));
    s.plays++;
    if (e.completed) s.completed++;
    if (e.skipped) s.skips++;
    s.listenedMs += e.listenedMs;
    s.lastPlayed = Math.max(s.lastPlayed ?? 0, e.endTs);
    s.firstPlayed = Math.min(s.firstPlayed, e.endTs);
  }
  return m;
}

/** RFC 4180 CSV with formula-injection neutralization. */
export function toCSV(events: readonly ListenEvent[]): string {
  const cols = ["endTs", "startTs", "uri", "title", "artists", "album", "listenedMs", "durationMs", "completed", "skipped", "source", "contextUri"] as const;
  const esc = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = events.map((e) =>
    [new Date(e.endTs).toISOString(), new Date(e.startTs).toISOString(), e.uri, e.title, e.artists.map((a) => a.name).join("; "), e.album, e.listenedMs, e.durationMs, e.completed, e.skipped, e.source, e.contextUri].map(esc).join(","),
  );
  return [cols.join(","), ...rows].join("\r\n");
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
