import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SpotifyPlatform } from "../../src/platform/spotify.ts";
import { ClientServices } from "../../src/platform/client.ts";

const g = globalThis as any;

describe("native 3-mode Shuffle & Smart Shuffle", () => {
  let savedSpicetify: any;
  let calls: { uri: string; mode: number }[];
  let shuffleState: Map<string, number>;
  let listeners: Map<string, ((e: any) => void)[]>;
  let playerState: any;

  beforeEach(() => {
    savedSpicetify = g.Spicetify;
    calls = [];
    shuffleState = new Map([["spotify:playlist:abc", 0]]);
    listeners = new Map();
    playerState = {
      shuffle: false,
      smartShuffle: false,
      context: { uri: "spotify:playlist:abc" },
      restrictions: { canToggleShuffle: true, canToggleSmartShuffle: true },
    };
    g.Spicetify = {
      Player: {
        data: { isPaused: true, context: { uri: "spotify:playlist:abc" } },
        getShuffle: () => playerState.shuffle,
        setShuffle: (v: boolean) => { playerState.shuffle = v; playerState.smartShuffle = false; },
        getRepeat: () => 0,
        getVolume: () => 1,
        getMute: () => false,
        addEventListener() {},
        removeEventListener() {},
      },
      Platform: {
        PlayerAPI: { _state: playerState },
        ShuffleAPI: {
          getShuffle: async (uri: string) => shuffleState.get(uri) ?? 0,
          getAvailableShuffleModes: async (uri: string) => (uri === "spotify:album:123" ? [0, 1] : [0, 1, 2]),
          setShuffle: async (uri: string, mode: number) => {
            calls.push({ uri, mode });
            shuffleState.set(uri, mode);
            if (uri === playerState.context.uri) {
              playerState.shuffle = mode !== 0;
              playerState.smartShuffle = mode === 2;
            }
            for (const fn of listeners.get("update_complete") ?? []) fn({ data: { contextURI: uri, shuffleMode: mode } });
          },
          getEvents: () => ({
            addListener: (name: string, fn: (e: any) => void) => {
              const arr = listeners.get(name) ?? [];
              arr.push(fn);
              listeners.set(name, arr);
            },
            removeListener: (name: string, fn: (e: any) => void) => {
              const arr = listeners.get(name) ?? [];
              const idx = arr.indexOf(fn);
              if (idx >= 0) arr.splice(idx, 1);
            },
          }),
        },
      },
      LocalStorage: { get: () => null, set: () => {} },
    };
  });

  afterEach(() => { g.Spicetify = savedSpicetify; });

  it("reads and cycles native off -> shuffle -> smart -> off via ShuffleAPI", async () => {
    const p = new SpotifyPlatform();
    p.connect();
    try {
      assert.equal(p.snapshot().shuffleMode, "off");
      assert.equal(await p.cycleShuffleMode("spotify:playlist:abc"), "shuffle");
      assert.equal(p.snapshot().shuffleMode, "shuffle");
      assert.equal(await p.cycleShuffleMode("spotify:playlist:abc"), "smart");
      assert.equal(p.snapshot().shuffleMode, "smart");
      assert.equal(p.snapshot().smartShuffle, true);
      assert.equal(await p.cycleShuffleMode("spotify:playlist:abc"), "off");
      assert.deepEqual(calls.map((c) => c.mode), [1, 2, 0]);
    } finally {
      p.disconnect();
    }
  });

  it("skips Smart Shuffle on contexts where Spotify reports it unavailable (e.g. album)", async () => {
    const p = new SpotifyPlatform();
    const avail = await p.getAvailableShuffleModes("spotify:album:123");
    assert.deepEqual(avail, ["off", "shuffle"]);
    assert.equal(await p.cycleShuffleMode("spotify:album:123"), "shuffle");
    assert.equal(await p.cycleShuffleMode("spotify:album:123"), "off");
  });

  it("never simulates Smart Shuffle when ShuffleAPI is missing", async () => {
    delete g.Spicetify.Platform.ShuffleAPI;
    const p = new SpotifyPlatform();
    assert.equal(await p.setShuffleMode("smart", "spotify:playlist:abc"), false);
    assert.equal(await p.setShuffleMode("shuffle", "spotify:playlist:abc"), true);
    assert.equal(p.snapshot().shuffle, true);
    assert.equal(p.snapshot().smartShuffle, false);
  });

  it("resolves ShuffleAPI lazily from Platform.Registry and normalizes Liked Songs URI", async () => {
    const api = g.Spicetify.Platform.ShuffleAPI;
    delete g.Spicetify.Platform.ShuffleAPI;
    const sym = Symbol("ShuffleAPI");
    g.Spicetify.Platform.username = "testuser";
    g.Spicetify.Platform.Registry = {
      _map: new Map([[sym, {}]]),
      resolve: (s: symbol) => (s === sym ? api : null),
    };
    const p = new SpotifyPlatform();
    assert.equal(await p.setShuffleMode("smart", "spotify:collection:tracks"), true);
    assert.equal(calls.at(-1)?.uri, "spotify:user:testuser:collection");
    assert.equal(calls.at(-1)?.mode, 2);
  });
});

describe("ClientServices native download monitoring", () => {
  let savedSpicetify: any;
  let availability: Map<string, string>;
  let handlers: Map<string, ((e: any) => void)[]>;

  beforeEach(() => {
    savedSpicetify = g.Spicetify;
    availability = new Map([
      ["spotify:playlist:p1", "downloading"],
      ["spotify:track:t1", "yes"],
      ["spotify:track:t2", "downloading"],
    ]);
    handlers = new Map();
    g.Spicetify = {
      Platform: {
        initialProductState: { offline: "1" },
        OfflineAPI: {
          addDownload: async (uri: string) => { availability.set(uri, "waiting"); },
          removeDownload: async (uri: string) => { availability.set(uri, "no"); },
          getAvailabilitySync: (uri: string) => availability.get(uri) ?? "no",
          getDownloads: async () => [{ uri: "spotify:playlist:p1", name: "Mix", type: "playlist" }],
          getEvents: () => ({
            addListener: (name: string, fn: (e: any) => void) => {
              const arr = handlers.get(name) ?? [];
              arr.push(fn);
              handlers.set(name, arr);
            },
            removeListener: (name: string, fn: (e: any) => void) => {
              const arr = handlers.get(name) ?? [];
              const i = arr.indexOf(fn);
              if (i >= 0) arr.splice(i, 1);
            },
          }),
        },
      },
    };
  });

  afterEach(() => { g.Spicetify = savedSpicetify; });

  it("tracks real context progress, total progress, and single-track offline status", async () => {
    const p = new SpotifyPlatform();
    const c = new ClientServices(p);
    c.init(0);
    try {
      c.watch("spotify:playlist:p1");
      assert.equal(c.trackOffline("spotify:track:t1"), "yes");
      assert.equal(c.trackOffline("spotify:track:t2"), "downloading");
      assert.equal(c.trackOffline("spotify:track:t3"), "no");

      for (const fn of handlers.get("update_context_progress") ?? []) {
        fn({ data: { uri: "spotify:playlist:p1", progress: { syncing: true, percentage: 45.6, currentItem: 9, totalItems: 20 } } });
      }
      const cp = c.contextProgress("spotify:playlist:p1");
      assert.deepEqual(cp, { syncing: true, percentage: 46, currentItem: 9, totalItems: 20 });
      assert.equal(c.percent("spotify:playlist:p1"), 46);

      for (const fn of handlers.get("update_total_progress") ?? []) {
        fn({ data: { progress: { syncing: true, percentage: 50, currentItem: 10, totalItems: 20 } } });
      }
      const sum = c.downloadSummary();
      assert.equal(sum.percent, 50);
      assert.equal(sum.currentItem, 10);
      assert.equal(sum.totalItems, 20);
    } finally {
      c.dispose();
    }
  });
});
