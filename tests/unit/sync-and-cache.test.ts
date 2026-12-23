import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RemoteCache, RemoteError } from "../../src/platform/remote.ts";
import { SpotifyPlatform } from "../../src/platform/spotify.ts";
import { safeImageUrl } from "../../src/core/dom.ts";
import { projectLayoutForColumns } from "../../src/dashboard/grid.ts";
import { createPresetLayout } from "../../src/dashboard/presets.ts";
import { validateConfig } from "../../src/state/config.ts";
import { markLines } from "../../src/playback/lyricsSync.ts";
import { followProgress } from "../../src/playback/progress.ts";
import { Emitter, Scope } from "../../src/core/lifecycle.ts";
import { deltaChip } from "../../src/dashboard/kit.ts";
import { computeDelta } from "../../src/history/analytics.ts";

const rejects = assert.rejects as (fn: () => Promise<unknown>, check?: unknown) => Promise<void>;
const kind = (k: string) => (e: unknown) => e instanceof RemoteError && e.kind === k;

describe("RemoteCache", () => {
  it("shares one request between concurrent callers and serves fresh values from memory", async () => {
    let n = 0;
    const c = new RemoteCache();
    const load = async () => ++n;
    assert.deepEqual(await Promise.all([c.get("a", 1000, load), c.get("a", 1000, load)]), [1, 1]);
    assert.equal(await c.get("a", 1000, load), 1);
    assert.equal(n, 1);
  });

  it("returns a stale value at once, refreshes behind it and reports a real change", async () => {
    let now = 0, n = 0;
    const changed: string[] = [];
    const c = new RemoteCache({ now: () => now, onRefresh: (k) => changed.push(k) });
    const load = async () => ++n;
    await c.get("a", 100, load);
    now = 200;
    assert.equal(await c.get("a", 100, load), 1);
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(await c.get("a", 100, load), 2);
    assert.deepEqual(changed, ["a"]);
  });

  it("keeps the last good value when a refresh fails, and rejects a key that never loaded", async () => {
    let now = 0;
    const c = new RemoteCache({ now: () => now });
    await c.get("a", 10, async () => "good");
    now = 100;
    assert.equal(await c.get("a", 10, async () => { throw new Error("500"); }), "good");
    await rejects(() => c.get("b", 10, async () => { throw new Error("500"); }), /500/);
  });

  it("backs off after a failure until the user retries", async () => {
    let now = 0, n = 0;
    const c = new RemoteCache({ now: () => now });
    const load = async () => { n++; if (n === 1) throw new Error("down"); return n; };
    await rejects(() => c.get("a", 10, load));
    await rejects(() => c.get("a", 10, load), kind("backoff"));
    assert.equal(n, 1);
    c.allowRetry("");
    assert.equal(await c.get("a", 10, load), 2);
  });

  it("a 429 pauses every key, and a manual retry does not lift the pause", async () => {
    let now = 0, n = 0;
    const c = new RemoteCache({ now: () => now });
    await rejects(() => c.get("a", 10, async () => { throw Object.assign(new Error("x"), { status: 429 }); }));
    c.allowRetry("");
    await rejects(() => c.get("b", 10, async () => ++n), kind("rate-limited"));
    assert.equal(n, 0);
    now = 700_000;
    assert.equal(await c.get("b", 10, async () => ++n), 1);
  });

  it("a request that never settles times out", async () => {
    await rejects(() => new RemoteCache({ timeoutMs: 10 }).get("a", 10, () => new Promise(() => {})), kind("timeout"));
  });
});

describe("Spotify data sources (shapes recorded from the real client)", () => {
  const refused = { code: 429, error: "", message: "Failed to fetch" };
  const withClient = async (client: any, run: (p: SpotifyPlatform) => Promise<void>) => {
    const g = globalThis as any, before = g.Spicetify;
    g.Spicetify = client;
    try { await run(new SpotifyPlatform()); } finally { g.Spicetify = before; }
  };

  it("a refused REST call is an error, never an empty result, and does not pause Spotify's own APIs", async () => {
    await withClient({ CosmosAsync: { get: async () => refused }, Platform: { LibraryAPI: { getContents: async () => ({ items: [{ uri: "spotify:album:1", name: "A", type: "album" }] }) } } }, async (p) => {
      await rejects(() => p.searchEntities("abba"), /REST HTTP429/);
      await rejects(() => p.newReleases(), /REST/);
      assert.equal((await p.libraryItems("all")).length, 1);
    });
  });

  it("search, new releases and descriptions come from GraphQL", async () => {
    const sources = [{ url: "https://i.scdn.co/image/abc", width: 300 }];
    const track = { uri: "spotify:track:1", name: "Song", artists: { items: [{ profile: { name: "ABBA" } }] }, albumOfTrack: { coverArt: { sources } } };
    const artist = { uri: "spotify:artist:1", profile: { name: "ABBA" }, visuals: { avatarImage: { sources } } };
    const data: any = {
      searchModalResults: { searchV2: { topResultsV2: { itemsV2: [{ item: { data: artist } }, { item: {} }] }, tracksV2: { items: [{ item: { data: track } }] }, artists: { items: [{ data: artist }] }, albumsV2: { items: [] }, playlists: { items: [] } } },
      queryWhatsNewFeed: { whatsNewFeedItems: { items: [{ content: { data: { uri: "spotify:album:9", name: "New", artists: track.artists, coverArt: { sources } } } }] } },
      getTrack: { trackUnion: { uri: "spotify:track:1", name: "Song", firstArtist: track.artists, otherArtists: { items: [] } } },
    };
    await withClient({ CosmosAsync: { get: async () => refused }, GraphQL: { Definitions: Object.fromEntries(Object.keys(data).map((k) => [k, k])), Request: async (d: string) => ({ data: data[d] }) } }, async (p) => {
      assert.deepEqual((await p.searchEntities("abba")).map((e) => [e.type, e.name, !!e.image]), [["artist", "ABBA", true], ["track", "Song", true]]);
      assert.equal((await p.newReleases())[0].subtitle, "ABBA");
      assert.equal((await p.describe("spotify:track:1"))?.subtitle, "ABBA");
    });
  });

  it("recently played reads the client's mixed list: tracks only, once each, seconds to milliseconds", async () => {
    const row = { uri: "spotify:track:1", type: "track", name: "Song", contributors: [{ name: "A", uri: "spotify:artist:1" }], parent: { name: "Album", uri: "" }, images: [{ url: "spotify:image:ab" }], duration: 133 };
    const items = [{ uri: "", type: "unknown", name: null }, row, { uri: "spotify:playlist:1", type: "playlist", name: "P" }, row];
    await withClient({ Platform: { RecentsAPI: { getContents: async (offset: number) => (offset === 0 ? { items: { items } } : null) } } }, async (p) => {
      const l = await p.recentlyPlayed();
      assert.deepEqual(l.map((x) => [x.title, x.artists[0].name, x.album, x.durationMs]), [["Song", "A", "Album", 133000]]);
    });
  });

  it("the queue is readable while Spicetify.Queue is still empty after start", async () => {
    const track = (n: number) => ({ uri: `spotify:track:${n}`, name: `T${n}` });
    const Queue: any = { track: null, nextTracks: [], prevTracks: [] };
    const Player: any = { data: null }; // a cold start: Spotify does not know the current track yet either
    let queued = [track(2), track(3)];
    await withClient({ Queue, Player, Platform: { PlayerAPI: { getQueue: async () => ({ current: track(1), queued, nextUp: [] }) } } }, async (p) => {
      await p.refreshQueue();
      assert.deepEqual(p.queue().next.map((x) => x.title), ["T2", "T3"]);
      Player.data = { item: track(1) };
      assert.deepEqual(p.queue().next.map((x) => x.title), ["T2", "T3"]);
      Queue.nextTracks = [{ contextTrack: track(4) }]; // the live object wins as soon as it is filled
      assert.deepEqual(p.queue().next.map((x) => x.title), ["T4"]);
      Queue.nextTracks = []; queued = [];
      await p.refreshQueue();
      assert.equal(p.queue().next.length, 0);
    });
  });

  it("a playlist without its own cover shows Spotify's mosaic", () => {
    const a = "ab67616d00001e024114a7fb3bf4ed0bf4934b43";
    assert.equal(safeImageUrl(`spotify:mosaic:${a}:${a}:${a}:${a}`), `https://mosaic.scdn.co/300/${a.repeat(4)}`);
    assert.equal(safeImageUrl("spotify:mosaic:x"), "");
  });
});

describe("passive sync", () => {
  const track = (d: number) => ({ track: { durationMs: d } });
  it("progress is interpolated locally, clamped to the track, and never sends a command", () => {
    const calls: string[] = [];
    const events = new Emitter<any>();
    const base: Record<string, unknown> = { events, duration: () => 10_000, progress: () => 9_900, isPaused: () => false, snapshot: () => track(10_000) };
    const platform = new Proxy(base, { get: (t, p: string) => { if (!(p in t)) calls.push(p); return t[p]; } });
    const scope = new Scope("t");
    const seen: number[] = [];
    const pos = followProgress(platform as any, scope, (ms) => seen.push(ms), { idle: () => false });
    events.emit("song", null); events.emit("progress", 12_000); events.emit("playpause", null);
    assert.ok(seen.every((ms) => ms >= 0 && ms <= 10_000), String(seen));
    pos.jump(4000);
    assert.ok(Math.abs(pos.now() - 4000) < 50);
    scope.dispose();
    assert.deepEqual(calls, []);
  });

  it("paints nothing while its view is hidden", () => {
    let painted = 0;
    const events = new Emitter<any>(), scope = new Scope("t");
    followProgress({ events, duration: () => 1000, progress: () => 0, isPaused: () => false, snapshot: () => track(1000) } as any, scope, () => painted++, { idle: () => true });
    events.emit("progress", 500);
    scope.dispose();
    assert.equal(painted, 0);
  });

  it("moving the lyric highlight touches only the lines that change", () => {
    let writes = 0;
    const el = () => { const s = new Set<string>(); return { s, classList: { toggle: (c: string, on: boolean) => { writes++; if (on) s.add(c); else s.delete(c); } } }; };
    const els = Array.from({ length: 100 }, el);
    markLines(els as any, -2, 10, "on", "past");
    writes = 0;
    markLines(els as any, 10, 11, "on", "past");
    assert.equal(writes, 4);
    assert.ok(els[11].s.has("on") && !els[10].s.has("on") && els[10].s.has("past"));
    markLines(els as any, 11, 3, "on", "past");
    assert.ok(els[3].s.has("on") && !els[7].s.has("past") && els[2].s.has("past"));
  });
});

describe("dashboard and settings", () => {
  it("native Home is hidden without an inherited property (visibility animates every Spotify element)", () => {
    const css = readFileSync("styles/10-home.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = css.split("}").find((r) => r.includes('data-ob-home-mode="obsidian"') && r.includes("main-view-container__scroll-node")) ?? "";
    assert.ok(rule.includes("content-visibility: hidden"));
    assert.ok(!/(^|[\s;{])(visibility|color|opacity)\s*:/.test(rule));
  });

  it("narrow layouts leave no hole at the right edge", () => {
    for (const p of ["minimal", "productivity", "discovery", "analytics", "classic"] as const) {
      const { modules } = createPresetLayout(p);
      const out = projectLayoutForColumns(modules, 4, 12).filter((m) => !m.hidden);
      const rows = Math.max(...out.map((m) => m.y + m.h));
      const last = Math.max(...out.map((m) => m.y));
      for (const m of out) for (const o of out) if (m !== o) assert.ok(m.x >= o.x + o.w || o.x >= m.x + m.w || m.y >= o.y + o.h || o.y >= m.y + m.h, `${p}: overlap`);
      assert.ok(rows > 0 && out.filter((m) => m.y === last).reduce((a, m) => a + m.w, 0) <= 4);
      for (const m of out.filter((x) => x.w === 2)) assert.ok(out.some((o) => o !== m && o.w === 2 && o.x !== m.x && o.y < m.y + m.h && m.y < o.y + o.h), `${p}: ${m.type} stands alone in a half row`);
    }
  });

  it("pins survive validation; malformed, duplicate and unsafe ones do not", () => {
    const pin = { uri: "spotify:album:1111111111111111111111", name: "A", subtitle: "B", image: "" };
    const { pins } = validateConfig({ ...validateConfig({}), pins: [pin, pin, { uri: "javascript:alert(1)", name: "x" }, null, 5] });
    assert.deepEqual(pins.map((p) => p.uri), [pin.uri]);
    assert.deepEqual(validateConfig({ pins: "nope" }).pins, []);
  });

  it("a period delta is shown in percent, not multiplied twice", () => {
    const g = globalThis as any, prev = g.document, prevNode = g.Node;
    g.Node ??= class {};
    g.document = { createElement: () => ({ setAttribute() {}, append(...n: unknown[]) { (this as any).text = n.join(""); }, set className(_: string) {} }), createTextNode: (s: string) => s };
    try { assert.ok(/^[-−]9%$/.test((deltaChip(computeDelta(50, 55)) as any).text)); } finally { g.document = prev; g.Node = prevNode; }
  });
});
