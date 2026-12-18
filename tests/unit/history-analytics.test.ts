import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ListenTracker, type ListenEvent, type TrackInfo } from "../../src/history/tracker.ts";
import { toCSV, trackSignals } from "../../src/history/utils.ts";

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

describe("ListenTracker & History utilities", () => {
  it("excludes paused time and seek jumps from listened duration", () => {
    const out: ListenEvent[] = [];
    const tr = new ListenTracker((e) => out.push(e), () => "sess1");
    let now = 1_000_000;
    tr.start(trackA, 0, true, now);
    for (let p = 2000; p <= 10_000; p += 2000) {
      now += 2000;
      tr.progress(p, now);
    }
    tr.playState(false, 10_000, now);
    now += 60_000;
    tr.playState(true, 10_000, now);
    now += 500;
    tr.progress(60_000, now);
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

  it("marks tracks listened >=80% as completed and computes signals + safe CSV", () => {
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

    const signals = trackSignals(out);
    assert.equal(signals.get(trackA.uri)?.plays, 1);
    assert.equal(signals.get(trackA.uri)?.completed, 1);

    const csv = toCSV(out);
    assert.ok(csv.includes("'=CMD|Track A"), "CSV formula prefix neutralized");
  });
});
