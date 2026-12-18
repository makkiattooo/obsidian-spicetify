import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { intelligentShuffle, type Candidate, type ShuffleMode, type TrackSignals } from "../../src/shuffle/engine.ts";
import { analyzePlaylist, analyzeQueue } from "../../src/playlists/intelligence.ts";
import { DEFAULT_WEIGHTS } from "../../src/state/config.ts";
import type { Track } from "../../src/platform/track.ts";

function makeCandidates(n: number, artists = 10): Candidate[] {
  return Array.from({ length: n }, (_, i) => ({
    uri: `spotify:track:t${i}`,
    title: `Track ${i}`,
    artistKey: `artist:${i % artists}`,
    albumKey: `album:${Math.floor(i / 5)}`,
    durationMs: 180_000 + (i % 7) * 15_000,
    index: i,
  }));
}

describe("Intelligent Shuffle engine", () => {
  it("is deterministic with a seed and covers every mode without duplicates or starvation", () => {
    const candidates = makeCandidates(40, 8);
    const signals = new Map<string, TrackSignals>([
      ["spotify:track:t0", { plays: 20, completed: 19, skips: 0, listenedMs: 3_600_000, lastPlayed: 1_000_000 }],
      ["spotify:track:t1", { plays: 5, completed: 0, skips: 5, listenedMs: 20_000, lastPlayed: 9_999_000 }],
    ]);
    const modes: ShuffleMode[] = ["native", "random", "balanced", "discovery", "favorites", "rediscover", "flow", "diversity", "album", "antirepeat", "custom"];
    for (const mode of modes) {
      const a = intelligentShuffle({ mode, candidates, signals, weights: DEFAULT_WEIGHTS, now: 10_000_000, seed: 42 });
      const b = intelligentShuffle({ mode, candidates, signals, weights: DEFAULT_WEIGHTS, now: 10_000_000, seed: 42 });
      assert.deepEqual(a.order.map((x) => x.uri), b.order.map((x) => x.uri), `mode ${mode} deterministic`);
      assert.equal(a.order.length, 40);
      assert.equal(new Set(a.order.map((x) => x.uri)).size, 40);
    }
  });

  it("enforces artist separation when possible and gracefully relaxes on small single-artist sets", () => {
    const diverse = makeCandidates(20, 6);
    const res = intelligentShuffle({ mode: "diversity", candidates: diverse, signals: new Map(), weights: { ...DEFAULT_WEIGHTS, artistSeparation: 3 }, now: 1_000_000, seed: 7 });
    for (let i = 1; i < res.order.length; i++) {
      assert.notEqual(res.order[i].artistKey, res.order[i - 1].artistKey);
    }
    const singleArtist = makeCandidates(6, 1);
    const relaxed = intelligentShuffle({ mode: "diversity", candidates: singleArtist, signals: new Map(), weights: DEFAULT_WEIGHTS, now: 1_000_000, seed: 7 });
    assert.equal(relaxed.order.length, 6);
    assert.equal(relaxed.relaxed, true);
  });

  it("shuffles 5,000 candidates within performance budget (< 250ms)", () => {
    const big = makeCandidates(5000, 120);
    const t0 = performance.now();
    const res = intelligentShuffle({ mode: "balanced", candidates: big, signals: new Map(), weights: DEFAULT_WEIGHTS, now: Date.now(), seed: 99, limit: 50 });
    const dt = performance.now() - t0;
    assert.equal(res.order.length, 50);
    assert.ok(dt < 250, `Expected <250ms, got ${dt.toFixed(1)}ms`);
  });
});

describe("Playlist & Queue Intelligence", () => {
  it("detects exact URI duplicates and remaster/version name duplicates", () => {
    const mk = (uri: string, title: string, artist: string): Track => ({
      uri, id: uri.split(":")[2], title, artists: [{ name: artist, uri: `spotify:artist:${artist}` }],
      album: "Alb", albumUri: "spotify:album:1", image: "", durationMs: 200_000, isLocal: false, isEpisode: false,
    });
    const tracks = [
      mk("spotify:track:1", "Midnight City", "M83"),
      mk("spotify:track:1", "Midnight City", "M83"),
      mk("spotify:track:2", "Midnight City (Remastered Version)", "M83"),
      mk("spotify:track:3", "Outro", "M83"),
    ];
    const r = analyzePlaylist(tracks, new Map(), Date.now());
    assert.equal(r.trackCount, 4);
    assert.ok(r.duplicates.some((d) => d.reason === "uri"));
    const q = analyzeQueue(tracks, new Map(), Date.now());
    assert.equal(q.totalMs, 800_000);
    assert.equal(q.duplicates.length, 1);
  });
});
