import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { availability, concertIcs, countdown, currenciesOf, filterConcerts, isReleased, mergeConcerts, NO_CONCERT_FILTER, sortMerch, upcomingOnly, venueTime } from "../../src/radar/logic.ts";
import { categoryOf, editionsOf, mergeMerch, mergeReleases, parseConcert, parseConcertDetail, parseMerch, parseOverview, parsePreReleaseLookup, parsePrice, parseRelease, parseUpcoming, releaseItems, webUrl } from "../../src/radar/parse.ts";
import { detect, record } from "../../src/radar/changes.ts";
import { RadarStore } from "../../src/radar/store.ts";
import { DEFAULT_RADAR, validateConfig } from "../../src/state/config.ts";
import { RADAR_SECTIONS } from "../../src/radar/ui/kit.ts";
import { en } from "../../src/i18n/en.ts";
import { album, concert, memoryKv, overview, preRelease, product } from "./radar-fixtures.ts";

const NOW = Date.parse("2026-12-28T12:00:00Z");

describe("radar parsing", () => {
  it("reads a whole overview", () => {
    const o = parseOverview(overview())!;
    assert.equal(o.name, "Test Artist");
    assert.deepEqual(o.broken, []);
    assert.equal(o.upcoming?.uri, "spotify:prerelease:PRE1");
    assert.equal(o.upcoming?.albumUri, "spotify:album:ALB9");
    assert.equal(o.concerts.length, 1);
    assert.equal(o.concertTotal, 36);
    assert.equal(o.stats.listeners, 1000);
    assert.equal(o.latest?.uri, "spotify:album:ALB1");
  });
  it("treats a missing pre-release as none, not as broken", () => {
    const o = parseOverview(overview({ preRelease: null }))!;
    assert.equal(o.upcoming, null);
    assert.ok(!o.broken.includes("upcoming"));
  });
  it("marks incomplete parts as broken and keeps the rest", () => {
    const o = parseOverview(overview({ goods: {}, stats: null, preRelease: { uri: "nonsense" } }))!;
    for (const s of ["concerts", "merch", "stats", "upcoming"]) assert.ok(o.broken.includes(s as never), s);
    assert.equal(o.releases.length, 1);
    assert.equal(parseOverview({}), null);
    assert.equal(parseOverview(null), null);
  });
  it("keeps the pre-release URI and the album URI apart", () => {
    assert.equal(parseUpcoming({ ...preRelease(), uri: "spotify:album:ALB9" }), null);
    const looked = parsePreReleaseLookup({ lookup: [{ data: preRelease() }] })!;
    assert.equal(looked.uri, "spotify:prerelease:PRE1");
    assert.equal(looked.albumUri, "spotify:album:ALB9");
    assert.equal(looked.trackTotal, 12);
  });
  it("reads concerts, their offers and only https links", () => {
    assert.equal(parseConcert({ data: { uri: "spotify:concert:x", startDateIsoString: "soon" } }), null);
    const d = parseConcertDetail({ concert: { ...concert("c1").data, offers: { items: [{ providerName: "A", url: "https://t.example/1", minPrice: "10", currency: "EUR" }, { providerName: "B", url: "javascript:alert(1)" }] } } })!;
    assert.equal(d.offers.length, 1);
    assert.equal(d.offers[0].min, 10);
    assert.equal(webUrl("http://x.example"), "");
  });
  it("reads prices of different shapes and never invents one", () => {
    assert.deepEqual(parsePrice("50,00 USD"), { amount: 50, currency: "USD" });
    assert.deepEqual(parsePrice("1.299,00 SEK"), { amount: 1299, currency: "SEK" });
    assert.deepEqual(parsePrice("$1,299.50"), { amount: 1299.5, currency: "USD" });
    assert.deepEqual(parsePrice(""), { amount: null, currency: "" });
    assert.equal(parseMerch({ uri: "spotify:merch:1", nameV2: "Thing" })!.amount, null);
    assert.equal(parseMerch({ nameV2: "no id" }), null);
  });
  it("sorts into categories from the name only", () => {
    assert.equal(categoryOf("Album 2LP"), "vinyl");
    assert.equal(categoryOf("Album CD"), "cd");
    assert.equal(categoryOf("Tour Hoodie"), "clothing");
    assert.equal(categoryOf("Tote Bag"), "accessories");
    assert.equal(categoryOf("Mystery Box"), "other");
    assert.deepEqual(editionsOf("Name (Deluxe Edition)"), ["deluxe"]);
    assert.deepEqual(editionsOf("Live and Let Die"), []);
  });
  it("merges releases by URI but never by title", () => {
    const a = parseRelease(album("A", "Same", 2025))!, b = parseRelease(album("B", "Same", 2026))!;
    const m = mergeReleases([a, b], [a]);
    assert.deepEqual(m.map((r) => r.uri), ["spotify:album:B", "spotify:album:A"]);
    assert.equal(releaseItems([{ releases: { items: [album("C", "Nested", 2024)] } }])[0].uri, "spotify:album:C");
    assert.equal(parseRelease({ ...album("Y", "Year", 2001), date: { year: 2001, precision: "YEAR" } })!.date, "2001");
  });
});

describe("radar rules", () => {
  it("counts down between instants, to the second, and stops at zero", () => {
    assert.deepEqual(countdown("2026-12-29T13:01:01Z", NOW), { done: false, days: 1, hours: 1, minutes: 1, seconds: 1 });
    // the same instant written with an offset gives the same answer
    assert.deepEqual(countdown("2026-12-29T14:01:01+01:00", NOW), countdown("2026-12-29T13:01:01Z", NOW));
    assert.equal(countdown("2026-12-28T12:00:00.400Z", NOW)!.done, false);
    assert.equal(countdown("2026-12-28T11:59:59Z", NOW)!.done, true);
    assert.equal(countdown("", NOW), null);
    assert.equal(isReleased({ releaseAt: "2026-01-01T00:00:00Z" }, NOW), true);
    assert.equal(isReleased({ releaseAt: "" }, NOW), false);
  });
  it("reports availability and whether the runtime is complete", () => {
    const u = parseUpcoming(preRelease())!;
    const a = availability(u.tracks, u.trackTotal);
    assert.deepEqual([a.playable, a.total, a.complete], [1, 12, false]);
  });
  it("shows venue wall-clock time whatever the viewer's zone", () => {
    assert.match(venueTime("2027-03-01T20:00:00+09:00", "en-GB", { hour: "2-digit", minute: "2-digit" }), /20:00/);
    assert.equal(venueTime("", "en-GB", {}), "");
  });
  it("merges concerts from two lists by URI and filters them", () => {
    const a = parseConcert(concert("c1", "2027-02-01T20:00:00+01:00"))!, b = parseConcert(concert("c2", "2027-01-01T20:00:00+01:00", { festival: true }))!;
    const m = mergeConcerts([a, b], [{ ...a, venue: "" }]);
    assert.deepEqual(m.map((c) => c.uri), [b.uri, a.uri]);
    assert.equal(m[1].venue, "Hall");
    assert.equal(filterConcerts(m, { ...NO_CONCERT_FILTER, kind: "festival" }).length, 1);
    assert.equal(filterConcerts(m, { ...NO_CONCERT_FILTER, text: "warsaw hall" }).length, 2);
    assert.equal(upcomingOnly([{ ...a, start: "2026-01-01T00:00:00Z" }, a], NOW).length, 1);
  });
  it("writes a calendar event without an invented end", () => {
    const ics = concertIcs({ ...parseConcert(concert("c1"))!, title: "A; B, C\nD " + "x".repeat(100) }, "https://open.spotify.com/concert/c1", NOW);
    assert.match(ics, /DTSTART:20270201T190000Z/);
    assert.match(ics, /SUMMARY:A\\; B\\, C\\nD/);
    assert.ok(!ics.includes("DTEND"));
    for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  });
  it("dedupes merchandise by product id and compares prices only inside a currency", () => {
    const l = mergeMerch([parseMerch(product("1", "A", "30,00 USD"))!, parseMerch(product("2", "B", "10,00 EUR"))!, parseMerch(product("3", "C", "20,00 USD"))!], [parseMerch(product("1", "A", "30,00 USD"), { uri: "spotify:album:Z", name: "Z" })!]);
    assert.equal(l.length, 3);
    assert.equal(l[0].albumName, "Z");
    assert.deepEqual(currenciesOf(l), ["EUR", "USD"]);
    assert.deepEqual(sortMerch(l, "priceAsc").map((m) => m.id.slice(-1)), ["2", "3", "1"]);
  });
});

describe("radar changes", () => {
  const first = () => detect(null, { overview: parseOverview(overview())! }, NOW);
  it("takes the first read as a baseline and reports nothing", () => assert.deepEqual(first().found, []));
  it("reports nothing when nothing changed", () => assert.deepEqual(detect(first().snapshot, { overview: parseOverview(overview())! }, NOW + 1000).found, []));
  it("reports a moved release date, then the release once it is out", () => {
    const moved = detect(first().snapshot, { overview: parseOverview(overview({ preRelease: preRelease("2027-02-14T23:00:00Z") }))! }, NOW);
    assert.deepEqual(moved.found.map((f) => f.type), ["prerelease.date"]);
    const out = detect(moved.snapshot, { overview: parseOverview(overview({ preRelease: null }))! }, Date.parse("2027-02-16T00:00:00Z"));
    assert.deepEqual(out.found.map((f) => f.type), ["release.published"]);
  });
  it("does not call a disappearance before the date anything", () => {
    assert.deepEqual(detect(first().snapshot, { overview: parseOverview(overview({ preRelease: null }))! }, NOW).found, []);
  });
  it("does not report what only moved into a shortened list, nor what is missing from it", () => {
    const shifted = overview({ goods: { concerts: { totalCount: 36, items: [concert("c2")] }, merch: { items: [] } } });
    assert.deepEqual(detect(first().snapshot, { overview: parseOverview(shifted)! }, NOW).found, []);
  });
  it("notices a new concert when the total grows, a price change, and keeps one entry each", () => {
    const next = overview({ goods: { concerts: { totalCount: 37, items: [concert("c1"), concert("c2")] }, merch: { items: [product("1", "Shirt", "35,00 USD")] } } });
    const d = detect(first().snapshot, { overview: parseOverview(next)! }, NOW);
    assert.deepEqual(d.found.map((f) => f.type).sort(), ["concert.new", "merch.price"]);
    const once = record([], d.found, "spotify:artist:A", NOW), twice = record(once.events.map((e) => ({ ...e, read: true })), d.found, "spotify:artist:A", NOW + 5);
    assert.equal(once.fresh, 2);
    assert.equal(twice.fresh, 0);
    assert.equal(twice.events.length, 2);
    assert.ok(twice.events.every((e) => e.read && e.firstSeen === NOW && e.lastSeen === NOW + 5));
  });
  it("does not call the rest of a long list new when it is first opened", () => {
    const all = [1, 2, 3, 4].map((i) => parseConcert(concert(`c${i}`))!);
    const opened = detect(first().snapshot, { concerts: all }, NOW);
    assert.deepEqual(opened.found, []);
    const later = detect(opened.snapshot, { concerts: [...all, parseConcert(concert("c5"))!] }, NOW);
    assert.deepEqual(later.found.map((f) => [f.type, f.entity]), [["concert.new", "spotify:concert:c5"]]);
  });
  it("keeps one stat point a day", () => {
    const a = first().snapshot;
    assert.equal(detect(a, { overview: parseOverview(overview())! }, NOW + 60_000).snapshot.stats.length, 1);
    assert.equal(detect(a, { overview: parseOverview(overview())! }, NOW + 2 * 86_400_000).snapshot.stats.length, 2);
  });
});

describe("radar storage and settings", () => {
  it("has a text for every key built at run time", () => {
    const groups: Record<string, string[]> = {
      cat: ["vinyl", "cd", "clothing", "accessories", "other"], tag: ["signed", "limited", "bundle"], type: ["album", "ep", "single", "compilation"], ed: ["deluxe", "remix", "reissue", "live"],
      sort: ["newest", "oldest", "name", "soonest", "latest", "featured", "priceAsc", "priceDesc"], cd: ["days", "hours", "minutes", "seconds"], tab: [...RADAR_SECTIONS],
      chg: ["prerelease.new", "prerelease.date", "release.published", "release.new", "concert.new", "concert.changed", "merch.new", "merch.price", "pick.changed", "stats.changed"],
    };
    for (const [g, names] of Object.entries(groups)) for (const n of names) assert.ok((en as Record<string, string>)[`radar.${g}.${n}`], `radar.${g}.${n}`);
  });
  it("bounds the cache, matches the locale and survives junk and a full disk", () => {
    const kv = memoryKv(), store = new RadarStore(kv), data = parseOverview(overview())!;
    for (let i = 0; i < 12; i++) store.cache({ uri: `spotify:artist:${i}`, locale: "en", at: i, data: { ...data, uri: `spotify:artist:${i}` } });
    assert.equal(JSON.parse(kv.get("obsidian:radar:cache:v1")!).length, 8);
    assert.ok(store.cached("spotify:artist:11", "en"));
    assert.equal(store.cached("spotify:artist:11", "pl"), null);
    assert.equal(store.cached("spotify:artist:0", "en"), null);
    store.clearCache();
    assert.equal(store.cached("spotify:artist:11", "en"), null);
    kv.set("obsidian:radar:seen:v1", "{broken");
    assert.equal(store.seen("x"), null);
    assert.doesNotThrow(() => new RadarStore({ get: () => null, set: () => { throw new Error("full"); }, remove: () => {} }).observe("a", {}, NOW));
  });
  it("is on by default with everything optional off, and repairs bad values", () => {
    assert.deepEqual(validateConfig({}).radar, DEFAULT_RADAR);
    assert.equal(DEFAULT_RADAR.enabled && DEFAULT_RADAR.entry, true);
    assert.equal(DEFAULT_RADAR.external || DEFAULT_RADAR.notifications, false);
    assert.equal(DEFAULT_RADAR.ttlMin, 30);
    assert.equal(DEFAULT_RADAR.region, "worldwide");
    assert.equal(validateConfig({ radar: { enabled: false, ttlMin: -4, region: "mars" } }).radar.enabled, false);
    assert.equal(validateConfig({ radar: { ttlMin: -4, region: "mars" } }).radar.region, "worldwide");
  });
});
