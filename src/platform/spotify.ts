/**
 * Single adapter for every Spotify/Spicetify interface Obsidian uses.
 * No other module touches `Spicetify` directly. Every method checks the
 * capability first and fails soft (returns null/false) instead of throwing.
 */
import { Emitter, type Disposer } from "../core/lifecycle.ts";
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { normalizeTrack, trackId, type Track } from "./track.ts";
import { q, type SelectorKey } from "./selectors.ts";
import { buildQueueModel, type QueueModel } from "../queue/parse.ts";

const S = (): any => (globalThis as any).Spicetify;
/** Spicetify getters (Player.data, Queue.track, getVolume...) throw while Spotify is still booting. */
const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export type RepeatMode = 0 | 1 | 2;

export interface PlayerSnapshot {
  track: Track | null;
  isPaused: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  heart: boolean | null;
  contextUri: string;
}

/** Spotify biographies arrive HTML-escaped ("R&amp;B"). Decode the common entities as text (never through innerHTML). */
export function decodeEntities(v: string): string {
  const map: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return v.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return map[e.toLowerCase()] ?? m;
  });
}

export interface ArtistInfo {
  monthlyListeners: number | null;
  followers: number | null;
  bio: string | null;
  verified: boolean;
}
export interface AlbumInfo {
  type: string;
  year: number | null;
  tracks: number | null;
  durationMs: number | null;
}

export interface QueueSnapshot {
  current: Track | null;
  next: Track[];
  prev: Track[];
  model: QueueModel;
}

export interface LyricLine {
  startMs: number;
  endMs: number | null;
  text: string;
  syllables: { startMs: number; text: string }[] | null;
}

export type LyricsResult =
  | { status: "synced" | "unsynced"; lines: LyricLine[]; provider: string }
  | { status: "none" | "error" | "unavailable" };

type PlatformEvents = {
  song: PlayerSnapshot;
  playpause: PlayerSnapshot;
  progress: number;
  route: string;
  queue: QueueSnapshot;
  /** Library / playlist / rootlist changed (liked songs, saved albums, playlist edits). Coalesced. */
  library: void;
  online: boolean;
};

export interface Capabilities {
  player: boolean;
  queueRead: boolean;
  queueAdd: boolean;
  queueRemove: boolean;
  queueClear: boolean;
  queueReorder: boolean;
  history: boolean;
  lyrics: boolean;
  playlistRead: boolean;
  libraryRead: boolean;
  libraryContains: boolean;
  topbarButton: boolean;
  heart: boolean;
  playUri: boolean;
  locale: boolean;
}

export class SpotifyPlatform {
  readonly events = new Emitter<PlatformEvents>();
  private unsubs: Disposer[] = [];
  private lyricsCache = new Map<string, LyricsResult>();
  private lyricsReq = new Map<string, Promise<LyricsResult>>();
  private lastQueueSig = "";
  private lastTrackUri = "";

  static isReady(): boolean {
    const s = S();
    return !!(s?.Player?.addEventListener && s?.Platform && s?.LocalStorage);
  }

  capabilities(): Capabilities {
    const s = S();
    const P = s?.Platform;
    return {
      player: !!s?.Player?.togglePlay,
      queueRead: !!s?.Queue || !!P?.PlayerAPI?.getQueue,
      queueAdd: typeof s?.addToQueue === "function",
      queueRemove: typeof s?.removeFromQueue === "function",
      queueClear: typeof P?.PlayerAPI?.clearQueue === "function",
      queueReorder: typeof P?.PlayerAPI?.reorderQueue === "function",
      history: typeof P?.History?.listen === "function",
      lyrics: typeof s?.CosmosAsync?.get === "function",
      playlistRead: typeof P?.PlaylistAPI?.getContents === "function",
      libraryRead: typeof P?.LibraryAPI?.getTracks === "function",
      libraryContains: typeof P?.LibraryAPI?.contains === "function",
      topbarButton: typeof s?.Topbar?.Button === "function",
      heart: typeof s?.Player?.toggleHeart === "function",
      playUri: typeof P?.PlayerAPI?.play === "function" || typeof s?.Player?.playUri === "function",
      locale: typeof s?.Locale?.getLocale === "function",
    };
  }

  /** Subscribes to native events once. Safe to call repeatedly. */
  connect(): void {
    if (this.unsubs.length) return;
    const s = S();
    const P = s?.Player;
    if (P?.addEventListener) {
      const song = () => {
        this.lastQueueSig = "";
        const snap = this.snapshot();
        this.lastTrackUri = snap.track?.uri ?? "";
        this.prefetchArtists();
        this.events.emit("song", snap);
        this.refreshQueue();
      };
      const pp = () => this.events.emit("playpause", this.snapshot());
      const prog = (e: any) => this.events.emit("progress", Number(e?.data) || this.progress());
      P.addEventListener("songchange", song);
      P.addEventListener("onplaypause", pp);
      P.addEventListener("onprogress", prog);
      this.unsubs.push(() => {
        P.removeEventListener?.("songchange", song);
        P.removeEventListener?.("onplaypause", pp);
        P.removeEventListener?.("onprogress", prog);
      });
    }
    this.hookLate();
    // Spotify exposes Platform.History / PlayerAPI._events slightly after the Player API at startup;
    // retry (bounded) instead of silently never subscribing (route changes then never closed workspaces).
    if (!this.historyHooked || !this.queueHooked || !this.libHooked) {
      let tries = 0;
      const id = setInterval(() => {
        this.hookLate();
        if ((this.historyHooked && this.queueHooked && this.libHooked) || ++tries >= 60) clearInterval(id);
      }, 500);
      this.unsubs.push(() => clearInterval(id));
    }
  }

  private historyHooked = false;
  private queueHooked = false;
  private libHooked = false;
  private hookLibrary(): void {
    const P = S()?.Platform;
    if (this.libHooked || !P?.LibraryAPI?.getEvents) return;
    // Event names verified against the running client: LibraryAPI "update_item" / "operation_complete",
    // PlaylistAPI and RootlistAPI "operation_complete".
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; this.events.emit("library", undefined); }, 400);
    };
    const subs: [any, string][] = [
      [P.LibraryAPI.getEvents?.(), "update_item"],
      [P.LibraryAPI.getEvents?.(), "operation_complete"],
      [P.PlaylistAPI?.getEvents?.(), "operation_complete"],
      [P.RootlistAPI?.getEvents?.(), "operation_complete"],
    ];
    let ok = 0;
    for (const [em, name] of subs) {
      if (typeof em?.addListener !== "function") continue;
      try {
        em.addListener(name, bump);
        ok++;
        this.unsubs.push(() => { try { em.removeListener?.(name, bump); } catch { /* gone */ } });
      } catch { /* unsupported in this build */ }
    }
    if (ok) {
      this.libHooked = true;
      this.unsubs.push(() => { if (timer) clearTimeout(timer); });
    }
    if (typeof window !== "undefined") {
      const on = () => this.events.emit("online", true), off = () => this.events.emit("online", false);
      window.addEventListener("online", on);
      window.addEventListener("offline", off);
      this.unsubs.push(() => { window.removeEventListener("online", on); window.removeEventListener("offline", off); });
    }
  }
  private hookLate(): void {
    this.hookLibrary();
    const s = S();
    const H = s?.Platform?.History;
    if (!this.historyHooked && typeof H?.listen === "function") {
      const un = H.listen((loc: any) => this.events.emit("route", String(loc?.pathname ?? "")));
      this.historyHooked = true;
      if (typeof un === "function") this.unsubs.push(un);
    }
    // Queue change notifications: PlayerAPI event emitter where present.
    const ev = s?.Platform?.PlayerAPI?._events;
    if (!this.queueHooked && typeof ev?.addListener === "function") {
      this.queueHooked = true;
      // Queue/shuffle/repeat/context changes all arrive here; coalesce bursts, signature-dedupe emits.
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onUpd = () => {
        // Spotify Connect remote track changes can arrive on PlayerAPI "update" before/without "songchange".
        const snap = this.snapshot();
        const uri = snap.track?.uri ?? "";
        if (uri && uri !== this.lastTrackUri) {
          this.lastTrackUri = uri;
          this.lastQueueSig = "";
          this.prefetchArtists();
          this.events.emit("song", snap);
        }
        if (timer) return;
        timer = setTimeout(() => { timer = null; this.refreshQueue(); }, 120);
      };
      try {
        ev.addListener("queue_update", onUpd);
        ev.addListener("update", onUpd);
        this.unsubs.push(() => {
          if (timer) clearTimeout(timer);
          ev.removeListener?.("queue_update", onUpd);
          ev.removeListener?.("update", onUpd);
        });
      } catch {
        /* not supported in this client build */
      }
    }
  }

  disconnect(): void {
    this.historyHooked = false;
    this.queueHooked = false;
    this.libHooked = false;
    for (const u of this.unsubs.splice(0)) {
      try {
        u();
      } catch {
        /* ignore */
      }
    }
  }

  /* ---------------- player ---------------- */
  snapshot(): PlayerSnapshot {
    const s = S();
    const P = s?.Player;
    const data = safe(() => P?.data, undefined) ?? {};
    const apiState = safe(() => s?.Platform?.PlayerAPI?._state, undefined) ?? {};
    const rawTrack = data.item ?? data.track ?? safe(() => s?.Queue?.track, undefined) ?? apiState.item;
    return {
      track: normalizeTrack(rawTrack),
      isPaused: data.isPaused ?? safe(() => (P?.isPlaying ? !P.isPlaying() : true), true),
      shuffle: safe(() => !!P?.getShuffle?.(), false),
      repeat: safe(() => (Number(P?.getRepeat?.()) || 0) as RepeatMode, 0 as RepeatMode),
      volume: safe(() => Number(P?.getVolume?.() ?? 1), 1),
      muted: safe(() => !!P?.getMute?.(), false),
      heart: safe(() => (typeof P?.getHeart === "function" ? !!P.getHeart() : null), null),
      contextUri: String(data.context?.uri ?? data.context_uri ?? apiState.context?.uri ?? ""),
    };
  }
  progress(): number {
    const direct = safe(() => Number(S()?.Player?.getProgress?.()) || 0, 0);
    if (direct > 0) return direct;
    // Spotify Connect remote playback can report position via positionAsOfTimestamp + timestamp.
    return safe(() => {
      const data = S()?.Player?.data ?? S()?.Platform?.PlayerAPI?._state;
      const base = Number(data?.positionAsOfTimestamp);
      if (!Number.isFinite(base) || base < 0) return 0;
      if (data?.isPaused) return base;
      const ts = Number(data?.timestamp);
      const elapsed = Number.isFinite(ts) && ts > 0 ? Math.max(0, Date.now() - ts) : 0;
      const dur = Number(data?.duration) || 0;
      return dur > 0 ? Math.min(dur, base + elapsed) : base + elapsed;
    }, 0);
  }
  /**
   * Playback duration, from the SAME field the native bottom bar renders (Player.data.duration, the stream length).
   * `item.duration` is the catalogue length and can differ by several seconds (e.g. 3:20 vs 3:14); mixing the two made
   * Home and the native player disagree. getDuration() is only a fallback while data is not populated yet.
   */
  duration(): number {
    const P = S()?.Player;
    const d = safe(() => Number(P?.data?.duration), 0);
    return d > 0 ? d : safe(() => Number(P?.getDuration?.()) || 0, 0);
  }
  togglePlay(): void {
    safe(() => S()?.Player?.togglePlay?.(), undefined);
  }
  pause(): void {
    const P = S()?.Player;
    if (P?.pause) P.pause();
    else if (P?.data && !P.data.isPaused) P.togglePlay?.();
  }
  play(uri: string): void {
    const s = S();
    if (!uri) return;
    safe(() => {
      if (typeof s?.Platform?.PlayerAPI?.play === "function") {
        s.Platform.PlayerAPI.play({ uri }, {});
      } else if (typeof s?.Player?.playUri === "function") {
        s.Player.playUri(uri);
      }
    }, undefined);
  }
  async transferDevice(deviceId: string): Promise<boolean> {
    const s = S();
    try {
      if (typeof s?.Platform?.ConnectTransferAPI?.transferPlayback === "function") {
        await s.Platform.ConnectTransferAPI.transferPlayback(deviceId, undefined);
        return true;
      }
      if (typeof s?.Platform?.ConnectAPI?.transferToDevice === "function") {
        await s.Platform.ConnectAPI.transferToDevice(deviceId);
        return true;
      }
    } catch {
      /* fail soft */
    }
    return false;
  }
  next(): void {
    safe(() => S()?.Player?.next?.(), undefined);
  }
  prev(): void {
    safe(() => S()?.Player?.back?.(), undefined);
  }
  seek(ms: number): void {
    const P = S()?.Player;
    const d = this.duration();
    // Player.seek treats values <= 1 as a fraction; pass ms >= 2 to avoid ambiguity.
    const clamped = Math.max(0, Math.min(d || ms, ms));
    if (S()?.Platform?.PlayerAPI?.seekTo) S().Platform.PlayerAPI.seekTo(clamped);
    else P?.seek?.(clamped <= 1 ? 0 : clamped);
  }
  setShuffle(v: boolean): void {
    safe(() => S()?.Player?.setShuffle?.(v), undefined);
  }
  toggleShuffle(): void {
    safe(() => S()?.Player?.toggleShuffle?.(), undefined);
  }
  cycleRepeat(): void {
    const cur = safe(() => Number(S()?.Player?.getRepeat?.()) || 0, 0) as RepeatMode;
    safe(() => S()?.Player?.setRepeat?.(((cur + 1) % 3) as RepeatMode), undefined);
  }
  setVolume(v: number): void {
    safe(() => S()?.Player?.setVolume?.(Math.max(0, Math.min(1, v))), undefined);
  }
  toggleMute(): void {
    safe(() => S()?.Player?.toggleMute?.(), undefined);
  }
  toggleHeart(): void {
    safe(() => S()?.Player?.toggleHeart?.(), undefined);
  }

  /** Plays a track inside its context so Spotify keeps continuing the context natively. */
  async playInContext(contextUri: string, trackUri: string): Promise<boolean> {
    const P = S()?.Platform?.PlayerAPI;
    try {
      if (P?.play) {
        await P.play({ uri: contextUri }, {}, { skipTo: { uri: trackUri } });
        return true;
      }
      await S()?.Player?.playUri?.(trackUri);
      return true;
    } catch (e) {
      console.warn("[Obsidian] playInContext failed", e);
      return false;
    }
  }

  /* ---------------- Spotify Connect (real devices; the native popover cannot be anchored to our hidden bar) ---------------- */
  /** Devices from Platform.ConnectDevicesAPI (name, type, active, enabled). Empty when the API is unavailable. */
  /**
   * The Spotify Connect device that is actually playing right now. `local` is false when playback runs on another
   * device (phone, speaker, other PC) and this client only mirrors/controls it. null = unknown (capability missing).
   */
  connectDevice(): { id: string; name: string; local: boolean } | null {
    try {
      const d = S()?.Platform?.ConnectAPI?.state?.activeDevice;
      if (!d || typeof d !== "object") return null;
      const id = String(d.connectStateId || d.id || "");
      if (!id) return null;
      return { id, name: sanitizeText(d.name ?? "", 80) || "—", local: !!d.isLocal };
    } catch {
      return null;
    }
  }

  async connectDevices(): Promise<{ id: string; name: string; type: string; active: boolean; local: boolean; disabled: boolean }[]> {
    const D = S()?.Platform?.ConnectDevicesAPI;
    if (typeof D?.getDevices !== "function") return [];
    try {
      const list: any[] = (await D.getDevices()) ?? [];
      return list.map((d) => ({
        id: String(d.connectStateId || d.id || ""),
        name: sanitizeText(d.name ?? "", 80) || "—",
        type: String(d.type ?? "").toLowerCase(),
        active: !!d.isActive,
        local: !!d.isLocal,
        disabled: !!d.isDisabled,
      })).filter((d) => d.id);
    } catch (e) {
      console.warn("[Obsidian] getDevices failed", e);
      return [];
    }
  }

  /** Moves playback to a device (this computer: pull; others: Connect transfer). Returns false on failure. */
  async connectTransfer(dev: { id: string; local: boolean; active: boolean }): Promise<boolean> {
    const T = S()?.Platform?.ConnectTransferAPI;
    if (dev.active) return true;
    try {
      if (dev.local && typeof T?.pullToLocalDevice === "function") await T.pullToLocalDevice(undefined, 0);
      else if (typeof T?.transferPlayback === "function") await T.transferPlayback(dev.id, undefined);
      else return false;
      return true;
    } catch (e) {
      console.warn("[Obsidian] transfer failed", e);
      return false;
    }
  }

  /* ---------------- artist metadata ---------------- */
  private artistCache = new Map<string, Promise<string>>();
  /** Real artist portrait via Spicetify.GraphQL (queryArtistOverview, the client's own session). Bounded cache. */
  artistImage(uri: string): Promise<string> {
    const id = trackId(uri);
    const hit = this.artistCache.get(id);
    if (hit) return hit;
    const stored = this.storedArtistImages()[id];
    if (stored) {
      const ready = Promise.resolve(stored);
      this.artistCache.set(id, ready);
      return ready;
    }
    const G = S()?.GraphQL;
    const p: Promise<string> = !id || typeof G?.Request !== "function" || !G?.Definitions?.queryArtistOverview
      ? Promise.resolve("")
      : Promise.resolve(G.Request(G.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true }))
          .then((r: any) => {
            const src: any[] = r?.data?.artistUnion?.visuals?.avatarImage?.sources ?? [];
            const pick = [...src].sort((x, y) => (x?.width ?? 0) - (y?.width ?? 0)).find((i) => (i?.width ?? 0) >= 160) ?? src[0];
            const url = safeImageUrl(pick?.url ?? "");
            if (url) this.rememberArtistImage(id, url);
            return url;
          })
          .catch(() => "");
    if (this.artistCache.size > 80) this.artistCache.delete(this.artistCache.keys().next().value as string);
    this.artistCache.set(id, p);
    return p;
  }

  private userNameCache: Promise<string> | null = null;
  /** Spotify display name of the signed-in user (for the Home greeting). Empty string when unavailable; never guessed. */
  userName(): Promise<string> {
    if (this.userNameCache) return this.userNameCache;
    const api = S()?.Platform?.UserAPI;
    this.userNameCache = Promise.resolve()
      .then(() => (typeof api?.getUser === "function" ? api.getUser() : null))
      .then((u: any) => sanitizeText(String(u?.displayName ?? u?.display_name ?? ""), 60))
      .catch(() => "");
    return this.userNameCache;
  }

  private coverCache = new Map<string, Promise<string>>();
  /** HTTP 429 handling: after a rate-limit answer every remote lookup pauses (exponential backoff 30 s … 10 min). */
  private cooldownUntil = 0;
  private cooldownStep = 0;
  private rateLimited(res: any): boolean {
    const hit = res?.code === 429 || res?.status === 429 || /\b429\b/.test(String(res?.message ?? res?.errors?.[0]?.message ?? ""));
    if (hit) {
      this.cooldownStep = Math.min(this.cooldownStep + 1, 5);
      this.cooldownUntil = Date.now() + Math.min(600_000, 15_000 * 2 ** this.cooldownStep);
    }
    return hit;
  }
  private coolingDown(): boolean {
    return Date.now() < this.cooldownUntil;
  }
  /** Cover art through Spotify's own GraphQL session (the v1 REST endpoint rejects the desktop client). Bounded cache; "" when unavailable. */
  private cover(uri: string, def: "getTrack" | "getAlbum"): Promise<string> {
    const hit = this.coverCache.get(uri);
    if (hit) return hit;
    if (this.coolingDown()) return Promise.resolve(""); // not cached: asked again after the cooldown
    const G = S()?.GraphQL;
    const vars = def === "getTrack" ? { uri } : { uri, locale: "", offset: 0, limit: 1 };
    const p: Promise<string> = !uri || typeof G?.Request !== "function" || !G?.Definitions?.[def]
      ? Promise.resolve("")
      : Promise.resolve(G.Request(G.Definitions[def], vars))
          .then((r: any) => {
            if (this.rateLimited(r)) { this.coverCache.delete(uri); return ""; }
            this.cooldownStep = 0;
            const src: any[] = (def === "getTrack" ? r?.data?.trackUnion?.albumOfTrack?.coverArt?.sources : r?.data?.albumUnion?.coverArt?.sources) ?? [];
            const pick = [...src].sort((x, y) => (x?.width ?? 0) - (y?.width ?? 0)).find((i) => (i?.width ?? 0) >= 160) ?? src[0];
            return safeImageUrl(pick?.url ?? "");
          })
          .catch(() => "");
    if (this.coverCache.size > 300) this.coverCache.delete(this.coverCache.keys().next().value as string);
    this.coverCache.set(uri, p);
    return p;
  }
  trackImage(uri: string): Promise<string> { return /^spotify:track:/.test(uri) ? this.cover(uri, "getTrack") : Promise.resolve(""); }
  albumImage(uri: string): Promise<string> { return /^spotify:album:/.test(uri) ? this.cover(uri, "getAlbum") : Promise.resolve(""); }

  private artistInfoCache = new Map<string, Promise<ArtistInfo | null>>();
  /** Real artist metadata from Spotify's own GraphQL (monthly listeners, followers, bio). Nothing is invented: missing fields stay null. */
  artistInfo(uri: string): Promise<ArtistInfo | null> {
    const hit = this.artistInfoCache.get(uri);
    if (hit) return hit;
    const G = S()?.GraphQL;
    const p: Promise<ArtistInfo | null> = typeof G?.Request !== "function" || !G?.Definitions?.queryArtistOverview
      ? Promise.resolve(null)
      : Promise.resolve(G.Request(G.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true }))
          .then((r: any) => {
            const a = r?.data?.artistUnion;
            if (!a) return null;
            const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
            const bio = typeof a.profile?.biography?.text === "string" ? sanitizeText(decodeEntities(a.profile.biography.text.replace(/<[^>]+>/g, "")), 1200) : "";
            return { monthlyListeners: n(a.stats?.monthlyListeners), followers: n(a.stats?.followers), bio: bio || null, verified: a.profile?.verified === true };
          })
          .catch(() => null);
    if (this.artistInfoCache.size > 60) this.artistInfoCache.delete(this.artistInfoCache.keys().next().value as string);
    this.artistInfoCache.set(uri, p);
    return p;
  }

  private albumInfoCache = new Map<string, Promise<AlbumInfo | null>>();
  /** Album facts (year, type, track count, total duration of the first 50 tracks' sum when complete). */
  albumInfo(uri: string): Promise<AlbumInfo | null> {
    const hit = this.albumInfoCache.get(uri);
    if (hit) return hit;
    const G = S()?.GraphQL;
    const p: Promise<AlbumInfo | null> = typeof G?.Request !== "function" || !G?.Definitions?.getAlbum
      ? Promise.resolve(null)
      : Promise.resolve(G.Request(G.Definitions.getAlbum, { uri, locale: "", offset: 0, limit: 50 }))
          .then((r: any) => {
            const a = r?.data?.albumUnion;
            if (!a) return null;
            const total = Number(a.tracksV2?.totalCount) || 0;
            const items: any[] = a.tracksV2?.items ?? [];
            const ms = items.reduce((n, i) => n + (Number(i?.track?.duration?.totalMilliseconds) || 0), 0);
            const iso = String(a.date?.isoString ?? "");
            const year = Number(a.date?.year) || Number(iso.slice(0, 4)) || null;
            return { type: String(a.type ?? "").toUpperCase(), year, tracks: total || null, durationMs: items.length === total && ms > 0 ? ms : null };
          })
          .catch(() => null);
    if (this.albumInfoCache.size > 60) this.albumInfoCache.delete(this.albumInfoCache.keys().next().value as string);
    this.albumInfoCache.set(uri, p);
    return p;
  }

  private storedArtistImages(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem("obsidian:artist-img") || "{}") || {};
    } catch {
      return {};
    }
  }
  /** Persist image URLs (not tokens) so portraits show instantly next time; bounded to 200 entries. */
  private rememberArtistImage(id: string, url: string): void {
    try {
      const all = this.storedArtistImages();
      all[id] = url;
      const keys = Object.keys(all);
      for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k];
      localStorage.setItem("obsidian:artist-img", JSON.stringify(all));
    } catch {
      /* storage unavailable */
    }
  }
  /** Warm the cache for the current track's artists so the Playback Center never waits on the network. */
  prefetchArtists(): void {
    for (const a of this.snapshot().track?.artists ?? []) if (a.uri) void this.artistImage(a.uri);
  }

  /* ---------------- queue ---------------- */
  queue(): QueueSnapshot {
    const s = S();
    const Q = safe(() => s?.Queue, undefined);
    const map = (arr: any[]) => (Array.isArray(arr) ? arr : []).filter((x) => !x?.removed?.length && !x?.blocked?.length).map(normalizeTrack).filter((t): t is Track => !!t && !t.uri.startsWith("spotify:delimiter"));
    if (Q) {
      return this.finishQueue(normalizeTrack(safe(() => Q.track, undefined)) ?? this.snapshot().track, map(safe(() => Q.nextTracks, [])), map(safe(() => Q.prevTracks, [])));
    }
    return this.finishQueue(this.snapshot().track, [], []);
  }

  /** Strips the current occurrence from the upcoming list and builds the classified model. */
  private finishQueue(current: Track | null, rawNext: Track[], prev: Track[]): QueueSnapshot {
    const model = buildQueueModel(current, rawNext, this.snapshot().repeat);
    return { current, next: model.upcoming, prev, model };
  }

  /** Re-reads the queue (preferring whichever of Spicetify.Queue or PlayerAPI.getQueue actually has tracks). */
  async refreshQueue(): Promise<QueueSnapshot> {
    const s = S();
    let snap = this.queue();
    const api = s?.Platform?.PlayerAPI;
    if (snap.next.length === 0 && typeof api?.getQueue === "function") {
      try {
        const r = await api.getQueue();
        const map = (arr: any[]) => (Array.isArray(arr) ? arr : []).map(normalizeTrack).filter((t): t is Track => !!t && !t.uri.startsWith("spotify:delimiter"));
        const next = [...map(r?.queued), ...map(r?.nextUp)];
        const current = normalizeTrack(r?.current) ?? snap.current;
        if (next.length > 0 || current) snap = this.finishQueue(current, next, map(r?.prevTracks));
      } catch {
        /* keep sync snapshot */
      }
    }
    const sig = `${snap.current?.uid ?? snap.current?.uri}|${this.snapshot().repeat}|${snap.next.map((t) => t.uid ?? t.uri).join(",")}`;
    if (sig !== this.lastQueueSig) {
      this.lastQueueSig = sig;
      this.events.emit("queue", snap);
    }
    return snap;
  }

  async addToQueue(uris: string[]): Promise<boolean> {
    const s = S();
    if (typeof s?.addToQueue !== "function" || uris.length === 0) return false;
    try {
      await s.addToQueue(uris.map((uri) => ({ uri })));
      this.refreshQueue();
      return true;
    } catch (e) {
      console.warn("[Obsidian] addToQueue failed", e);
      return false;
    }
  }

  async removeFromQueue(tracks: { uri: string; uid?: string }[]): Promise<boolean> {
    const s = S();
    if (typeof s?.removeFromQueue !== "function") return false;
    try {
      await s.removeFromQueue(tracks.map((t) => (t.uid ? { uri: t.uri, uid: t.uid } : { uri: t.uri })));
      this.refreshQueue();
      return true;
    } catch (e) {
      console.warn("[Obsidian] removeFromQueue failed", e);
      return false;
    }
  }

  async clearQueue(): Promise<boolean> {
    const api = S()?.Platform?.PlayerAPI;
    if (typeof api?.clearQueue !== "function") return false;
    try {
      await api.clearQueue();
      this.refreshQueue();
      return true;
    } catch {
      return false;
    }
  }

  /** Moves a queued track before another (PlayerAPI.reorderQueue; capability-checked). */
  async moveInQueue(track: { uri: string; uid?: string }, before: { uri: string; uid?: string } | null): Promise<boolean> {
    const api = S()?.Platform?.PlayerAPI;
    if (typeof api?.reorderQueue !== "function" || !track.uid) return false;
    try {
      await api.reorderQueue([{ uri: track.uri, uid: track.uid }], before?.uid ? { before: { uri: before.uri, uid: before.uid } } : {});
      this.refreshQueue();
      return true;
    } catch (e) {
      console.warn("[Obsidian] reorderQueue failed", e);
      return false;
    }
  }

  /* ---------------- context / library ---------------- */
  async contextTracks(contextUri: string, limit = 5000): Promise<Track[] | null> {
    const P = S()?.Platform;
    try {
      if (contextUri.includes(":playlist:") && P?.PlaylistAPI?.getContents) {
        const r = await P.PlaylistAPI.getContents(contextUri, { limit });
        return (r?.items ?? []).map(normalizeTrack).filter((t: Track | null): t is Track => !!t);
      }
      if (contextUri.endsWith(":collection") && P?.LibraryAPI?.getTracks) {
        const r = await P.LibraryAPI.getTracks({ limit, offset: 0 });
        return (r?.items ?? []).map(normalizeTrack).filter((t: Track | null): t is Track => !!t);
      }
    } catch (e) {
      console.warn("[Obsidian] contextTracks failed", e);
    }
    return null;
  }

  async playlistMeta(uri: string): Promise<{ name: string; owner: string; total: number } | null> {
    const P = S()?.Platform?.PlaylistAPI;
    if (!P?.getMetadata) return null;
    try {
      const m = await P.getMetadata(uri);
      return { name: String(m?.name ?? ""), owner: String(m?.owner?.displayName ?? m?.owner?.name ?? ""), total: Number(m?.totalLength ?? 0) };
    } catch {
      return null;
    }
  }

  async savedStatus(uris: string[]): Promise<boolean[] | null> {
    const L = S()?.Platform?.LibraryAPI;
    if (typeof L?.contains !== "function" || !uris.length) return null;
    try {
      const r = await L.contains(...uris);
      return Array.isArray(r) ? r.map(Boolean) : null;
    } catch {
      return null;
    }
  }

  /* ---------------- lyrics ---------------- */
  async lyrics(uriOrTrack: string | Track, trackMeta?: Track | null): Promise<LyricsResult> {
    const rawUri = typeof uriOrTrack === "string" ? uriOrTrack.trim() : uriOrTrack?.uri ?? "";
    const meta: Track | null = typeof uriOrTrack === "object" && uriOrTrack ? uriOrTrack : trackMeta ?? null;
    if (!rawUri) return { status: "unavailable" };
    // Reject non-track Spotify URIs (episodes, local files, ads) immediately.
    if (rawUri.startsWith("spotify:") && !rawUri.startsWith("spotify:track:")) return { status: "unavailable" };
    const id = rawUri.startsWith("spotify:track:")
      ? trackId(rawUri)
      : /^[A-Za-z0-9]{22}$/.test(rawUri)
        ? rawUri
        : "";
    if (!id) return { status: "unavailable" };

    const cached = this.lyricsCache.get(id);
    if (cached) return cached;
    const inflight = this.lyricsReq.get(id);
    if (inflight) return inflight;

    const resolvedMeta = meta ?? (this.snapshot().track?.id === id ? this.snapshot().track : null);
    const s = S();
    const p = (async (): Promise<LyricsResult> => {
      let hadError = false;
      let hadNone = false;

      // 1. Primary provider: Spotify color-lyrics/v2 via CosmosAsync
      if (typeof s?.CosmosAsync?.get === "function") {
        try {
          const res = await s.CosmosAsync.get(`https://spclient.wg.spotify.com/color-lyrics/v2/track/${id}?format=json&vocalRemoval=false&market=from_token`);
          const parsed = parseLyrics(res);
          if (parsed.status === "synced" || parsed.status === "unsynced") return parsed;
          hadNone = true;
        } catch (e: any) {
          const code = Number(e?.status ?? e?.code);
          if (code === 404) hadNone = true;
          else hadError = true;
        }
      }

      // 2. Fallback providers (LRCLIB, then lrc.red) when track metadata is available
      if (resolvedMeta && resolvedMeta.title) {
        const lrcLib = await fetchLrclibLyrics(resolvedMeta);
        if (lrcLib.status === "synced" || lrcLib.status === "unsynced") return lrcLib;
        if (lrcLib.status === "error") hadError = true;
        else if (lrcLib.status === "none") hadNone = true;

        const lrcRed = await fetchLrcRedLyrics(resolvedMeta);
        if (lrcRed.status === "synced" || lrcRed.status === "unsynced") return lrcRed;
        if (lrcRed.status === "error") hadError = true;
        else if (lrcRed.status === "none") hadNone = true;
      }

      if (hadNone) return { status: "none" };
      if (hadError) return { status: "error" };
      return { status: "unavailable" };
    })();
    this.lyricsReq.set(id, p);
    const r = await p;
    this.lyricsReq.delete(id);
    if (r.status !== "error") {
      this.lyricsCache.set(id, r);
      if (this.lyricsCache.size > 60) this.lyricsCache.delete(this.lyricsCache.keys().next().value as string);
    }
    return r;
  }
  lyricsCacheSize(): number {
    return this.lyricsCache.size;
  }
  clearCaches(): void {
    this.lyricsCache.clear();
  }

  /* ---------------- navigation & native UI ---------------- */
  navigate(path: string): void {
    S()?.Platform?.History?.push?.(path);
  }
  back(): void {
    S()?.Platform?.History?.goBack?.();
  }
  forward(): void {
    S()?.Platform?.History?.goForward?.();
  }
  route(): string {
    return String(S()?.Platform?.History?.location?.pathname ?? "");
  }
  uriToPath(uri: string): string | null {
    const m = /^spotify:(artist|album|playlist|track|show|episode|user):([^:]+)/.exec(uri);
    if (!m) return null;
    return `/${m[1]}/${m[2]}`;
  }
  clickNative(key: SelectorKey): boolean {
    const el = q(key);
    if (!el) return false;
    el.click();
    return true;
  }
  hasNative(key: SelectorKey): boolean {
    return !!q(key);
  }

  notify(msg: string, isError = false): void {
    if (!msg) return;
    safe(() => S()?.showNotification?.(String(msg), isError, 2600), undefined);
  }

  /**
   * Detects Spotify's active UI locale strictly from Spotify/Spicetify runtime APIs
   * (never falls back to OS navigator.language).
   */
  spotifyLocale(): string | null {
    const s = S();
    // The rendered UI language first (<html lang>), then Spotify's own translation/session/locale sources.
    const candidates: unknown[] = [
      safe(() => (typeof document !== "undefined" ? document.documentElement?.lang : null), null),
      safe(() => s?.Platform?.Translations?.locale, null),
      safe(() => s?.Platform?.Session?.locale, null),
      safe(() => s?.Locale?.getLocale?.(), null),
      safe(() => s?.Locale?._locale, null),
      safe(() => s?.Platform?.UserAPI?._user?.locale, null),
    ];
    const valid = candidates.filter((c): c is string => typeof c === "string" && c.trim().length >= 2).map((c) => c.trim());
    // Some sources lag behind or default to "en" while the UI is already translated: any non-English report wins.
    return valid.find((c) => !/^en([-_]|$)/i.test(c)) ?? valid[0] ?? null;
  }

  versions(): { spicetify: string | null; spotify: string | null } {
    const s = S();
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const m = /Spotify\/([\d.]+)/.exec(ua);
    return {
      spicetify: typeof s?.Config?.version === "string" ? s.Config.version : null,
      spotify: typeof s?.Platform?.version === "string" ? s.Platform.version : m ? m[1] : null,
    };
  }

  topbarButton(label: string, svg: string, onClick: () => void): Disposer | null {
    const T = S()?.Topbar;
    if (typeof T?.Button !== "function") return null;
    try {
      const b = new T.Button(label, svg, onClick, false, true);
      return () => b.deregister?.();
    } catch {
      return null;
    }
  }

  /** Returns a stable local account identifier strictly for hashing (never persisted raw). */
  accountIdentifier(): string {
    const s = S();
    return safe(
      () =>
        String(
          s?.Platform?.UserAPI?._user?.uri ??
            s?.Platform?.Session?.username ??
            s?.Platform?.initialUser?.username ??
            "",
        ),
      "",
    );
  }

  /** Recently played tracks via Spotify Platform API (graceful empty array on failure). */
  async recentlyPlayed(limit = 20): Promise<Track[]> {
    const s = S();
    try {
      const api = s?.Platform?.HistoryAPI ?? s?.Platform?.RecentlyPlayedAPI;
      if (typeof api?.getRecentlyPlayed === "function") {
        const res = await api.getRecentlyPlayed({ limit });
        const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
        return items.map((x: any) => normalizeTrack(x?.track ?? x)).filter(Boolean) as Track[];
      }
      if (typeof s?.CosmosAsync?.get === "function") {
        const res = await s.CosmosAsync.get(`https://api.spotify.com/v1/me/player/recently-played?limit=${Math.min(50, limit)}`);
        const items = Array.isArray(res?.items) ? res.items : [];
        return items.map((x: any) => normalizeTrack(x?.track ?? x)).filter(Boolean) as Track[];
      }
    } catch {
      /* fail soft */
    }
    return [];
  }

  /** Liked songs via LibraryAPI (graceful empty array on failure). */
  async likedTracks(limit = 20): Promise<Track[]> {
    const s = S();
    try {
      const lib = s?.Platform?.LibraryAPI;
      if (typeof lib?.getTracks === "function") {
        const res = await lib.getTracks({ limit, offset: 0 });
        const items = Array.isArray(res?.items) ? res.items : [];
        return items.map((x: any) => normalizeTrack(x?.track ?? x)).filter(Boolean) as Track[];
      }
    } catch {
      /* fail soft */
    }
    return [];
  }

  /** User library items (playlists, albums, artists) via RootlistAPI / LibraryAPI. */
  async libraryItems(kind: "all" | "playlists" | "albums" | "artists" = "all", limit = 24): Promise<SpotifyEntity[]> {
    const s = S();
    const out: SpotifyEntity[] = [];
    try {
      const lib = s?.Platform?.LibraryAPI;
      if (typeof lib?.getContents === "function") {
        const filters = kind === "playlists" ? ["2"] : kind === "artists" ? ["0"] : kind === "albums" ? ["1"] : [];
        const res = await lib.getContents({ limit, offset: 0, filters });
        const items = Array.isArray(res?.items) ? res.items : [];
        for (const it of items) {
          const uri = String(it?.uri ?? "");
          if (!uri) continue;
          out.push({
            uri,
            name: sanitizeText(String(it?.name ?? it?.title ?? "")),
            subtitle: sanitizeText(String(it?.owner?.name ?? it?.artists?.[0]?.name ?? it?.type ?? "")),
            image: safeImageUrl(it?.images?.[0]?.url ?? it?.coverArt?.sources?.[0]?.url ?? ""),
            type: String(it?.type ?? uri.split(":")[1] ?? "item"),
            pinned: !!it?.pinned,
          });
        }
        if (out.length) return out;
      }
      if ((kind === "all" || kind === "playlists") && typeof s?.Platform?.RootlistAPI?.getContents === "function") {
        const res = await s.Platform.RootlistAPI.getContents({ limit });
        const items = Array.isArray(res?.items) ? res.items : [];
        for (const it of items) {
          if (!it?.uri) continue;
          out.push({
            uri: String(it.uri),
            name: sanitizeText(String(it.name ?? "")),
            subtitle: sanitizeText(String(it.owner?.displayName ?? it.type ?? "Playlist")),
            image: safeImageUrl(it.images?.[0]?.url ?? ""),
            type: String(it.type ?? "playlist"),
            pinned: !!it.pinned,
          });
        }
      }
    } catch {
      /* fail soft */
    }
    return out;
  }

  /** Searches Spotify catalog/library for entity picker (tracks, albums, artists, playlists). */
  async searchEntities(query: string, limit = 12): Promise<SpotifyEntity[]> {
    const qStr = query.trim();
    if (!qStr) return [];
    const s = S();
    const out: SpotifyEntity[] = [];
    try {
      if (typeof s?.CosmosAsync?.get === "function") {
        const res = await s.CosmosAsync.get(
          `https://api.spotify.com/v1/search?q=${encodeURIComponent(qStr)}&type=track,album,artist,playlist&limit=${Math.min(10, limit)}`,
        );
        const pushList = (arr: any[], type: string) => {
          for (const it of arr ?? []) {
            if (!it?.uri) continue;
            out.push({
              uri: String(it.uri),
              name: sanitizeText(String(it.name ?? "")),
              subtitle: sanitizeText(String(it.artists?.[0]?.name ?? it.owner?.display_name ?? type)),
              image: safeImageUrl(it.images?.[0]?.url ?? it.album?.images?.[0]?.url ?? ""),
              type,
            });
          }
        };
        pushList(res?.tracks?.items, "track");
        pushList(res?.albums?.items, "album");
        pushList(res?.artists?.items, "artist");
        pushList(res?.playlists?.items, "playlist");
      }
    } catch {
      /* fail soft */
    }
    return out.slice(0, limit);
  }

  /** Fetches real Spotify new releases (graceful empty array when API unavailable). */
  private releasesCache: { at: number; limit: number; items: SpotifyEntity[] } | null = null;
  /** Remote data, refreshed conservatively: at most once per 30 minutes (empty/failed answers are retried after 5). */
  async newReleases(limit = 12): Promise<SpotifyEntity[]> {
    const c = this.releasesCache;
    if (this.coolingDown()) return c?.items.slice(0, limit) ?? [];
    if (c && c.limit >= limit && Date.now() - c.at < (c.items.length ? 30 * 60_000 : 5 * 60_000)) return c.items.slice(0, limit);
    const items = await this.fetchNewReleases(limit);
    this.releasesCache = { at: Date.now(), limit, items };
    return items;
  }

  private async fetchNewReleases(limit: number): Promise<SpotifyEntity[]> {
    const s = S();
    try {
      if (typeof s?.CosmosAsync?.get === "function") {
        const res = await s.CosmosAsync.get(`https://api.spotify.com/v1/browse/new-releases?limit=${Math.min(20, limit)}`);
        if (this.rateLimited(res)) return [];
        const items = Array.isArray(res?.albums?.items) ? res.albums.items : [];
        return items
          .filter((a: any) => a?.uri)
          .map((a: any) => ({
            uri: String(a.uri),
            name: sanitizeText(String(a.name ?? "")),
            subtitle: sanitizeText(String(a.artists?.map((x: any) => x.name).join(", ") ?? "")),
            image: safeImageUrl(a.images?.[0]?.url ?? ""),
            type: "album",
          }));
      }
    } catch {
      /* fail soft */
    }
    return [];
  }
}

export interface SpotifyEntity {
  uri: string;
  name: string;
  subtitle: string;
  image: string | null;
  type: string;
  pinned?: boolean;
}

/** Pure parser for color-lyrics v2 payloads (unit-tested). */
export function parseLyrics(res: any): LyricsResult {
  const ly = res?.lyrics;
  if (!ly || !Array.isArray(ly.lines) || ly.lines.length === 0) return { status: "none" };
  const synced = ly.syncType === "LINE_SYNCED" || ly.syncType === "SYLLABLE_SYNCED";
  const lines: LyricLine[] = ly.lines.map((l: any) => {
    const sy = Array.isArray(l.syllables) && l.syllables.length ? l.syllables.map((x: any) => ({ startMs: Number(x.startTimeMs) || 0, text: String(x.chars ?? x.text ?? "") })) : null;
    const end = Number(l.endTimeMs);
    return { startMs: Number(l.startTimeMs) || 0, endMs: Number.isFinite(end) && end > 0 ? end : null, text: String(l.words ?? "").replace(/[\u0000-\u001f]/g, ""), syllables: ly.syncType === "SYLLABLE_SYNCED" ? sy : null };
  });
  if (synced && lines.every((l) => l.startMs === 0)) return { status: "unsynced", lines, provider: String(ly.provider ?? "spotify") };
  return { status: synced ? "synced" : "unsynced", lines, provider: String(ly.provider ?? "spotify") };
}

/** Parses an LRC timestamp like "01:23.45" or "1:02:03.456" into milliseconds. */
function parseTimeTag(raw: string): number | null {
  const parts = raw.trim().split(":");
  if (parts.length === 1) {
    const sec = Number(parts[0]);
    return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 1000) : null;
  }
  if (parts.length === 2) {
    const min = Number(parts[0]), sec = Number(parts[1]);
    return Number.isFinite(min) && Number.isFinite(sec) ? Math.round((min * 60 + sec) * 1000) : null;
  }
  if (parts.length === 3) {
    const hr = Number(parts[0]), min = Number(parts[1]), sec = Number(parts[2]);
    return Number.isFinite(hr) && Number.isFinite(min) && Number.isFinite(sec) ? Math.round((hr * 3600 + min * 60 + sec) * 1000) : null;
  }
  return null;
}

/** Pure parser for LRC synchronized lyrics (unit-tested). */
export function parseLrc(lrc: string, provider = "lrclib"): LyricsResult {
  if (!lrc || typeof lrc !== "string") return { status: "none" };
  const lines: LyricLine[] = [];
  const tagRe = /\[(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]/g;
  for (const rawLine of lrc.split(/\r?\n/)) {
    const times: number[] = [];
    let m: RegExpExecArray | null;
    tagRe.lastIndex = 0;
    while ((m = tagRe.exec(rawLine)) !== null) {
      const ms = parseTimeTag(m[1].replace(",", "."));
      if (ms !== null) times.push(ms);
    }
    if (!times.length) continue;
    const text = rawLine.replace(tagRe, "").replace(/[\u0000-\u001f]/g, "").trim();
    for (const startMs of times) {
      lines.push({ startMs, endMs: null, text, syllables: null });
    }
  }
  if (!lines.length) return { status: "none" };
  lines.sort((a, b) => a.startMs - b.startMs);
  return { status: "synced", lines, provider };
}

/** Pure parser for plain (unsynchronized) lyrics text. */
export function parsePlainLyrics(plain: string, provider = "lrclib"): LyricsResult {
  if (!plain || typeof plain !== "string") return { status: "none" };
  const raw = plain.split(/\r?\n/).map((l) => l.replace(/[\u0000-\u001f]/g, "").trim());
  while (raw.length && !raw[0]) raw.shift();
  while (raw.length && !raw[raw.length - 1]) raw.pop();
  if (!raw.length) return { status: "none" };
  const lines: LyricLine[] = raw.map((text) => ({ startMs: 0, endMs: null, text, syllables: null }));
  return { status: "unsynced", lines, provider };
}

/** Pure parser for TTML word/line-synced lyrics (e.g. lrc.red). Works in both DOM and Node. */
export function parseTtml(xml: string, provider = "lrc.red"): LyricsResult {
  if (!xml || typeof xml !== "string") return { status: "none" };
  const lines: LyricLine[] = [];
  const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  const attr = (attrs: string, name: string): string => {
    const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i").exec(attrs);
    return m ? m[1] : "";
  };
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(xml)) !== null) {
    const pAttrs = pm[1];
    const body = pm[2];
    const startMs = parseTimeTag(attr(pAttrs, "begin"));
    const endMs = parseTimeTag(attr(pAttrs, "end"));
    if (startMs === null) continue;

    const syllables: { startMs: number; text: string }[] = [];
    const spanRe = /<span\b([^>]*)>([^<]*)<\/span>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = spanRe.exec(body)) !== null) {
      const sMs = parseTimeTag(attr(sm[1], "begin"));
      const sTxt = decodeEntities(sm[2]).replace(/[\u0000-\u001f]/g, "");
      if (sMs !== null && sTxt) syllables.push({ startMs: sMs, text: sTxt });
    }
    const text = decodeEntities(body.replace(/<[^>]+>/g, ""))
      .replace(/[\u0000-\u001f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text && !syllables.length) continue;
    lines.push({
      startMs,
      endMs: endMs !== null && endMs > startMs ? endMs : null,
      text,
      syllables: syllables.length ? syllables : null,
    });
  }
  if (!lines.length) return { status: "none" };
  lines.sort((a, b) => a.startMs - b.startMs);
  return { status: "synced", lines, provider };
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetch(url, ctrl ? { ...init, signal: ctrl.signal } : init);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function durationMatches(candidateSec: unknown, trackDurationMs: number, toleranceSec = 5): boolean {
  if (!trackDurationMs || trackDurationMs <= 0) return true;
  const sec = Number(candidateSec);
  if (!Number.isFinite(sec) || sec <= 0) return true;
  return Math.abs(sec - trackDurationMs / 1000) <= toleranceSec;
}

/** Fallback provider 1: LRCLIB (lrclib.net). */
export async function fetchLrclibLyrics(track: Pick<Track, "title" | "artists" | "album" | "durationMs">): Promise<LyricsResult> {
  if (typeof fetch !== "function" || !track.title) return { status: "unavailable" };
  const artist = track.artists[0]?.name ?? "";
  const headers = { "Lrclib-Client": "Obsidian" };

  try {
    const params = new URLSearchParams({ track_name: track.title });
    if (artist) params.set("artist_name", artist);
    if (track.album) params.set("album_name", track.album);
    if (track.durationMs > 0) params.set("duration", String(Math.round(track.durationMs / 1000)));

    const res = await fetchWithTimeout(`https://lrclib.net/api/get?${params.toString()}`, { headers });
    if (res.ok) {
      const data: any = await res.json();
      if (data?.syncedLyrics) {
        const parsed = parseLrc(data.syncedLyrics, "lrclib");
        if (parsed.status === "synced") return parsed;
      }
      if (data?.plainLyrics) {
        const parsed = parsePlainLyrics(data.plainLyrics, "lrclib");
        if (parsed.status === "unsynced") return parsed;
      }
      if (data?.instrumental) return { status: "none" };
    } else if (res.status !== 404) {
      return { status: "error" };
    }

    // Secondary LRCLIB search when exact /api/get returns 404
    const sp = new URLSearchParams({ track_name: track.title });
    if (artist) sp.set("artist_name", artist);
    const sRes = await fetchWithTimeout(`https://lrclib.net/api/search?${sp.toString()}`, { headers });
    if (!sRes.ok) return sRes.status === 404 ? { status: "none" } : { status: "error" };
    const list: any[] = await sRes.json();
    if (!Array.isArray(list) || !list.length) return { status: "none" };

    const valid = list.filter((it) => durationMatches(it?.duration, track.durationMs));
    const pool = valid.length ? valid : list;
    const syncedHit = pool.find((it) => typeof it?.syncedLyrics === "string" && it.syncedLyrics.trim());
    if (syncedHit) {
      const parsed = parseLrc(syncedHit.syncedLyrics, "lrclib");
      if (parsed.status === "synced") return parsed;
    }
    const plainHit = pool.find((it) => typeof it?.plainLyrics === "string" && it.plainLyrics.trim());
    if (plainHit) {
      const parsed = parsePlainLyrics(plainHit.plainLyrics, "lrclib");
      if (parsed.status === "unsynced") return parsed;
    }
    return { status: "none" };
  } catch {
    return { status: "error" };
  }
}

/** Fallback provider 2: lrc.red (match.json + /s/{isrc}.ttml). */
export async function fetchLrcRedLyrics(track: Pick<Track, "title" | "artists" | "album" | "durationMs">): Promise<LyricsResult> {
  if (typeof fetch !== "function" || !track.title) return { status: "unavailable" };
  const artist = track.artists[0]?.name ?? "";

  try {
    const params = new URLSearchParams({ track: track.title });
    if (artist) params.set("artist", artist);
    const matchRes = await fetchWithTimeout(`https://lrc.red/match.json?${params.toString()}`);
    if (!matchRes.ok) return matchRes.status === 404 ? { status: "none" } : { status: "error" };
    const matchData: any = await matchRes.json();
    const hits: any[] = Array.isArray(matchData?.hits) ? matchData.hits : [];
    if (!hits.length) return { status: "none" };

    const hit = hits.find((h) => h?.isrc && durationMatches(h?.duration, track.durationMs)) ?? hits.find((h) => h?.isrc);
    if (!hit?.isrc) return { status: "none" };

    const ttmlRes = await fetchWithTimeout(`https://lrc.red/s/${encodeURIComponent(String(hit.isrc))}.ttml`);
    if (!ttmlRes.ok) return ttmlRes.status === 404 ? { status: "none" } : { status: "error" };
    const xml = await ttmlRes.text();
    return parseTtml(xml, "lrc.red");
  } catch {
    return { status: "error" };
  }
}
