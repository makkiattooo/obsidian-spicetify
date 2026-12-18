import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashAccountId, isQualifiedPlay, ListenTracker, type ListenEvent, type TrackInfo } from "../../src/history/tracker.ts";
import { computeAnalytics, computeDelta, computeStreaks, previousWindow, resolveTimeRange } from "../../src/history/analytics.ts";
import { analyticsToCSV, parseImportPayloads } from "../../src/history/importExport.ts";

const sampleTrack = (id = "1", dur = 200_000): TrackInfo => ({
  uri: `spotify:track:${id}`,
  trackId: id,
  title: `Track ${id}`,
  artists: [{ name: `Artist ${id}`, uri: `spotify:artist:${id}` }],
  album: `Album ${id}`,
  albumUri: `spotify:album:${id}`,
  contextUri: "spotify:playlist:test",
  durationMs: dur,
  kind: "music",
});

describe("Listening Analytics Accuracy & Storage", () => {
  it("uses monotonic clock to resist wall-clock jumps and ignores stale sleep gaps", () => {
    const events: ListenEvent[] = [];
    const tracker = new ListenTracker((e) => events.push(e), () => "sess-1");
    tracker.setAccountHash(hashAccountId("spotify:user:alice"));

    let wall = 1_700_000_000_000;
    let mono = 10_000;
    tracker.start(sampleTrack("t1", 180_000), 0, true, wall, mono);

    // 40 seconds of normal playback (1s ticks)
    for (let i = 1; i <= 40; i++) {
      wall += 1000;
      mono += 1000;
      // Simulate a 1-hour wall clock jump at t=20s (e.g. DST/NTP)
      if (i === 20) wall += 3_600_000;
      tracker.progress(i * 1000, wall, mono);
    }

    // Simulate computer sleep for 60 seconds (gap > 15s) -> must NOT accumulate 60s
    wall += 60_000;
    mono += 60_000;
    tracker.progress(100_000, wall, mono);

    const ev = tracker.finish("trackchange", wall);
    assert.ok(ev);
    assert.equal(ev.listenedMs, 40_000);
    assert.equal(ev.qualified, true);
    assert.equal(ev.completed, false);
    assert.equal(ev.skipped, false);
    assert.notEqual(ev.accountHash, "spotify:user:alice");
  });

  it("handles repeat-one loops and duplicate start deliveries cleanly", () => {
    const events: ListenEvent[] = [];
    const tracker = new ListenTracker((e) => events.push(e), () => "sess-2");
    let t = 1_700_000_000_000;
    const tr = sampleTrack("rep", 60_000);
    tracker.start(tr, 0, true, t, t);
    // Duplicate start within 200ms should be ignored
    tracker.start(tr, 100, true, t + 200, t + 200);

    for (let s = 1; s <= 55; s++) {
      tracker.progress(s * 1000, t + s * 1000, t + s * 1000);
    }
    // Wrap around near 0 (repeat-one)
    tracker.progress(1000, t + 56_000, t + 56_000);
    assert.equal(events.length, 1);
    assert.equal(events[0].completed, true);
    assert.equal(events[0].endReason, "completed");
  });

  it("computes qualified plays, safe period deltas, streaks, and full analytics", () => {
    assert.equal(isQualifiedPlay(30_000, 200_000), true);
    assert.equal(isQualifiedPlay(15_000, 200_000), false);
    assert.equal(isQualifiedPlay(15_000, 25_000), true); // short track >= 50% & >= 10s

    // Safe zero-baseline delta
    assert.equal(computeDelta(500, 0).pct, null);
    assert.equal(computeDelta(150, 100).pct, 50);

    const streaks = computeStreaks(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"], "2026-12-18");
    assert.equal(streaks.current, 4);
    assert.equal(streaks.longest?.days, 4);

    const now = new Date(2026, 11, 18, 15, 0, 0).getTime();
    const win = resolveTimeRange("7d", now);
    const prev = previousWindow(win);
    assert.ok(prev && prev.to < win.from);

    const sampleEvents: ListenEvent[] = [
      {
        id: "e1", uri: "spotify:track:1", trackId: "1", title: "Song A", artists: [{ name: "Artist X", uri: "spotify:artist:x" }],
        album: "Album 1", albumUri: "spotify:album:1", contextUri: "", durationMs: 200_000, sessionId: "s1",
        startTs: now - 200_000, endTs: now - 10_000, listenedMs: 190_000, qualified: true, completed: true, skipped: false,
        replay: false, seeks: 0, pauses: 0, endReason: "completed", source: "observed", kind: "music", schema: 2,
      },
      {
        id: "e2", uri: "spotify:track:2", trackId: "2", title: "Song B", artists: [{ name: "Artist Y", uri: "spotify:artist:y" }],
        album: "Album 2", albumUri: "spotify:album:2", contextUri: "", durationMs: 200_000, sessionId: "s1",
        startTs: now - 10_000, endTs: now, listenedMs: 8_000, qualified: false, completed: false, skipped: true,
        replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", schema: 2,
      },
    ];

    const analytics = computeAnalytics(sampleEvents, win, { nowMs: now });
    assert.equal(analytics.overview.totalEvents, 2);
    assert.equal(analytics.overview.qualifiedPlays, 1);
    assert.equal(analytics.overview.completedPlays, 1);
    assert.equal(analytics.overview.skippedPlays, 1);
    assert.equal(analytics.topTracks[0].name, "Song A");
    const csv = analyticsToCSV(analytics);
    assert.ok(csv.includes("Song A"));
  });

  it("imports Spotify Extended & Account Data JSON while stripping sensitive PII fields", () => {
    const extended = JSON.stringify([
      {
        ts: "2026-10-01T12:00:00Z",
        ms_played: 185000,
        master_metadata_track_name: "Midnight City",
        master_metadata_album_artist_name: "M83",
        master_metadata_album_album_name: "Hurry Up, We're Dreaming",
        spotify_track_uri: "spotify:track:6GyFP1nfCDB8lbD2bG0Hq9",
        skipped: false,
        reason_end: "trackdone",
        ip_addr: "203.0.113.42",
        user_agent_decrypted: "SecretAgent/1.0",
        conn_country: "PL",
      },
      { bad: true },
    ]);

    const prev1 = parseImportPayloads([{ name: "Streaming_History_Audio_2026.json", text: extended }]);
    assert.equal(prev1.format, "spotify-extended");
    assert.equal(prev1.validEvents.length, 1);
    assert.equal(prev1.invalidCount, 1);
    const serialized = JSON.stringify(prev1.validEvents[0]);
    assert.equal(serialized.includes("203.0.113.42"), false, "IP address must never be retained");
    assert.equal(serialized.includes("SecretAgent"), false, "User agent must never be retained");

    const account = JSON.stringify([
      { endTime: "2026-10-02 14:30", artistName: "Daft Punk", trackName: "Veridis Quo", msPlayed: 120000 },
    ]);
    const prev2 = parseImportPayloads([{ name: "StreamingHistory0.json", text: account }]);
    assert.equal(prev2.format, "spotify-account");
    assert.equal(prev2.validEvents.length, 1);
    assert.equal(prev2.validEvents[0].source, "imported");
  });

  it("benchmarks analytics engine on 10,000 synthetic events within budget", () => {
    const now = Date.now();
    const synth: ListenEvent[] = [];
    for (let i = 0; i < 10_000; i++) {
      const ts = now - (i % 90) * 86_400_000;
      synth.push({
        id: `s-${i}`,
        uri: `spotify:track:${i % 400}`,
        trackId: `${i % 400}`,
        title: `Track ${i % 400}`,
        artists: [{ name: `Artist ${i % 80}`, uri: `spotify:artist:${i % 80}` }],
        album: `Album ${i % 120}`,
        albumUri: `spotify:album:${i % 120}`,
        contextUri: "",
        durationMs: 210_000,
        sessionId: `ses-${Math.floor(i / 8)}`,
        startTs: ts - 180_000,
        endTs: ts,
        listenedMs: 180_000,
        qualified: true,
        completed: true,
        skipped: false,
        replay: i % 10 === 0,
        seeks: 0,
        pauses: 0,
        endReason: "completed",
        source: "observed",
        kind: "music",
        schema: 2,
      });
    }
    const t0 = performance.now();
    const res = computeAnalytics(synth, resolveTimeRange("90d", now), { nowMs: now });
    const elapsed = performance.now() - t0;
    assert.equal(res.overview.totalEvents, 10_000);
    assert.ok(elapsed < 1000, `10k analytics took ${elapsed.toFixed(1)}ms`);
  });
});
