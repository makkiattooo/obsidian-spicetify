import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { RemoteCache } from "../../src/platform/remote.ts";
import { inFlight, request, RadarError } from "../../src/radar/api.ts";
import { errorKind, RadarService } from "../../src/radar/service.ts";
import { ExternalSources, PROVIDERS, sameTitle } from "../../src/radar/providers.ts";
import { concert, memoryKv, overview } from "./radar-fixtures.ts";

const ARTIST = "spotify:artist:AAAAAAAAAAAAAAAAAAAAAA";
const calls: { op: string; vars: any }[] = [];
let answer: (op: string, vars: any) => unknown = () => ({ data: overview() });
const install = () => {
  calls.length = 0;
  (globalThis as any).Spicetify = { GraphQL: { Definitions: {}, Request: async (def: any, vars: any) => { calls.push({ op: def.name, vars }); return answer(def.name, vars); } } };
};
afterEach(() => { delete (globalThis as any).Spicetify; answer = () => ({ data: overview() }); });

function service(opts: { cache?: boolean; ttlMin?: number; notifications?: boolean } = {}, kv = memoryKv(), clock = { t: Date.now() }) {
  const announced: number[] = [];
  const remote = new RemoteCache({ now: () => clock.t });
  const s = new RadarService({ remote, kv, settings: () => ({ cache: true, ttlMin: 30, notifications: false, ...opts }), locale: () => "en", announce: (_, n) => announced.push(n), now: () => clock.t });
  return { s, remote, kv, clock, announced };
}

describe("radar api", () => {
  const fail = async (a: unknown): Promise<string> => {
    install(); answer = () => a;
    try { await request("queryArtistOverview", {}); return "ok"; } catch (e) { return errorKind(e); }
  };
  it("classifies GraphQL errors whatever the HTTP status said", async () => {
    assert.equal(await fail({ errors: [{ message: "boom" }] }), "graphql");
    assert.equal(await fail({ errors: [{ message: "PersistedQueryNotFound" }] }), "unsupported");
    assert.equal(await fail({ data: { artistUnion: null } }), "malformed");
    assert.equal(await fail({ code: 500, message: "server" }), "graphql");
    assert.equal(await fail({ data: { artistUnion: {} }, errors: [{ message: "partial" }] }), "ok");
  });
  it("reports a missing client and a hung request", async () => {
    await assert.rejects(request("getAlbum", {}), (e: RadarError) => e.kind === "unsupported");
    install(); answer = () => new Promise(() => {});
    await assert.rejects(request("getAlbum", {}, 20), (e: RadarError) => e.kind === "timeout");
    assert.equal(inFlight(), 0);
  });
  it("runs at most three requests at once and finishes them all", async () => {
    let now = 0, peak = 0;
    install(); answer = async () => { peak = Math.max(peak, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return { data: { a: 1 } }; };
    await Promise.all(Array.from({ length: 10 }, () => request("getAlbum", {})));
    assert.equal(peak, 3);
    assert.equal(inFlight(), 0);
  });
});

describe("radar service", () => {
  it("makes no request until asked, then shares and caches the overview", async () => {
    install();
    const { s } = service();
    assert.equal(s.peek(ARTIST), null);
    assert.equal(calls.length, 0);
    const [a, b] = await Promise.all([s.overview(ARTIST), s.overview(ARTIST)]);
    await s.overview(ARTIST);
    assert.equal(calls.length, 1);
    assert.equal(a.data.name, b.data.name);
    assert.deepEqual(calls[0].vars, { uri: ARTIST, locale: "en", preReleaseV2: false, includePreReleases: true, includeAlbumPreReleases: true });
  });
  it("reads again after the TTL, and a stored answer serves a later session", async () => {
    install();
    const one = service();
    await one.s.overview(ARTIST);
    one.clock.t += 31 * 60_000;
    await one.s.overview(ARTIST);
    assert.equal(calls.length, 2);
    one.clock.t = Date.now();
    const two = service({}, one.kv, one.clock);
    const stored = two.s.peek(ARTIST)!;
    assert.equal(stored.data.name, "Test Artist");
    assert.equal(two.s.isFresh(stored.at), true);
    assert.equal(service({ cache: false }, one.kv).s.peek(ARTIST), null);
  });
  it("stores nothing with the cache off", async () => {
    install();
    const { s, kv } = service({ cache: false });
    await s.overview(ARTIST);
    assert.equal(kv.get("obsidian:radar:cache:v1"), null);
  });
  it("keeps one artist's answer away from another", async () => {
    install(); answer = (_, v) => ({ data: overview({ uri: v.uri, profile: { name: v.uri.slice(-1) } }) });
    const { s } = service();
    const [a, b] = await Promise.all([s.overview("spotify:artist:x1"), s.overview("spotify:artist:x2")]);
    assert.deepEqual([a.data.name, b.data.name], ["1", "2"]);
  });
  it("merges partial pages of concerts and keeps the nearby list apart", async () => {
    install(); answer = () => ({ data: { concerts: { concerts: { items: [concert("c1"), concert("c1")] } }, nearby: { concerts: { items: [concert("c3")] }, locationName: "Kraków" } } });
    const r = await service().s.concerts(ARTIST, "A", true);
    assert.equal(r.all.length, 1);
    assert.equal(r.near.length, 1);
    assert.equal(r.place, "Kraków");
    assert.deepEqual(calls[0].vars, { artistUri: ARTIST, includeNearby: true });
  });
  it("announces changes only when notifications are on", async () => {
    install();
    for (const on of [false, true]) {
      answer = () => ({ data: overview() });
      const x = service({ notifications: on });
      await x.s.overview(ARTIST);
      answer = () => ({ data: overview({ preRelease: { ...overview().artistUnion.preRelease, releaseDate: { isoString: "2028-01-01T00:00:00Z" } } }) });
      x.clock.t += 31 * 60_000;
      await x.s.overview(ARTIST);
      assert.deepEqual(x.announced, on ? [1] : []);
    }
  });
  it("lets the user retry a failed read", async () => {
    install(); answer = () => ({ errors: [{ message: "boom" }] });
    const { s } = service();
    await assert.rejects(s.overview(ARTIST));
    answer = () => ({ data: overview() });
    s.refresh(ARTIST);
    assert.equal((await s.overview(ARTIST)).data.name, "Test Artist");
  });
});

describe("radar external sources", () => {
  const ID = "A".repeat(22);
  const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
  const fetcher = (itunesStatus = 200, hits = 1) => {
    const urls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      urls.push({ url, init });
      if (url.includes("list=search")) return reply({ query: { search: Array.from({ length: hits }, (_, i) => ({ title: `Q${i + 1}` })) } });
      if (url.includes("wbgetentities")) return reply({ entities: { Q1: { claims: { P2850: [{ mainsnak: { datavalue: { value: "123" } } }], P856: [{ mainsnak: { datavalue: { value: "javascript:x" } } }] } } } });
      return reply({ results: [{ wrapperType: "artist" }, { wrapperType: "collection", collectionId: 5, collectionName: "Name - Single", releaseDate: "2026-01-02T00:00:00Z" }] }, itunesStatus);
    }) as typeof fetch;
    return { f, urls };
  };
  it("matches identity first, sends no credentials and never a bad link", async () => {
    const { f, urls } = fetcher();
    const out = await new ExternalSources(f).load(ID, "PL", PROVIDERS);
    assert.deepEqual(out.map((r) => r.status), ["ok", "ok"]);
    assert.ok(urls.every((u) => u.init.credentials === "omit" && u.init.referrerPolicy === "no-referrer"));
    const id = out[0].data as { links: { name: string }[] };
    assert.deepEqual(id.links.map((l) => l.name), ["Apple Music"]);
    assert.equal(sameTitle("Name - Single"), sameTitle("name"));
  });
  it("uses nothing when two entries claim the artist", async () => {
    const { f, urls } = fetcher(200, 2);
    const out = await new ExternalSources(f).load(ID, "PL");
    assert.equal((out[0].data as { status: string }).status, "ambiguous");
    assert.equal(out[1].status, "skipped");
    assert.equal(urls.length, 1);
  });
  it("isolates a failing or rate-limited source", async () => {
    for (const [status, expected] of [[500, "unreachable"], [429, "limited"]] as const) {
      const out = await new ExternalSources(fetcher(status).f).load(ID, "PL");
      assert.deepEqual(out.map((r) => r.status), ["ok", expected]);
    }
  });
});
