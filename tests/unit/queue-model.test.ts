import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildQueueModel } from "../../src/queue/parse.ts";
import type { Track } from "../../src/platform/track.ts";

const tr = (uri: string, uid?: string, provider?: string, durationMs = 1000): Track => ({
  uri, uid, id: uri.split(":").pop() ?? "", title: uri, artists: [], album: "", albumUri: "", image: "", durationMs, isLocal: false, isEpisode: false, provider,
});

describe("queue model: current vs next", () => {
  it("drops the current occurrence when it leaks into nextTracks (same uid)", () => {
    const m = buildQueueModel(tr("spotify:track:a", "u1"), [tr("spotify:track:a", "u1", "context"), tr("spotify:track:b", "u2", "context")]);
    assert.equal(m.next?.uri, "spotify:track:b");
    assert.equal(m.droppedCurrent, 1);
  });
  it("drops head duplicate when uids are unavailable", () => {
    const m = buildQueueModel(tr("spotify:track:a"), [tr("spotify:track:a", undefined, "context"), tr("spotify:track:b")]);
    assert.equal(m.next?.uri, "spotify:track:b");
  });
  it("keeps a legitimately repeated track with a different uid", () => {
    const m = buildQueueModel(tr("spotify:track:a", "u1"), [tr("spotify:track:a", "u9", "queue"), tr("spotify:track:b", "u2", "context")]);
    assert.equal(m.next?.uri, "spotify:track:a");
    assert.equal(m.nextSection, "queue");
    assert.equal(m.upcoming.length, 2);
  });
  it("keeps the same track as next under repeat-one", () => {
    const m = buildQueueModel(tr("spotify:track:a"), [tr("spotify:track:a", undefined, "context")], 2);
    assert.equal(m.next?.uri, "spotify:track:a");
  });
  it("keeps a repeated URI later in the list", () => {
    const m = buildQueueModel(tr("spotify:track:a", "u1"), [tr("spotify:track:b", "u2"), tr("spotify:track:a", "u3")]);
    assert.deepEqual(m.upcoming.map((t) => t.uid), ["u2", "u3"]);
  });
  it("classifies sections and totals", () => {
    const m = buildQueueModel(tr("spotify:track:a", "u1"), [tr("spotify:track:q", "q1", "queue", 500), tr("spotify:track:c", "c1", "context", 700), tr("spotify:track:r", "r1", "autoplay", 300)]);
    assert.equal(m.queued.length, 1);
    assert.equal(m.context.length, 1);
    assert.equal(m.autoplay.length, 1);
    assert.equal(m.totalMs, 1500);
    assert.equal(m.queuedMs, 500);
  });
  it("returns a truthful empty state", () => {
    const m = buildQueueModel(tr("spotify:track:a", "u1"), []);
    assert.equal(m.next, null);
    assert.equal(m.nextSection, null);
  });
});
