import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  SpotifyPlatform,
  parseLyrics,
  parseLrc,
  parsePlainLyrics,
  parseTtml,
} from "../../src/platform/spotify.ts";
import type { Track } from "../../src/platform/track.ts";

const sampleTrack: Track = {
  uri: "spotify:track:0VjIjW4GlUZAMYd2vXMi3b",
  id: "0VjIjW4GlUZAMYd2vXMi3b",
  title: "Blinding Lights",
  artists: [{ name: "The Weeknd", uri: "spotify:artist:1Xyo4u8uXC1ZmMpatF05PJ" }],
  album: "After Hours",
  albumUri: "spotify:album:4yP0hdKOZPNshxUOjY0cZj",
  image: "",
  durationMs: 200040,
  isLocal: false,
  isEpisode: false,
};

describe("Lyrics parsers (Spotify, LRC, plain, TTML)", () => {
  it("parses LRC timestamps including multiple tags per line and sorts chronologically", () => {
    const res = parseLrc("[00:30.18]Second line\n[00:27.39][01:00.96]First and chorus\n");
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(res.provider, "lrclib");
      assert.equal(res.lines.length, 3);
      assert.equal(res.lines[0].startMs, 27390);
      assert.equal(res.lines[0].text, "First and chorus");
      assert.equal(res.lines[1].startMs, 30180);
      assert.equal(res.lines[2].startMs, 60960);
    }
  });

  it("parses plain lyrics as unsynced", () => {
    const res = parsePlainLyrics("\nLine one\nLine two\n\n", "lrclib");
    assert.equal(res.status, "unsynced");
    if (res.status === "unsynced") {
      assert.equal(res.lines.length, 2);
      assert.equal(res.lines[0].text, "Line one");
    }
  });

  it("parses lrc.red TTML word-synced lyrics with syllables and entities", () => {
    const xml = `<tt><body dur="3:21.570"><div>
      <p begin="27.395" end="28.960"><span begin="27.395" end="27.549">I</span> <span begin="27.549" end="28.960">been &amp; gone</span></p>
      <p begin="1:00.964" end="1:06.652"><span begin="1:00.964" end="1:01.221">I</span> <span begin="1:01.221" end="1:06.652">said</span></p>
    </div></body></tt>`;
    const res = parseTtml(xml, "lrc.red");
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(res.provider, "lrc.red");
      assert.equal(res.lines.length, 2);
      assert.equal(res.lines[0].startMs, 27395);
      assert.equal(res.lines[0].endMs, 28960);
      assert.equal(res.lines[0].text, "I been & gone");
      assert.equal(res.lines[0].syllables?.length, 2);
      assert.equal(res.lines[1].startMs, 60964);
    }
  });

  it("parses Spotify color-lyrics/v2 payload", () => {
    const res = parseLyrics({
      lyrics: {
        syncType: "LINE_SYNCED",
        provider: "Musixmatch",
        lines: [{ startTimeMs: "1500", words: "Hello world" }],
      },
    });
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(res.provider, "Musixmatch");
      assert.equal(res.lines[0].startMs, 1500);
    }
  });
});

describe("SpotifyPlatform.lyrics fallback chain & Spotify Connect support", () => {
  const origSpicetify = (globalThis as any).Spicetify;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    (globalThis as any).Spicetify = {
      CosmosAsync: {
        get: async () => {
          const err: any = new Error("Not Found");
          err.status = 404;
          throw err;
        },
      },
      Player: {
        data: { item: { uri: sampleTrack.uri, name: sampleTrack.title, artists: sampleTrack.artists, album: { name: sampleTrack.album }, duration: { milliseconds: sampleTrack.durationMs } } },
        getProgress: () => 0,
      },
    };
  });

  afterEach(() => {
    (globalThis as any).Spicetify = origSpicetify;
    globalThis.fetch = origFetch;
  });

  it("accepts both spotify:track:<id> URI and bare 22-char track ID (regression fix)", async () => {
    (globalThis as any).Spicetify.CosmosAsync.get = async () => ({
      lyrics: { syncType: "LINE_SYNCED", provider: "spotify", lines: [{ startTimeMs: "1000", words: "Works!" }] },
    });
    const platform = new SpotifyPlatform();
    const byId = await platform.lyrics(sampleTrack.id, sampleTrack);
    assert.equal(byId.status, "synced");
    platform.clearCaches();
    const byUri = await platform.lyrics(sampleTrack.uri, sampleTrack);
    assert.equal(byUri.status, "synced");
  });

  it("returns unavailable immediately for episodes and local tracks", async () => {
    const platform = new SpotifyPlatform();
    assert.deepEqual(await platform.lyrics("spotify:episode:1234567890123456789012"), { status: "unavailable" });
    assert.deepEqual(await platform.lyrics("spotify:local:Artist:Album:Track:180"), { status: "unavailable" });
  });

  it("falls back to LRCLIB when Spotify returns 404", async () => {
    globalThis.fetch = (async (url: string | URL) => {
      if (String(url).startsWith("https://lrclib.net/api/get")) {
        return new Response(JSON.stringify({ syncedLyrics: "[00:27.39]I been tryna call" }), { status: 200 });
      }
      return new Response("", { status: 404 });
    }) as any;

    const platform = new SpotifyPlatform();
    const res = await platform.lyrics(sampleTrack.uri, sampleTrack);
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(res.provider, "lrclib");
      assert.equal(res.lines[0].text, "I been tryna call");
    }
  });

  it("falls back to lrc.red when Spotify and LRCLIB return 404", async () => {
    globalThis.fetch = (async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith("https://lrclib.net/")) return new Response("", { status: 404 });
      if (u.startsWith("https://lrc.red/match.json")) {
        return new Response(JSON.stringify({ hits: [{ isrc: "USUG11904206", duration: 200.04 }] }), { status: 200 });
      }
      if (u.startsWith("https://lrc.red/s/USUG11904206.ttml")) {
        return new Response(`<tt><body><div><p begin="27.395" end="28.960">I been tryna call</p></div></body></tt>`, { status: 200 });
      }
      return new Response("", { status: 404 });
    }) as any;

    const platform = new SpotifyPlatform();
    const res = await platform.lyrics(sampleTrack.uri, sampleTrack);
    assert.equal(res.status, "synced");
    if (res.status === "synced") {
      assert.equal(res.provider, "lrc.red");
      assert.equal(res.lines[0].text, "I been tryna call");
    }
  });

  it("distinguishes provider errors from confirmed missing lyrics", async () => {
    (globalThis as any).Spicetify.CosmosAsync.get = async () => {
      throw new Error("Network error");
    };
    globalThis.fetch = (async () => {
      throw new Error("Offline");
    }) as any;

    const platform = new SpotifyPlatform();
    const errRes = await platform.lyrics(sampleTrack.uri, sampleTrack);
    assert.deepEqual(errRes, { status: "error" });
    // Errors must not be cached so retries work
    assert.equal(platform.lyricsCacheSize(), 0);
  });

  it("computes Spotify Connect remote progress from positionAsOfTimestamp + timestamp", () => {
    const now = Date.now();
    (globalThis as any).Spicetify.Player = {
      getProgress: () => 0,
      data: { positionAsOfTimestamp: 15_000, timestamp: now - 2000, isPaused: false, duration: 200_000 },
    };
    const platform = new SpotifyPlatform();
    const p = platform.progress();
    assert.ok(p >= 16_900 && p <= 18_500, `expected ~17000ms, got ${p}`);
  });
});
