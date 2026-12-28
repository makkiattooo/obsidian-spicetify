/** Rules of Radar that need no DOM: countdown, concert list, merchandise order, calendar export. */
import { fold } from "../pages/model.ts";
import type { MerchCategory, RadarConcert, RadarMerch, RadarTrack, RadarUpcoming } from "./types.ts";

export interface Countdown { done: boolean; days: number; hours: number; minutes: number; seconds: number }
/** Between two instants, so time zones and daylight saving cannot shift it. null without a date. */
export function countdown(releaseAt: string, now: number): Countdown | null {
  const at = Date.parse(releaseAt);
  if (!Number.isFinite(at)) return null;
  const s = Math.max(0, Math.ceil((at - now) / 1000));
  return { done: s === 0, days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}
export const isReleased = (u: Pick<RadarUpcoming, "releaseAt">, now: number): boolean => countdown(u.releaseAt, now)?.done === true;

export function availability(tracks: readonly RadarTrack[], total = 0): { playable: number; total: number; runtimeMs: number; complete: boolean } {
  return { playable: tracks.filter((t) => t.playable).length, total: Math.max(total, tracks.length), runtimeMs: tracks.reduce((s, t) => s + t.durationMs, 0), complete: tracks.length >= total && tracks.every((t) => t.durationMs > 0) };
}

/** By concert URI; the richer value of each field wins, so two sources never make two rows. */
export function mergeConcerts(...groups: RadarConcert[][]): RadarConcert[] {
  const by = new Map<string, RadarConcert>();
  for (const c of groups.flat()) {
    const had = by.get(c.uri);
    by.set(c.uri, had ? {
      uri: c.uri, start: had.start || c.start, title: had.title || c.title, festival: had.festival || c.festival, city: had.city || c.city, venue: had.venue || c.venue,
      country: had.country || c.country, artists: had.artists.length >= c.artists.length ? had.artists : c.artists,
    } : c);
  }
  return [...by.values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.uri.localeCompare(b.uri));
}

export interface ConcertFilter { text: string; kind: "all" | "concert" | "festival"; city: string; desc: boolean }
export const NO_CONCERT_FILTER: ConcertFilter = { text: "", kind: "all", city: "", desc: false };
/** Events that started more than a day ago are dropped: a cached answer must not list the past. */
export const upcomingOnly = (l: readonly RadarConcert[], now: number): RadarConcert[] => l.filter((c) => Date.parse(c.start) > now - 86_400_000);
export function filterConcerts(l: readonly RadarConcert[], f: ConcertFilter): RadarConcert[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  const out = l.filter((c) => (f.kind === "all" || (f.kind === "festival") === c.festival) && (!f.city || c.city === f.city)
    && words.every((w) => fold(`${c.title} ${c.city} ${c.venue} ${c.country} ${c.artists.join(" ")}`).includes(w)));
  return f.desc ? out.reverse() : out;
}

export type MerchSort = "featured" | "priceAsc" | "priceDesc" | "name";
export const currenciesOf = (l: readonly RadarMerch[]): string[] => [...new Set(l.map((m) => m.currency).filter(Boolean))].sort();
/** Prices are only ever compared inside one currency; with several, products stay grouped by currency. */
export function sortMerch(l: readonly RadarMerch[], sort: MerchSort, category: MerchCategory | "all" = "all"): RadarMerch[] {
  const out = l.filter((m) => category === "all" || m.category === category);
  if (sort === "name") return out.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "featured") return out;
  const dir = sort === "priceAsc" ? 1 : -1;
  return out.sort((a, b) => a.currency.localeCompare(b.currency) || (a.amount === null || b.amount === null ? Number(a.amount === null) - Number(b.amount === null) : dir * (a.amount - b.amount)));
}

/** The date and time as written at the venue, formatted without converting to the viewer's zone. */
export function venueTime(iso: string, locale: string, opts: Intl.DateTimeFormatOptions): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(iso);
  if (!m) return "";
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0)));
}

const icsText = (s: string): string => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
/** RFC 5545 lines are folded at 75 bytes. */
function fold75(line: string): string {
  const enc = new TextEncoder();
  let out = "", size = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (size + n > 74) { out += "\r\n "; size = 1; } out += ch; size += n; }
  return out;
}
const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** One event. Spotify gives no end time, so none is invented. */
export function concertIcs(c: RadarConcert, url: string, now: number): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Obsidian//Radar//EN", "BEGIN:VEVENT",
    `UID:${c.uri.split(":")[2]}@obsidian-radar`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(Date.parse(c.start))}`,
    `SUMMARY:${icsText(c.title || c.artists.join(", "))}`, `LOCATION:${icsText([c.venue, c.city, c.country].filter(Boolean).join(", "))}`,
    ...(url ? [`URL:${url}`] : []), "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold75).join("\r\n") + "\r\n";
}
