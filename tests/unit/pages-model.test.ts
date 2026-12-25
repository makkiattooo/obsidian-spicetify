import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SORT, duplicateIndexes, filterRows, NO_FILTER, sortRows, summarize, type Row, type RowStats } from "../../src/pages/model.ts";
import { arrange, tabsFor, toLibItem } from "../../src/library/model.ts";
import { homeFeed, parseSearch, SEARCH_PAGE, searchKind } from "../../src/pages/find.ts";
import { CATEGORY_KEYS, CINE_BASE, CINE_PRESETS, DEFAULT_CONFIG, matchingCinePreset, settleCine, switchScene, validateCine, validateConfig, type Config } from "../../src/state/config.ts";

const DAY = 86_400_000;
const row = (index: number, title: string, artist: string, o: Partial<Row> = {}): Row => ({
  uri: `spotify:track:${index}`, title, artists: [{ name: artist, uri: `spotify:artist:${artist}` }], album: "Album", albumUri: "spotify:album:a", image: "", durationMs: 200_000,
  index, addedAt: null, addedBy: "", year: null, explicit: false, playable: true, video: false, playcount: null, disc: 1, no: index + 1, ...o,
} as Row);
const ids = (rows: Row[]) => rows.map((r) => r.index);
const stat = (plays: number, lastPlayed: number | null = null): RowStats => ({ plays, lastPlayed, listenedMs: plays * 1000, skips: 0 });

describe("Track list model", () => {
  it("counts a relabelled recording as a duplicate, never a different one", () => {
    const rows = [
      row(0, "Song", "A"), row(1, "Song - 2011 Remaster", "A"), row(2, "Song (Live)", "A"), row(3, "Song - Acoustic Version", "A"), row(4, "Song (Club Mix)", "A"),
      row(5, "Song", "B"), row(6, "Other", "A", { uri: "spotify:track:x" }), row(7, "Other", "A", { uri: "spotify:track:x" }), row(8, "Song (Remastered 2009)", "A"), row(9, "Song - Live / Remastered", "A"),
    ];
    // 9 is a live take: its label names a remaster, but only of the live recording
    assert.deepEqual([...duplicateIndexes(rows)].sort((a, b) => a - b), [0, 1, 6, 7, 8]);
  });

  it("filters by words without accents, artist and flags together", () => {
    const rows = [row(0, "Żółta łódź", "A", { explicit: true }), row(1, "Zolta", "B"), row(2, "Inna", "A", { playable: false })];
    const run = (f: object) => ids(filterRows(rows, { ...NO_FILTER, ...f }, new Map([["spotify:track:1", stat(3)]]), (u) => u.endsWith(":0")));
    assert.deepEqual(run({ text: "zolta" }), [0, 1]);
    assert.deepEqual(run({ text: "zolta lodz" }), [0]);
    assert.deepEqual(run({ artists: ["A"], flags: ["explicit"] }), [0]);
    assert.deepEqual(run({ flags: ["liked"] }), [0]);
    assert.deepEqual(run({ flags: ["played"] }), [1]);
    assert.deepEqual(run({ flags: ["unavailable"] }), [2]);
  });

  it("sorts stably, with missing values last in both directions", () => {
    const rows = [row(0, "b", "A", { year: 2000 }), row(1, "a", "A"), row(2, "c", "A", { year: 1990 }), row(3, "a", "A", { year: 2000 })];
    assert.deepEqual(ids(sortRows(rows, DEFAULT_SORT, new Map())), [0, 1, 2, 3]);
    assert.deepEqual(ids(sortRows(rows, { key: "year", desc: false }, new Map())), [2, 0, 3, 1]);
    assert.deepEqual(ids(sortRows(rows, { key: "year", desc: true }, new Map())), [0, 3, 2, 1]);
    assert.deepEqual(ids(sortRows(rows, { key: "title", desc: false }, new Map())), [1, 3, 0, 2]);
  });

  it("puts loved but long unheard tracks first when rediscovering", () => {
    const now = 1_000 * DAY, rows = [row(0, "new", "A"), row(1, "yesterday", "A"), row(2, "long ago", "A")];
    const stats = new Map([["spotify:track:1", stat(50, now - DAY)], ["spotify:track:2", stat(20, now - 200 * DAY)]]);
    assert.deepEqual(ids(sortRows(rows, { key: "rediscover", desc: false }, stats, now)), [2, 1, 0]);
  });

  it("counts listens of a repeated track once", () => {
    const rows = [row(0, "x", "A", { uri: "u", year: 1999 }), row(1, "x", "A", { uri: "u", year: 1999 }), row(2, "y", "B", { year: 2001 })];
    const s = summarize(rows, new Map([["u", stat(4)]]));
    assert.equal(s.plays, 4);
    assert.equal(s.heard, 1);
    assert.equal(s.totalMs, 600_000);
    assert.deepEqual(s.decades, [{ from: 1990, count: 2 }, { from: 2000, count: 1 }]);
    assert.deepEqual(s.artists.map((a) => [a.name, a.count]), [["A", 2], ["B", 1]]);
  });
});

describe("Library model", () => {
  const item = (name: string, type: string, o: object = {}) => toLibItem({ uri: `spotify:${type}:${name}`, type, name, ...o })!;
  const items = [
    item("Zeta", "playlist", { addedAt: "2024-01-02" }), item("Łódź", "album", { artists: [{ name: "Ęwa" }], addedAt: "2024-01-05" }), item("Pinned", "playlist", { pinned: true }),
    item("Show", "show", { addedAt: "2024-01-09" }), item("Liked", "collection"), item("Alfa", "playlist", { addedAt: "2023-01-01", lastPlayedAt: "2024-02-01" }),
  ];
  const names = (o: object) => arrange(items, { tab: "all", text: "", sort: "recent", hidePodcasts: false, ...o }).map((i) => i.name);

  it("keeps Liked Songs and pins on top in every order", () => {
    assert.deepEqual(names({}), ["Liked", "Pinned", "Alfa", "Show", "Łódź", "Zeta"]);
    assert.deepEqual(names({ sort: "added" }), ["Liked", "Pinned", "Show", "Łódź", "Zeta", "Alfa"]);
    assert.deepEqual(names({ sort: "name" }).slice(0, 3), ["Liked", "Pinned", "Alfa"]);
  });
  it("searches names and creators without accents and can hide podcasts", () => {
    assert.deepEqual(names({ text: "lodz ewa" }), ["Łódź"]);
    assert.ok(!names({ hidePodcasts: true }).includes("Show"));
    assert.deepEqual(names({ hidePodcasts: true, tab: "show" }), ["Show"]);
  });
  it("offers no tab for a kind the account does not have, and drops nameless entries", () => {
    assert.deepEqual(tabsFor(items), ["all", "playlist", "album", "show"]);
    assert.equal(toLibItem({ uri: "spotify:album:1", type: "album", name: "" }), null);
  });
});

describe("Search and home answers", () => {
  const playlist = (id: string) => ({ __typename: "Playlist", uri: `spotify:playlist:${id}`, name: id, images: { items: [] }, ownerV2: { data: { name: "x" } } });
  const platform = (answer: any, asked: any[] = []) => {
    const query = async (name: string, v: any) => { asked.push([name, v]); return answer; };
    return { query, queryWhenReady: query, remote: { get: (_k: string, _t: number, f: () => Promise<unknown>) => f() } } as any;
  };
  it("reads an empty answer as no results, but a missing one as a failure", async () => {
    assert.equal(parseSearch({}).kinds.tracks.total, 0);
    await assert.rejects(() => searchKind(platform({}), "q", "albums", 0));
  });
  it("asks for a longer list of videos instead of a page Spotify ignores", async () => {
    const asked: any[] = [], p = platform({ searchV2: { topResultsV2: { itemsV2: [] } } }, asked);
    await searchKind(p, "q", "videos", SEARCH_PAGE);
    await searchKind(p, "q", "albums", SEARCH_PAGE);
    assert.equal(asked[0][1].numberOfTopResults, 2 * SEARCH_PAGE);
    assert.deepEqual([asked[1][1].offset, asked[1][1].numberOfTopResults], [SEARCH_PAGE, 0]);
  });
  it("joins home sections with one title and never repeats an entry", async () => {
    const section = (title: string, ...l: string[]) => ({ uri: `spotify:section:${title}${l[0]}`, data: { title: { transformedLabel: title } }, sectionItems: { items: l.map((id) => ({ content: { data: playlist(id) } })) } });
    const feed = await homeFeed(platform({ home: { sectionContainer: { sections: { items: [section("Mixes", "a", "b"), section("Other", "c"), section("Mixes", "b", "d"), section("Empty")] } } } }));
    assert.deepEqual(feed.map((s) => [s.title, s.cards.map((c) => c.name)]), [["Mixes", ["a", "b", "d"]], ["Other", ["c"]]]);
    await assert.rejects(() => homeFeed(platform({})));
  });
});

describe("Cinematic compositions and setting groups", () => {
  it("recognises every preset and repairs broken values", () => {
    for (const [name, look] of Object.entries(CINE_PRESETS)) assert.equal(matchingCinePreset(validateCine(look)), name);
    const bad = validateCine({ art: "nowhere", font: 9999, brightness: "x", color: "javascript:" }, CINE_BASE);
    assert.deepEqual([bad.art, bad.font, bad.brightness, bad.color], ["left", 110, 0.5, "#09090b"]);
  });
  it("carries an old composition over when upgrading", () => {
    const c = validateConfig({ schemaVersion: 7, cinematicMode: "lyrics", cinematicFontSize: 60, cinematicBg: "mono", cinematicClockFormat: "12h" });
    assert.deepEqual([c.cine.lyrics, c.cine.font, c.cine.bg, c.cine.clock12], ["center", 60, "gradient", true]);
    assert.ok(!Object.keys(c).some((k) => /^cinematicMode|^cinematicBg/.test(k)));
  });
  it("gives a look from before the scenes the scene it resembles, and changes nothing else", () => {
    const { scene: _s, soft: _f, ...old } = { ...CINE_PRESETS.lyrics, font: 70, controls: "hidden" as const };
    const now = validateCine(old, CINE_PRESETS.cover);
    assert.deepEqual([now.scene, now.font, now.controls, now.soft, now.art], ["lyrics", 70, "hidden", false, "corner"]);
    const of = (p: object) => validateCine({ ...CINE_BASE, scene: undefined, ...p }).scene;
    assert.deepEqual([of({ lyrics: "hidden", clock: true }), of({ video: "fill" }), of({ lyrics: "side", art: "left" })], ["clock", "video", "cover"]);
  });
  it("remembers each scene as it was left", () => {
    let c = validateConfig({});
    const go = (p: Partial<Config>) => { c = validateConfig({ ...c, ...p }); };
    go({ cine: { ...c.cine, artSize: 300 } });
    go(switchScene(c, "lyrics")); go({ cine: { ...c.cine, font: 88 } });
    go(switchScene(c, "cover")); assert.equal(c.cine.artSize, 300);
    go(switchScene(c, "lyrics")); assert.equal(c.cine.font, 88);
  });
  it("moves whatever is in the way of a choice, never the choice", () => {
    const a = settleCine({ ...CINE_PRESETS.cover, lyrics: "center" }, { lyrics: "center" }), b = settleCine({ ...CINE_PRESETS.lyrics, art: "left" }, { art: "left" }), c = settleCine({ ...CINE_PRESETS.cover, lyrics: "side" }, { lyrics: "side" });
    assert.deepEqual([[a.lyrics, a.art, a.meta], [b.art, b.lyrics, b.meta], [c.lyrics, c.art]], [["center", "corner", "corner"], ["left", "side", "art"], ["side", "left"]]);
  });
  it("lets every option be reset from one group only", () => {
    const grouped = Object.values(CATEGORY_KEYS).flat();
    assert.equal(new Set(grouped).size, grouped.length, "an option in two groups");
    // the user's own collections are data, not options: a section reset must not delete them
    const data = (Object.keys(DEFAULT_CONFIG) as (keyof Config)[]).filter((k) => !grouped.includes(k));
    assert.deepEqual(data.sort(), ["audioProfiles", "cineCustomPresets", "customPresets", "dashboardLayouts", "dockCustomPresets", "homeUiRev", "pins", "schemaVersion", "themeExtras", "themeFavourites", "themeRules", "typographyRev", "uiProfiles", "unknown"]);
  });
});
