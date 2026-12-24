import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { VideoService } from "../../src/playback/video.ts";

const g = globalThis as any;
let state: any, fire: () => void, sent: string[];
const put = (uri: string, mediaType: string, signals: string[] = []) => { state = { item: { uri, mediaType }, signals }; fire(); };

describe("video that Spotify cannot load", () => {
  let saved: any, v: VideoService, failed: number;
  beforeEach(() => {
    saved = [g.Spicetify, g.document];
    g.document = { hidden: false, querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
    sent = []; failed = 0; state = { item: { uri: "a", mediaType: "audio" }, signals: ["switch-to-video"] };
    g.Spicetify = { Platform: { PlayerAPI: { getState: () => state, getEvents: () => ({ addListener: (_: string, f: () => void) => { fire = f; }, removeListener() {} }), sendSignal: async (s: string) => { sent.push(s); } } } };
    v = new VideoService(); v.init(); v.events.on("failed", () => { failed++; });
  });
  afterEach(() => { v.dispose(); [g.Spicetify, g.document] = saved; });

  it("does not mistake the switch itself for a failure", async () => {
    const p = v.to("video"); put("a-video", "video", ["switch-to-audio"]); await p;
    assert.equal(failed, 0);
    assert.equal(v.mayAuto, true);
  });
  it("returns to the sound when the client skips right after the switch", async () => {
    const p = v.to("video"); put("a-video", "video", ["switch-to-audio"]); await p;
    put("b-video", "video", ["switch-to-audio"]);
    assert.equal(failed, 1);
    assert.deepEqual(sent, ["switch-to-video", "switch-to-audio"]);
    assert.equal(v.mayAuto, false);
    put("b", "audio");
  });
  it("leaves ordinary skipping between songs alone", () => {
    for (const u of ["b", "c", "d"]) put(u, "audio", ["switch-to-video"]);
    assert.equal(failed, 0);
  });
});
