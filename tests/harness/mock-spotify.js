/**
 * Recording mock of the Spicetify/Spotify surface used by src/platform/spotify.ts.
 * Nothing here can reach a real account: playback commands only change the local `state` object and are logged
 * in __mock.commands, network calls resolve from fixtures and are logged in __mock.requests.
 * URL options: ?tracks=80&library=300&latency=60&empty=1&noimg=1&long=1&history=400&cfg={...json}
 */
(() => {
  const qs = new URLSearchParams(location.search);
  const num = (k, d) => (qs.has(k) ? Number(qs.get(k)) : d);
  const EMPTY = qs.get("empty") === "1", NOIMG = qs.get("noimg") === "1", LONG = qs.get("long") === "1";
  const commands = [], requests = [], notices = [];
  const net = { latency: num("latency", 40), fail: /^\d+$/.test(qs.get("fail") ?? "") ? Number(qs.get("fail")) : qs.get("fail") }; // fail: null | 401 | 403 | 429 | 500 | "timeout" | "offline"
  const cmd = (name, ...args) => { commands.push({ name, args, at: performance.now() }); };
  const id = (p, n) => (p + String(n).padStart(4, "0") + "Aa0Bb1Cc2Dd3Ee4Ff5Gg6Hh7").slice(0, 22);
  const TITLES = ["Glass Meridian", "Night Ferry", "Salt & Signal", "Paper Satellites", "Undertow", "Copper Rain", "The Long Blue", "Halcyon Static", "Low Orbit", "Winterlight", "Ghost Notes", "Parallel Streets"];
  const ARTISTS = ["Mira Vale", "Northbound", "Kite Theory", "Olga Reyes", "Slow Comet", "Hollow Pines", "Ada & The Wires", "Juno Park"];
  const ALBUMS = ["Tidal Memory", "Rooms Without Clocks", "Signal Fires", "Afterimage", "Harbour Songs"];
  const img = (n) => (NOIMG ? "" : "https://i.scdn.co/image/ab67616d0000b273mock" + String(n).padStart(4, "0"));
  const artist = (n) => ({ type: "artist", name: ARTISTS[n % 8], uri: "spotify:artist:" + id("ar", n % 8) });
  const track = (n) => ({
    type: "track", uri: "spotify:track:" + id("tr", n), uid: "uid" + n,
    name: (LONG ? "An Extraordinarily Long Track Title That Keeps Going Well Past Any Reasonable Width (Live at the Harbour, Extended Remaster) " : "") + TITLES[n % 12] + (n >= 12 ? " " + (Math.floor(n / 12) + 1) : ""),
    artists: n % 5 === 0 ? [artist(n), artist(n + 3)] : [artist(n)],
    album: { name: ALBUMS[n % 5], uri: "spotify:album:" + id("al", n % 5), images: NOIMG ? [] : [{ url: img(n % 5), width: 300 }, { url: img(n % 5), width: 640 }] },
    duration: { milliseconds: 180000 + (n % 9) * 11000 },
  });
  const count = EMPTY ? 0 : num("tracks", 80);
  const all = Array.from({ length: Math.max(count, 0) }, (_, i) => track(i));
  const state = { index: 0, isPaused: false, position: 42000, at: performance.now(), shuffle: false, repeat: 0, volume: 0.6, muted: false, hearts: new Set(), queue: all.slice(1), device: { id: "pc", name: "This computer", isLocal: true } };
  const cur = () => all[state.index] ?? null;
  const pos = () => (state.isPaused || !cur() ? state.position : Math.min(cur().duration.milliseconds, state.position + performance.now() - state.at));
  const setPos = (ms) => { state.position = ms; state.at = performance.now(); };

  const em = () => { const m = new Map(); return { m, addListener(n, f) { (m.get(n) ?? m.set(n, new Set()).get(n)).add(f); }, removeListener(n, f) { m.get(n)?.delete(f); }, emit(n, d) { for (const f of [...(m.get(n) ?? [])]) f(d); }, count: () => [...m.values()].reduce((a, s) => a + s.size, 0) }; };
  const player = em(), papi = em(), lib = em(), pl = em(), root = em();
  // The real client shares one "is it saved?" stream: a listener without a uri breaks it for every heart on screen.
  const libAdd = lib.addListener;
  lib.addListener = (n, f, o) => { if (/^update_(item|artist_view)$/.test(n) && !o?.uri) setTimeout(() => { throw new TypeError("LibraryAPI." + n + " listener without a uri"); }); libAdd(n, f); };
  const answer = async (kind, detail, make) => {
    requests.push({ kind, detail, at: performance.now() });
    const f = net.fail;
    if (f === "timeout") return new Promise(() => {});
    await new Promise((r) => setTimeout(r, net.latency));
    if (f === "offline") throw new TypeError("Failed to fetch");
    if (typeof f === "number") throw Object.assign(new Error("HTTP " + f), { status: f, code: f });
    return make();
  };
  const entity = (n) => {
    const type = ["playlist", "album", "artist"][n % 3];
    return { type, uri: `spotify:${type}:` + id(type.slice(0, 2), n), name: (type === "artist" ? ARTISTS[n % 8] : type === "album" ? ALBUMS[n % 5] : "Playlist " + (n + 1)) + (n > 23 ? " " + n : ""), owner: { name: "Test user", displayName: "Test user" }, artists: [artist(n)], images: NOIMG ? [] : [{ url: img(n % 9) }], pinned: n < 3 };
  };
  const library = Array.from({ length: EMPTY ? 0 : num("library", 300) }, (_, i) => entity(i));

  // Radar: an upcoming release, concerts and merchandise in the shapes of a live client
  const soon = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 19) + "Z";
  const gig = (i) => ({ data: { uri: "spotify:concert:" + id("co", i), title: i === 2 ? "Harbour Festival" : ARTISTS[i % 8] + " live", festival: i === 2, startDateIsoString: soon(10 + i * 9), location: { city: ["Warsaw", "Berlin", "London"][i % 3], name: "Hall " + (i + 1), country: ["PL", "DE", "GB"][i % 3] }, artists: { items: [{ data: { profile: { name: ARTISTS[i % 8] } } }] } } });
  const goods = (i) => ({ uri: "spotify:merch:" + i, nameV2: ["Tidal Memory Vinyl LP", "Signed CD", "Tour Hoodie", "Tote Bag"][i % 4] + " " + (i + 1), description: "Harness product. ".repeat(8), price: (15 + i * 5) + ",00 " + (i % 4 === 3 ? "EUR" : "USD"), url: "https://shop.spotify.com/p/" + i, image: { sources: [{ url: img(i), width: 640 }] } });
  const rel = (i) => ({ uri: "spotify:album:" + id("al", i), name: ALBUMS[i % 5] + (i > 4 ? " (Deluxe)" : ""), type: i % 3 === 0 ? "SINGLE" : "ALBUM", date: { year: 2026 - i, month: 3, day: 4, precision: "DAY" }, tracks: { totalCount: 10 }, coverArt: { sources: [{ url: img(i), width: 300 }] } });
  const pre = () => ({ uri: "spotify:prerelease:" + id("pr", 1), releaseDate: { isoString: soon(17), precision: "MINUTE" }, preReleaseContent: { name: "The Next Record", type: "ALBUM", uri: "spotify:album:" + id("al", 9), coverArt: { sources: [{ url: img(4), width: 640 }] }, tracks: { totalCount: 6, items: all.slice(0, 6).map((t, i) => ({ track: { uri: t.uri, name: t.name, trackNumber: i + 1, duration: { totalMilliseconds: t.duration.milliseconds }, playability: { playable: i < 2 } } })) } } });
  const radarParts = (v) => EMPTY ? { goods: { concerts: { items: [] }, merch: { items: [] } }, discography: {} } : {
    uri: v.uri, preRelease: pre(), goods: { concerts: { totalCount: 14, items: [0, 1, 2].map(gig) }, merch: { items: [0, 1, 2].map(goods) } },
    discography: { latest: rel(0), albums: { totalCount: 8, items: Array.from({ length: 8 }, (_, i) => ({ releases: { items: [rel(i)] } })) } },
    relatedContent: { relatedArtists: { items: [1, 2, 3].map((i) => ({ uri: artist(i).uri, profile: { name: artist(i).name } })) } },
  };
  const radarMock = (def, v) => {
    if (def === "ArtistConcerts") return { data: { concerts: { concerts: { items: Array.from({ length: EMPTY ? 0 : 27 }, (_, i) => gig(i)) } }, ...(v.includeNearby ? { nearby: { concerts: { items: [gig(0)] }, locationName: "Warsaw" } } : {}) } };
    if (def === "albumPreRelease") return { data: { lookup: [{ data: pre() }] } };
    if (def === "queryAlbumMerch") return { data: { albumUnion: { merch: { items: [3, 4, 5].map(goods) } } } };
    if (def === "queryArtistDiscographyAll") return { data: { artistUnion: { discography: { all: { totalCount: 12, items: Array.from({ length: 12 }, (_, i) => ({ releases: { items: [rel(i)] } })) } } } } };
    if (def === "concert") return { data: { concert: { ...gig(0).data, uri: v.uri, offers: { items: [{ providerName: "Harness Tickets", url: "https://tickets.example/1", minPrice: 30, maxPrice: 60, currency: "EUR" }] } } } };
    return null;
  };

  const locHooks = new Set();
  const History = {
    location: { pathname: qs.get("route") ?? "/" },
    listen(f) { locHooks.add(f); return () => locHooks.delete(f); },
    push(p) { const [pathname, q] = (typeof p === "string" ? p : p.pathname).split("?"); History.location = { pathname, search: q ? "?" + q : (p.search ?? "") }; for (const f of [...locHooks]) f(History.location); },
    goBack() {}, goForward() {},
  };
  const fireSong = () => { papi.emit("update", {}); player.emit("songchange", { data: S.Player.data }); };
  const go = (i) => { if (!all.length) return; state.index = (i + all.length) % all.length; state.queue = all.slice(state.index + 1); setPos(0); fireSong(); };
  const pp = () => { papi.emit("update", {}); player.emit("onplaypause", {}); };

  const S = (globalThis.Spicetify = {
    Player: {
      get data() { const t = cur(); return t ? { item: t, isPaused: state.isPaused, duration: t.duration.milliseconds, context: { uri: "spotify:playlist:" + id("pl", 0) }, positionAsOfTimestamp: pos(), timestamp: Date.now() } : null; },
      addEventListener: (n, f) => player.addListener(n, f), removeEventListener: (n, f) => player.removeListener(n, f),
      getProgress: () => pos(), getDuration: () => cur()?.duration.milliseconds ?? 0, isPlaying: () => !state.isPaused,
      getShuffle: () => state.shuffle, getRepeat: () => state.repeat, getVolume: () => state.volume, getMute: () => state.muted, getHeart: () => state.hearts.has(cur()?.uri),
      togglePlay() { cmd("togglePlay"); setPos(pos()); state.isPaused = !state.isPaused; pp(); },
      pause() { cmd("pause"); setPos(pos()); state.isPaused = true; pp(); }, play() { cmd("play"); state.isPaused = false; pp(); },
      next() { cmd("next"); go(state.index + 1); }, back() { cmd("back"); go(state.index - 1); },
      seek(ms) { cmd("seek", ms); setPos(ms); }, setShuffle(v) { cmd("setShuffle", v); state.shuffle = v; papi.emit("update", {}); },
      toggleShuffle() { cmd("toggleShuffle"); state.shuffle = !state.shuffle; papi.emit("update", {}); }, setRepeat(v) { cmd("setRepeat", v); state.repeat = v; papi.emit("update", {}); },
      setVolume(v) { cmd("setVolume", v); state.volume = v; state.muted = v === 0; papi.emit("update", {}); }, toggleMute() { cmd("toggleMute"); /* clicks a button the current client does not have */ },
      toggleHeart() { cmd("toggleHeart"); const u = cur()?.uri; state.hearts.has(u) ? state.hearts.delete(u) : state.hearts.add(u); }, playUri(u) { cmd("playUri", u); },
    },
    get Queue() { return { track: cur() ? { contextTrack: cur(), provider: "context" } : null, nextTracks: state.queue.map((t, i) => ({ contextTrack: t, uid: t.uid, provider: i < 3 ? "queue" : "context" })), prevTracks: [] }; },
    async addToQueue(l) { cmd("addToQueue", l); state.queue.splice(0, 0, ...l.map((x) => all.find((t) => t.uri === x.uri)).filter(Boolean)); papi.emit("queue_update", {}); },
    async removeFromQueue(l) { cmd("removeFromQueue", l); state.queue = state.queue.filter((t) => !l.some((x) => (x.uid ? x.uid === t.uid : x.uri === t.uri))); papi.emit("queue_update", {}); },
    CosmosAsync: { get: (url) => answer("cosmos", url, () => {
      if (url.startsWith("https://api.spotify.com/")) return { code: 429, error: "", message: "Failed to fetch" }; // what the real client answers
      if (url.includes("color-lyrics")) {
        if (qs.get("lyrics") === "none") throw Object.assign(new Error("404"), { status: 404 });
        return { lyrics: { syncType: "LINE_SYNCED", provider: "mock", lines: Array.from({ length: 60 }, (_, i) => ({ startTimeMs: String(i * 3500), endTimeMs: "0", words: `Line ${i + 1} of the harness lyrics` })) } };
      }
      if (url.includes("recently-played")) return { items: all.slice(0, 20).map((t) => ({ track: t })) };
      if (url.includes("/v1/search")) { const s = decodeURIComponent(/q=([^&]*)/.exec(url)?.[1] ?? "").toLowerCase(); const m = (l) => ({ items: l.filter((x) => x.name.toLowerCase().includes(s)).slice(0, 5) }); return { tracks: m(all), albums: m(library.filter((x) => x.type === "album")), artists: m(library.filter((x) => x.type === "artist")), playlists: m(library.filter((x) => x.type === "playlist")) }; }
      if (url.includes("new-releases")) return { albums: { items: Array.from({ length: EMPTY ? 0 : 12 }, (_, i) => ({ uri: "spotify:album:" + id("nr", i), name: ALBUMS[i % 5] + " " + i, artists: [artist(i)], images: [{ url: img(i % 9) }] })) } };
      return {};
    }) },
    GraphQL: { Definitions: { queryArtistOverview: "queryArtistOverview", getTrack: "getTrack", getAlbum: "getAlbum", searchModalResults: "searchModalResults", queryWhatsNewFeed: "queryWhatsNewFeed" }, Request: (raw, v) => { const def = typeof raw === "string" ? raw : raw.name; return answer("graphql", def + " " + (v.uri ?? v.artistUri ?? v.searchTerm ?? ""), () => {
      const sources = [{ url: img(3), width: 320 }];
      const radar = radarMock(def, v, sources);
      if (radar) return radar;
      if (def === "queryArtistOverview") return { data: { artistUnion: { ...radarParts(v, sources), visuals: { avatarImage: { sources } }, stats: { monthlyListeners: 1234567, followers: 98765, worldRank: 321, topCities: { items: ["Warsaw", "Berlin", "London"].map((c, i) => ({ city: c, country: "PL", numberOfListeners: 40000 - i * 9000 })) } }, profile: { name: ARTISTS[Number(/ar(\d{4})/.exec(v.uri)?.[1] ?? 0) % 8], pinnedItem: { title: "Pick of " + v.uri.slice(-4), subtitle: "Playlist", itemV2: { data: { uri: library[0]?.uri ?? "spotify:playlist:x" } } }, externalLinks: { items: [{ name: "instagram", url: "https://instagram.com/harness" }] }, verified: true, biography: { text: "Fixture biography used by the test harness. ".repeat(6) } } } } };
      const ent = (x) => ({ data: { uri: x.uri, name: x.name, profile: { name: x.name }, artists: { items: (x.artists ?? []).map((a) => ({ profile: { name: a.name } })) }, coverArt: { sources: [{ url: img(2), width: 300 }] } } });
      if (def === "searchModalResults") { const m = (l) => ({ items: l.filter((x) => x.name.toLowerCase().includes(v.searchTerm)).slice(0, 5).map(ent) }), kind = (k) => m(library.filter((x) => x.type === k)); return { data: { searchV2: { topResultsV2: { itemsV2: [] }, tracksV2: { items: m(all).items.map((item) => ({ item })) }, albumsV2: kind("album"), artists: kind("artist"), playlists: kind("playlist") } } }; }
      if (def === "queryWhatsNewFeed") return { data: { whatsNewFeedItems: { items: Array.from({ length: EMPTY ? 0 : 12 }, (_, i) => ({ content: ent({ uri: "spotify:album:" + id("nr", i), name: ALBUMS[i % 5] + " " + i, artists: [artist(i)] }) })) } } };
      if (def === "getTrack") return { data: { trackUnion: { albumOfTrack: { coverArt: { sources } } } } };
      return { data: { albumUnion: { coverArt: { sources }, type: "ALBUM", date: { year: 2024 }, tracksV2: { totalCount: 2, items: [{ track: { duration: { totalMilliseconds: 200000 } } }, { track: { duration: { totalMilliseconds: 210000 } } }] } } } };
    }); } },
    Platform: {
      version: "mock", History, Session: { locale: "en" }, UserAPI: { _user: { uri: "spotify:user:harness" }, getUser: async () => ({ displayName: "Tester" }) },
      PlayerAPI: { _events: papi, _state: {}, async play(...a) { cmd("PlayerAPI.play", ...a); const i = all.findIndex((t) => t.uri === (a[2]?.skipTo?.uri ?? a[0]?.uri)); if (i >= 0) go(i); }, async seekTo(ms) { cmd("seekTo", ms); setPos(ms); }, async getQueue() { return { current: cur(), queued: [], nextUp: state.queue }; }, async clearQueue() { cmd("clearQueue"); state.queue = []; papi.emit("queue_update", {}); }, async reorderQueue(...a) { cmd("reorderQueue", ...a); } },
      LibraryAPI: { getEvents: () => lib, getTracks: (o) => answer("library.getTracks", o, () => ({ items: all.slice(0, o.limit), totalLength: all.length })), getContents: (o) => answer("library.getContents", o, () => { const f = { 2: "artist", 0: "album", 3: "playlist" }[o.filters?.[0]] /* ids differ between client versions: the theme must not rely on them */; const l = library.filter((x) => !f || x.type === f); return { items: l.slice(o.offset ?? 0, (o.offset ?? 0) + o.limit), totalLength: l.length }; }), contains: async (...u) => u.map(() => false) },
      PlaylistAPI: { getEvents: () => pl, getContents: (u, o) => answer("playlist.getContents", u, () => ({ items: all.slice(0, o?.limit ?? 50) })), getMetadata: async () => ({ name: "Playlist 1", owner: { displayName: "Test user" }, totalLength: all.length }) },
      RootlistAPI: { getEvents: () => root, getContents: () => answer("rootlist", "", () => ({ items: library.filter((x) => x.type === "playlist") })) },
      RecentlyPlayedAPI: { getRecentlyPlayed: (o) => answer("recentlyPlayed", o, () => ({ items: all.slice(0, o.limit) })) },
      ConnectAPI: { state: { get activeDevice() { return state.device; } } },
      ConnectDevicesAPI: { getDevices: async () => [{ id: "pc", name: "This computer", type: "computer", isActive: state.device.id === "pc", isLocal: true }, { id: "phone", name: "Phone", type: "smartphone", isActive: state.device.id === "phone" }] },
      ConnectTransferAPI: { async transferPlayback(d) { cmd("transferPlayback", d); }, async pullToLocalDevice() { cmd("pullToLocalDevice"); } },
    },
    Locale: { getLocale: () => "en" }, Config: { version: "mock" },
    LocalStorage: { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), remove: (k) => localStorage.removeItem(k) },
    showNotification: (m, e) => notices.push({ m, e }),
  });

  if (qs.has("cfg")) { let c = {}; try { c = JSON.parse(localStorage.getItem("obsidian:config:v7") || "{}"); } catch { /* fresh */ } localStorage.setItem("obsidian:config:v7", JSON.stringify({ ...c, ...JSON.parse(qs.get("cfg")) })); }
  setInterval(() => { if (cur() && !state.isPaused) player.emit("onprogress", { data: pos() }); }, 1000);

  const libEl = document.getElementById("native-library");
  for (const e of library.slice(0, 30)) { const d = document.createElement("div"); d.className = "native-row"; d.textContent = e.name; libEl.append(d); }
  document.getElementById("native-page").innerHTML = "<div class='native-row'>Native Spotify page (mock)</div>";
  document.querySelector("[data-testid=home-button]").addEventListener("click", () => History.push("/"));

  // ?member=1: playlists that really hold different tracks and accept changes
  if (qs.get("member") === "1") {
    const own = library.filter((x) => x.type === "playlist"), held = new Map([[own[0].uri, [...all]], [own[1].uri, all.slice(0, 3)]]), liked = new Set([all[1].uri]);
    own.forEach((x, i) => { x.canAdd = i !== 2; x.isPinned = i === 1; });
    // ?size=N: every other playlist holds N tracks (benchmarks)
    const of = (u) => held.get(u) ?? held.set(u, all.slice(100, 100 + num("size", 0))).get(u);
    const done = (u) => pl.emit("operation_complete", { data: { uri: u } });
    Object.assign(S.Platform.PlaylistAPI, {
      getContents: (u) => answer("playlist.getContents", u, () => ({ items: of(u).map((t, i) => ({ ...t, uid: t.uid + "-" + i })) })),
      async add(u, uris) { cmd("PlaylistAPI.add", u, uris); of(u).push(...uris.map((x) => all.find((t) => t.uri === x))); done(u); },
      async remove(u, rows) { cmd("PlaylistAPI.remove", u, rows); held.set(u, of(u).filter((t) => !rows.some((r) => r.uri === t.uri))); done(u); },
    });
    Object.assign(S.Platform.LibraryAPI, {
      contains: (...u) => answer("library.contains", u.length, () => u.map((x) => liked.has(x))),
      async add({ uris }) { cmd("LibraryAPI.add", uris); uris.forEach((u) => liked.add(u)); },
      async remove({ uris }) { cmd("LibraryAPI.remove", uris); uris.forEach((u) => liked.delete(u)); },
    });
    globalThis.__held = held;
    // the client's own saved-state service (?curation=0 = a build without it)
    if (qs.get("curation") !== "0") {
      const cur = em();
      const holds = (x) => own.filter((p) => p.canAdd && of(p.uri).some((t) => t.uri === x));
      S.Platform.CurationAPI = {
        getEvents: () => cur,
        isCurated: (...u) => answer("curation.isCurated", u.length, () => u.map((x) => liked.has(x) || holds(x).length > 0)),
        getCurationContexts: ({ curatedItemUri: a, additionalCuratedItemUris: more = [], offset = 0, limit = 50 }) => answer("curation.contexts", offset, () => ({ items: own.filter((p) => [a, ...more].some((x) => holds(x).includes(p))).slice(offset, offset + limit).map((p) => ({ uri: p.uri, name: p.name, type: "playlist", hasCuratedItems: true })) })),
      };
    }
    const members = [{ isOwner: true, permissionLevel: "CONTRIBUTOR", songsAdded: 9, user: { username: "harness", displayName: "Tester" } }, { isOwner: false, permissionLevel: "CONTRIBUTOR", songsAdded: 3, user: { username: "friend", displayName: "Friend" } }];
    let base = "BLOCKED", published = false;
    Object.assign(S.Platform.PlaylistAPI, {
      getMetadata: async () => ({ name: "Playlist 1", description: "", owner: { displayName: "Test user" }, totalLength: all.length, isOwnedBySelf: true, canEditItems: true, canEditMetadata: true, isPublished: published, permissions: { canEditMetadata: true }, images: [] }),
      async uploadImage(blob) { cmd("PlaylistAPI.uploadImage", blob.type, blob.size); return "token-1"; },
      async updateDetails(u, d) { cmd("PlaylistAPI.updateDetails", u, d); },
      async setPublishedState(u, v) { cmd("PlaylistAPI.setPublishedState", u, v); published = v; },
    });
    S.Platform.PlaylistPermissionsAPI = { getMembers: async () => ({ basePermissionLevel: base, capabilities: { canAdministratePermissions: true }, members }), async setBasePermission(u, v) { cmd("setBasePermission", u, v); base = v; }, async removeMember(u, n) { cmd("removeMember", u, n); members.splice(members.findIndex((m) => m.user.username === n), 1); }, getPermissionGrant: async () => ({ token: "abc" }) };
  }

  const offline = em();
  S.Platform.OfflineAPI = { getEvents: () => offline, getDownloads: async () => [], getAvailabilitySync: () => 0 };

  globalThis.__mock = {
    downloading: (percentage) => offline.emit("update_total_progress", { data: { progress: { syncing: percentage !== null, percentage: percentage ?? 0, currentItem: 3, totalItems: 9 } } }),
    commands, requests, notices, net, state, all,
    listeners: () => ({ player: player.count(), playerApi: papi.count(), library: lib.count(), playlist: pl.count(), rootlist: root.count(), route: locHooks.size }),
    /** Remote-side changes (as if made on the phone): events only, no command is recorded. */
    remote: {
      song: (i) => go(i), songViaUpdateOnly: (i) => { state.index = i; state.queue = all.slice(i + 1); setPos(0); papi.emit("update", {}); },
      pause: (v, viaUpdate) => { setPos(pos()); state.isPaused = v; viaUpdate ? papi.emit("update", {}) : pp(); },
      seek: (ms) => { setPos(ms); papi.emit("update", {}); player.emit("onprogress", { data: ms }); },
      mode: (p) => { Object.assign(state, p); papi.emit("update", {}); }, device: (d) => { state.device = d; papi.emit("update", {}); },
      queue: () => { state.queue = state.queue.slice(1); papi.emit("queue_update", {}); }, library: () => lib.emit("update", { list: "albums" }),
    },
  };
})();
