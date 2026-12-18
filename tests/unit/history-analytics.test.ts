import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ListenTracker, type ListenEvent, type TrackInfo } from "../../src/history/tracker.ts";
import { aggregate, resolveRange, toCSV } from "../../src/analytics/aggregate.ts";
import { convertAll, detectFormat, dropOverlaps } from "../../src/analytics/importer.ts";

const trackA: TrackInfo = {
  uri: "spotify:track:aaa1112223334445556667",
  trackId: "aaa1112223334445556667",
  title: "=CMD|Track A",
  artists: [{ name: "Artist One", uri: "spotify:artist:1" }],
  album: "Album One",
  albumUri: "spotify:album:1",
  contextUri: "spotify:playlist:1",
  durationMs: 100_000,
  kind: "music",
};

describe("ListenTracker", () => {
  it("excludes paused time and seek jumps from listened duration", () => {
    const out: ListenEvent[] = [];
    const tr = new ListenTracker((e) => out.push(e), () => "sess1");
    let now = 1_000_000;
    tr.start(trackA, 0, true, now);
    // 10s of normal playback in 2s ticks
    for (let p = 2000; p <= 10_000; p += 2000) {
      now += 2000;
      tr.progress(p, now);
    }
    // Pause for 60s
    tr.playState(false, 10_000, now);
    now += 60_000;
    tr.playState(true, 10_000, now);
    // Seek forward by 50s (must NOT add to listenedMs)
    now += 500;
    tr.progress(60_000, now);
    // Play 2s more
    now += 2000;
    tr.progress(62_000, now);
    const ev = tr.finish("trackchange", now);
    assert.ok(ev);
    assert.equal(ev.listenedMs, 12_000);
    assert.equal(ev.pauses, 1);
    assert.ok(ev.seeks >= 1);
    assert.equal(ev.completed, false);
    assert.equal(ev.skipped, true);
  });

  it("marks tracks listened >=80% as completed", () => {
    const out: ListenEvent[] = [];
    const tr = new ListenTracker((e) => out.push(e), () => "sess2");
    let now = 2_000_000;
    tr.start(trackA, 0, true, now);
    for (let p = 2000; p <= 84_000; p += 2000) {
      now += 2000;
      tr.progress(p, now);
    }
    const ev = tr.finish("trackchange", now);
    assert.ok(ev);
    assert.equal(ev.completed, true);
    assert.equal(ev.skipped, false);
  });
});

describe("Analytics aggregation & CSV safety", () => {
  it("computes accurate totals, diversity, and neutralizes CSV formula injection", () => {
    const now = Date.UTC(2026, 5, 15, 14, 0, 0);
    const events: ListenEvent[] = [
      { id: "1", uri: trackA.uri, trackId: trackA.trackId, title: trackA.title, artists: trackA.artists, album: "A", albumUri: "a", contextUri: "", durationMs: 100_000, sessionId: "s1", startTs: now - 100_000, endTs: now, listenedMs: 90_000, completed: true, skipped: false, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", schema: 1 },
      { id: "2", uri: "spotify:track:b", trackId: "b", title: "Track B", artists: [{ name: "Artist Two", uri: "spotify:artist:2" }], album: "B", albumUri: "b", contextUri: "", durationMs: 100_000, sessionId: "s1", startTs: now - 200_000, endTs: now - 100_000, listenedMs: 90_000, completed: true, skipped: false, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "imported", kind: "music", schema: 1 },
    ];
    const agg = aggregate(events);
    assert.equal(agg.totalMs, 180_000);
    assert.equal(agg.uniqueArtists, 2);
    assert.equal(agg.completionRate, 1);
    assert.ok(agg.diversity > 0.99);
    assert.equal(agg.observedEvents, 1);
    assert.equal(agg.importedEvents, 1);
    assert.ok(resolveRange("7d", now).from < now);

    const csv = toCSV(events);
    assert.ok(csv.includes("'=CMD|Track A"), "Formula prefix should be neutralized");
  });
});

describe("Spotify History Importer", () => {
  it("validates Extended & Basic formats, deduplicates overlaps, and handles 20k records quickly", async () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);
    const ext = [
      { ts: "2026-05-01T10:00:00Z", ms_played: 180000, master_metadata_track_name: "Song 1", master_metadata_album_artist_name: "Art 1", master_metadata_album_album_name: "Alb 1", spotify_track_uri: "spotify:track:1111111111111111111111", reason_end: "trackdone" },
      { ts: "2026-05-01T10:00:00Z", ms_played: 180000, master_metadata_track_name: "Song 1", master_metadata_album_artist_name: "Art 1", master_metadata_album_album_name: "Alb 1", spotify_track_uri: "spotify:track:1111111111111111111111", reason_end: "trackdone" }, // dupe
      { ts: "bad-date", ms_played: 1000, master_metadata_track_name: "Bad", master_metadata_album_artist_name: "X" },
      { ts: "2026-05-01T11:00:00Z", ms_played: 50000, episode_name: "Pod Ep", spotify_episode_uri: "spotify:episode:123" },
    ];
    assert.equal(detectFormat(ext), "extended");
    const res = await convertAll(ext, "extended", { now });
    assert.equal(res.stats.valid, 1);
    assert.equal(res.stats.duplicatesInFile, 1);
    assert.equal(res.stats.invalid, 1);
    assert.equal(res.stats.skippedNonMusic, 1);

    const observed = [{ ...res.events[0], id: "obs1", source: "observed" as const, endTs: res.events[0].endTs + 15_000 }];
    const { kept, overlaps } = dropOverlaps(res.events, observed);
    assert.equal(kept.length, 0);
    assert.equal(overlaps, 1);

    const basic = [{ endTime: "2025-12-01 18:30", artistName: "Art", trackName: "Trk", msPlayed: 65000 }];
    assert.equal(detectFormat(basic), "basic");
    const br = await convertAll(basic, "basic", { now });
    assert.equal(br.stats.valid, 1);

    // Performance: 20,000 records
    const big = Array.from({ length: 20_000 }, (_, i) => ({
      ts: new Date(now - (i + 1) * 60_000).toISOString(),
      ms_played: 120_000,
      master_metadata_track_name: `T${i % 500}`,
      master_metadata_album_artist_name: `A${i % 50}`,
      master_metadata_album_album_name: `Al${i % 80}`,
      spotify_track_uri: `spotify:track:${String(i % 500).padStart(22, "0")}`,
    }));
    const t0 = performance.now();
    const bigRes = await convertAll(big, "extended", { now, chunk: 5000, yieldFn: async () => {} });
    const dt = performance.now() - t0;
    assert.equal(bigRes.stats.valid, 20_000);
    assert.ok(dt < 1000, `Expected 20k import < 1000ms, got ${dt.toFixed(1)}ms`);
  });

  it("supports AbortSignal cancellation", async () => {
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(() => convertAll([{ ts: "2026-01-01T00:00:00Z", ms_played: 1000, master_metadata_track_name: "A", master_metadata_album_artist_name: "B" }], "extended", { now: Date.now(), signal: ac.signal }));
  });
});
