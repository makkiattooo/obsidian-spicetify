/**
 * What changed between two real reads of one artist. The first read is the baseline and reports nothing. Spotify returns
 * shortened lists, so something missing is never reported as removed, and something that merely moved into view is not news.
 */
import type { ChangeType, RadarChange, RadarConcert, RadarMerch, RadarOverview, RadarSnapshot, StatPoint } from "./types.ts";

export const emptySnapshot = (now: number): RadarSnapshot => ({ baselineAt: now, pre: null, seenPre: [], concerts: {}, concertTotal: 0, concertsFull: false, merch: {}, merchSources: [], releases: [], pick: null, stats: [] });
const DAY = 86_400_000;
const sig = (c: RadarConcert): string => `${c.start}|${c.city}|${c.venue}`;
/** Fields only one source knows stay as they were; a change needs a value on both sides. */
function mergeSig(old: string, next: string): { sig: string; changed: boolean } {
  const a = old.split("|"), b = next.split("|");
  const changed = a.some((x, i) => x && b[i] && (i === 0 ? Date.parse(x) !== Date.parse(b[i]) : x !== b[i]));
  return { sig: b.map((x, i) => x || a[i] || "").join("|"), changed };
}
const MAX_SEEN = 600;
const cap = <T>(o: Record<string, T>): Record<string, T> => { const e = Object.entries(o); return e.length > MAX_SEEN ? Object.fromEntries(e.slice(-MAX_SEEN)) : o; };

export interface Found { type: ChangeType; entity: string; name: string; prev: string; cur: string }
export interface Observation {
  overview?: RadarOverview;
  /** The full concert list, when it was loaded. */
  concerts?: RadarConcert[];
  merch?: { source: string; items: RadarMerch[] };
}

export function detect(before: RadarSnapshot | null, seen: Observation, now: number): { snapshot: RadarSnapshot; found: Found[] } {
  const s: RadarSnapshot = before ? structuredClone(before) : emptySnapshot(now);
  const found: Found[] = [];
  const add = (type: ChangeType, entity: string, name: string, prev = "", cur = "") => { if (before) found.push({ type, entity, name, prev, cur }); };
  const o = seen.overview;

  const concerts = (l: readonly RadarConcert[], complete: boolean, total: number) => {
    const had = Object.keys(s.concerts).length > 0 || s.concertTotal > 0;
    // a shortened list shifts as dates pass, and the first full list holds events that were simply never shown: an unknown
    // event is news only once the whole list is known, or when the total grew by enough to account for it
    const unknown = l.filter((c) => s.concerts[c.uri] === undefined).length;
    const grown = s.concertsFull ? complete || total > s.concertTotal : total > s.concertTotal && unknown <= total - s.concertTotal;
    if (complete) s.concertsFull = true;
    for (const c of l) {
      const old = s.concerts[c.uri];
      if (old === undefined) { s.concerts[c.uri] = sig(c); if (had && grown) add("concert.new", c.uri, `${c.title || c.city} · ${c.city}`, "", c.start); continue; }
      const m = mergeSig(old, sig(c));
      s.concerts[c.uri] = m.sig;
      if (m.changed) add("concert.changed", c.uri, `${c.title || c.city} · ${c.city}`, old.split("|").filter(Boolean).join(" · "), m.sig.split("|").filter(Boolean).join(" · "));
    }
    s.concertTotal = Math.max(total, complete ? l.length : 0);
  };
  const merch = (source: string, items: readonly RadarMerch[]) => {
    const known = s.merchSources.includes(source);
    for (const m of items) {
      const old = s.merch[m.id];
      if (old === undefined) { s.merch[m.id] = m.price; if (known) add("merch.new", m.id, m.name, "", m.price); }
      else if (m.price && old && m.price !== old) { s.merch[m.id] = m.price; add("merch.price", m.id, m.name, old, m.price); }
      else if (m.price) s.merch[m.id] = m.price;
    }
    if (!known) s.merchSources.push(source);
  };

  if (o) {
    const ok = (k: (typeof o.broken)[number]) => !o.broken.includes(k);
    if (ok("upcoming")) {
      const u = o.upcoming, old = s.pre;
      if (u) {
        if (old?.uri === u.uri) { if (old.date && u.releaseAt && Date.parse(old.date) !== Date.parse(u.releaseAt)) add("prerelease.date", u.uri, u.name, old.date, u.releaseAt); }
        else if (!s.seenPre.includes(u.uri)) add("prerelease.new", u.uri, u.name, "", u.releaseAt);
        if (!s.seenPre.includes(u.uri)) s.seenPre.push(u.uri);
      }
      // gone or replaced after its date passed: it came out
      if (old && old.uri !== u?.uri && old.date && Date.parse(old.date) <= now) add("release.published", old.albumUri || old.uri, old.name, "", old.date);
      // gone before its date: not proof of anything, so it is remembered
      if (u) s.pre = { uri: u.uri, albumUri: u.albumUri || (old?.uri === u.uri ? old.albumUri : ""), name: u.name, date: u.releaseAt };
      else if (old?.date && Date.parse(old.date) <= now) s.pre = null;
    }
    if (ok("releases")) {
      const had = s.releases.length > 0;
      for (const r of o.releases) {
        if (s.releases.includes(r.uri)) continue;
        s.releases.push(r.uri);
        // an older record can surface in a shortened list; only a recent date is a new release
        if (had && r.date.length === 10 && Date.parse(r.date) >= s.baselineAt - 30 * DAY) add("release.new", r.uri, r.name, "", r.date);
      }
      s.releases = s.releases.slice(-MAX_SEEN);
    }
    if (ok("concerts")) concerts(o.concerts, o.concerts.length >= o.concertTotal, o.concertTotal);
    if (ok("merch")) merch("overview", o.merch);
    if (ok("activity")) {
      const pick = o.activity.pick?.uri ?? "";
      if (s.pick !== null && pick && s.pick !== pick) add("pick.changed", "pick", o.activity.pick!.title, s.pick, pick);
      s.pick = pick || s.pick || "";
    }
    if (ok("stats") && (o.stats.listeners !== null || o.stats.followers !== null)) {
      const point: StatPoint = { at: now, listeners: o.stats.listeners, followers: o.stats.followers, rank: o.stats.rank };
      const last = s.stats.at(-1);
      const differs = !!last && (last.listeners !== point.listeners || last.followers !== point.followers || last.rank !== point.rank);
      if (differs) add("stats.changed", "stats", o.name, String(last!.listeners ?? ""), String(point.listeners ?? ""));
      // one measurement a day; a later read of the same day replaces it
      if (last && new Date(last.at).toDateString() === new Date(now).toDateString()) s.stats[s.stats.length - 1] = point;
      else s.stats.push(point);
      s.stats = s.stats.slice(-180);
    }
  }
  if (seen.concerts) concerts(seen.concerts, true, seen.concerts.length);
  if (seen.merch) merch(seen.merch.source, seen.merch.items);
  s.concerts = cap(s.concerts); s.merch = cap(s.merch);
  s.merchSources = s.merchSources.slice(-80); s.seenPre = s.seenPre.slice(-20);
  return { snapshot: s, found };
}

/** One entry per thing and kind of change; seeing it again keeps when it was first noticed. */
export function record(events: readonly RadarChange[], found: readonly Found[], artist: string, now: number, max = 60): { events: RadarChange[]; fresh: number } {
  const by = new Map(events.map((e) => [e.id, e]));
  let fresh = 0;
  for (const f of found) {
    const id = `${f.type}:${f.entity}`, had = by.get(id);
    const same = had && had.cur === f.cur;
    if (!same) fresh++;
    by.set(id, { id, type: f.type, entity: f.entity, artist, name: f.name, firstSeen: had?.firstSeen ?? now, lastSeen: now, prev: f.prev, cur: f.cur, source: "spotify", read: same ? had.read : false });
  }
  return { events: [...by.values()].sort((a, b) => b.lastSeen - a.lastSeen).slice(0, max), fresh };
}
