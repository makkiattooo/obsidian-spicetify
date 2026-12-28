/**
 * Single adapter for every Spotify/Spicetify interface Obsidian uses.
 * No other module touches `Spicetify` directly. Every method checks the
 * capability first and fails soft (returns null/false) instead of throwing.
 */
import { Emitter, type Disposer } from "../core/lifecycle.ts";
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { normalizeTrack, trackId, type Track } from "./track.ts";
import { ConnectService } from "../playback/connect.ts";
import { RemoteCache, RemoteError } from "./remote.ts";
import { q, type SelectorKey } from "./selectors.ts";
import { buildQueueModel, type QueueModel } from "../queue/parse.ts";

const S = (): any => (globalThis as any).Spicetify;
/** Address of a context that carries a sorted or filtered list; the page it came from follows the prefix. */
const OWN_CONTEXT = "spotify:internal:obsidian:";
const fromOwnContext = (uri: string): string => (uri.startsWith(OWN_CONTEXT) ? `spotify:${uri.slice(OWN_CONTEXT.length)}` : uri);
/** Spicetify getters (Player.data, Queue.track, getVolume...) throw while Spotify is still booting. */
const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export type RepeatMode = 0 | 1 | 2;
export type NativeShuffleMode = "off" | "shuffle" | "smart";
const SHUFFLE_TO_NUM: Record<NativeShuffleMode, number> = { off: 0, shuffle: 1, smart: 2 };
const NUM_TO_SHUFFLE = (n: unknown): NativeShuffleMode => (n === 2 || n === "SMART_SHUFFLE" ? "smart" : n === 1 || n === "ON" || n === true ? "shuffle" : "off");

export interface PlayerSnapshot {
  track: Track | null;
  isPaused: boolean;
  shuffle: boolean;
  smartShuffle: boolean;
  shuffleMode: NativeShuffleMode;
  canSmartShuffle: boolean;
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
  /** Shuffle, repeat, volume, mute, like or the active device changed (here or on another device). */
  state: PlayerSnapshot;
  /** Native contextual shuffle / Smart Shuffle state or availability changed for a context. */
  shuffle: { contextUri: string; mode?: NativeShuffleMode } | null;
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
  private lyricsExpiry = new Map<string, number>();
  private lyricsReq = new Map<string, Promise<LyricsResult>>();
  private lastQueueSig = "";
  private lastTrackUri = "";
  private lastPaused: boolean | null = null;
  private lastStateSig = "";
  /** Set when PlayerAPI "update" already announced a change that Spicetify's own event is about to repeat. */
  private songAnnounced = "";
  private pauseAnnounced = false;
  private queueReq = 0;
  /** Every remote read: request sharing, stale-while-revalidate, back-off and 429 pauses in one place. */
  readonly remote = new RemoteCache({ onRefresh: (key) => { if (/^(library|liked|recent|releases)/.test(key)) this.events.emit("library", undefined); } });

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
  /** Connect devices and transfers, shared by every surface that lists them. */
  readonly devices = new ConnectService(() => S()?.Platform);

  connect(): void {
    this.devices.init();
    if (this.unsubs.length) return;
    const s = S();
    const P = s?.Player;
    if (P?.addEventListener) {
      const song = () => {
        const snap = this.snapshot();
        const uri = snap.track?.uri ?? "";
        if (!this.named(snap)) { this.songSeen = uri; return; }
        const repeated = uri !== "" && uri === this.songAnnounced;
        this.songAnnounced = "";
        if (!repeated) this.announceSong(snap);
        this.syncState();
        this.refreshQueue();
      };
      const pp = () => {
        const snap = this.snapshot();
        const repeated = this.pauseAnnounced && snap.isPaused === this.lastPaused;
        this.pauseAnnounced = false;
        this.lastPaused = snap.isPaused;
        if (!repeated) this.events.emit("playpause", snap);
      };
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
    const now = this.snapshot();
    this.lastTrackUri = now.track?.uri ?? "";
    this.lastPaused = now.isPaused;
    this.lastStateSig = this.stateSig(now);
    this.hookEnvironment();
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

  private songSeen = "";
  private unnamed = "";
  private unnamedTimer: ReturnType<typeof setTimeout> | undefined;
  /** Switching to a video first reports the new item without title and artist; they follow a moment later. Waits for them, at most 1.5 s. */
  private named(snap: PlayerSnapshot): boolean {
    const tr = snap.track, uri = tr?.uri ?? "";
    if (!tr || tr.title) { clearTimeout(this.unnamedTimer); this.unnamed = ""; return true; }
    if (this.unnamed === uri) return false;
    clearTimeout(this.unnamedTimer);
    this.unnamed = uri;
    this.unnamedTimer = setTimeout(() => { this.unnamed = ""; this.resync(); }, 1500);
    return false;
  }

  /** Announces a track change once, whichever Spotify event reported it first. */
  private announceSong(snap: PlayerSnapshot): void {
    this.lastTrackUri = snap.track?.uri ?? "";
    this.songSeen = "";
    this.lastPaused = snap.isPaused;
    this.lastQueueSig = "";
    this.remote.invalidate("recent");
    this.prefetchArtists(snap);
    this.events.emit("song", snap);
  }

  private stateSig(s: PlayerSnapshot): string {
    return `${s.shuffleMode}|${s.canSmartShuffle}|${s.repeat}|${Math.round(s.volume * 100)}|${s.muted}|${s.heart}|${this.connectDevice()?.id ?? ""}`;
  }

  /** Emits "state" when shuffle/repeat/volume/like/device differ from what listeners last saw. Read-only: never sends a command. */
  private syncState(): void {
    const snap = this.snapshot();
    const sig = this.stateSig(snap);
    if (sig === this.lastStateSig) return;
    this.lastStateSig = sig;
    this.events.emit("state", snap);
  }

  private settle: ReturnType<typeof setTimeout>[] = [];
  /** After a command from this client: Spotify applies it asynchronously, so look again shortly after. */
  private syncStateSoon(): void {
    for (const id of this.settle.splice(0)) clearTimeout(id);
    this.syncState();
    this.settle = [120, 600].map((ms) => setTimeout(() => this.syncState(), ms));
  }

  /** Re-reads everything after sleep, a network drop or a long time in the background. Read-only. */
  resync(): void {
    const snap = this.snapshot();
    if ((snap.track?.uri ?? "") !== this.lastTrackUri) this.announceSong(snap);
    else if (snap.isPaused !== this.lastPaused) { this.lastPaused = snap.isPaused; this.events.emit("playpause", snap); }
    this.syncState();
    this.events.emit("progress", this.progress());
    void this.refreshQueue();
  }

  private hookEnvironment(): void {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    const on = () => { this.remote.invalidate(); this.events.emit("online", true); this.events.emit("library", undefined); this.resync(); };
    const off = () => this.events.emit("online", false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    this.unsubs.push(() => { window.removeEventListener("online", on); window.removeEventListener("offline", off); });
    const vis = () => { if (!document.hidden) this.resync(); };
    document.addEventListener?.("visibilitychange", vis);
    this.unsubs.push(() => { document.removeEventListener?.("visibilitychange", vis); for (const id of this.settle.splice(0)) clearTimeout(id); });
  }

  private historyHooked = false;
  private queueHooked = false;
  private libHooked = false;
  private shuffleHooked = false;
  private hookLibrary(): void {
    const P = S()?.Platform;
    if (this.libHooked || !P?.LibraryAPI?.getEvents) return;
    // Event names verified against the running client: LibraryAPI "update" (a list changed, here or on another device) and
    // "operation_complete"; PlaylistAPI and RootlistAPI "operation_complete". Never "update_item": the client needs a uri with
    // that one, and a listener without it puts `undefined` into the batch it shares with its own hearts, which then all fail.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; this.remote.invalidate("library"); this.remote.invalidate("liked"); this.events.emit("library", undefined); }, 400);
    };
    const subs: [any, string][] = [
      [P.LibraryAPI.getEvents?.(), "update"],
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
          if (this.named(snap)) {
            this.songAnnounced = this.songSeen === uri ? "" : uri; // its "songchange" may already have passed
            this.announceSong(snap);
          }
        } else if (snap.isPaused !== this.lastPaused) {
          this.lastPaused = snap.isPaused;
          this.pauseAnnounced = true;
          this.events.emit("playpause", snap);
        }
        this.syncState();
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
    const shEv = this.shuffleApi()?.getEvents?.();
    if (!this.shuffleHooked && typeof shEv?.addListener === "function") {
      this.shuffleHooked = true;
      const onSh = (e: any) => {
        const d = e?.data ?? e;
        const contextUri = String(d?.contextURI ?? d?.contextUri ?? "");
        const mode = d?.shuffleMode !== undefined ? NUM_TO_SHUFFLE(d.shuffleMode) : undefined;
        this.events.emit("shuffle", contextUri ? { contextUri, mode } : null);
        this.syncState();
      };
      try {
        for (const name of ["update", "update_complete", "availability_update"]) {
          shEv.addListener(name, onSh);
          this.unsubs.push(() => { try { shEv.removeListener?.(name, onSh); } catch { /* gone */ } });
        }
      } catch {
        /* not supported in this client build */
      }
    }
  }

  disconnect(): void {
    clearTimeout(this.unnamedTimer);
    this.devices.dispose();
    this.historyHooked = false;
    this.queueHooked = false;
    this.libHooked = false;
    this.shuffleHooked = false;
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
    const apiState = safe(() => s?.Platform?.PlayerAPI?.getState?.() ?? s?.Platform?.PlayerAPI?._state, undefined) ?? {};
    const rawTrack = data.item ?? data.track ?? safe(() => s?.Queue?.track, undefined) ?? apiState.item;
    let track = normalizeTrack(rawTrack);
    if (track && (!track.title || !track.image)) {
      // a video item reaches Player.data without its names; the player's own state has them
      const full = normalizeTrack(apiState.item);
      if (full && full.uri === track.uri) track = { ...track, title: track.title || full.title, artists: track.artists.length ? track.artists : full.artists, album: track.album || full.album, albumUri: track.albumUri || full.albumUri, image: track.image || full.image, durationMs: track.durationMs || full.durationMs };
    }
    const shuffle = safe(() => !!(apiState.shuffle ?? P?.getShuffle?.()), false);
    const smartShuffle = safe(() => !!(
      apiState.smartShuffle
      || apiState.context?.metadata?.enhanced_context === "true"
      || (shuffle && (apiState.options?.modes?.context_enhancement === "RECOMMENDATION" || apiState.contextMetadata?.enhanced_context === "true"))
    ), false);
    const shuffleMode: NativeShuffleMode = smartShuffle ? "smart" : shuffle ? "shuffle" : "off";
    const canSmartShuffle = safe(() => !!this.shuffleApi()?.setShuffle && apiState.restrictions?.canToggleSmartShuffle !== false, false);
    return {
      track,
      isPaused: data.isPaused ?? safe(() => (P?.isPlaying ? !P.isPlaying() : true), true),
      shuffle,
      smartShuffle,
      shuffleMode,
      canSmartShuffle,
      repeat: safe(() => (Number(P?.getRepeat?.()) || 0) as RepeatMode, 0 as RepeatMode),
      volume: safe(() => Number(P?.getVolume?.() ?? 1), 1),
      muted: safe(() => !!P?.getMute?.(), false),
      heart: safe(() => (typeof P?.getHeart === "function" ? !!P.getHeart() : null), null),
      contextUri: fromOwnContext(String(data.context?.uri ?? data.context_uri ?? apiState.context?.uri ?? "")),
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
    safe(() => {
      const P = S()?.Player;
      if (P?.pause) P.pause();
      else if (P?.data && !P.data.isPaused) P.togglePlay?.();
    }, undefined);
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
    safe(() => {
      if (S()?.Platform?.PlayerAPI?.seekTo) void Promise.resolve(S().Platform.PlayerAPI.seekTo(clamped)).catch(() => undefined);
      else P?.seek?.(clamped <= 1 ? 0 : clamped);
    }, undefined);
    this.events.emit("progress", clamped);
  }
  setShuffle(v: boolean): void {
    void this.setShuffleMode(v ? "shuffle" : "off");
  }
  toggleShuffle(): void {
    void this.cycleShuffleMode();
  }
  /** Resolves Spotify's native ShuffleAPI either directly on Platform or lazily from Platform.Registry. */
  private shuffleApi(): any {
    const plat = S()?.Platform;
    if (!plat) return null;
    if (typeof plat.ShuffleAPI?.setShuffle === "function") return plat.ShuffleAPI;
    try {
      const reg = plat.Registry;
      if (reg?._map && typeof reg.resolve === "function") {
        for (const [sym] of reg._map.entries()) {
          if (sym?.description === "ShuffleAPI") {
            const api = reg.resolve(sym);
            if (api) return api;
          }
        }
      }
    } catch { /* unavailable */ }
    return null;
  }

  /** Normalizes Liked Songs / Obsidian synthetic contexts to the real URI Spotify's ShuffleAPI expects. */
  private resolveShuffleContext(contextUri?: string): string {
    const raw = contextUri || this.snapshot().contextUri;
    if (!raw) return "";
    if (raw === "spotify:collection:tracks") {
      const user = String(S()?.Platform?.username ?? S()?.Platform?.Session?.username ?? "");
      if (user) return `spotify:user:${user}:collection`;
      const active = this.snapshot().contextUri;
      if (/:collection(:tracks)?$/.test(active)) return active;
    }
    return fromOwnContext(raw);
  }

  /** Native Spotify shuffle mode (off / shuffle / smart) for the given or active context. */
  async getShuffleMode(contextUri?: string): Promise<NativeShuffleMode> {
    const snap = this.snapshot();
    const target = this.resolveShuffleContext(contextUri);
    const active = this.resolveShuffleContext(snap.contextUri);
    if (!target || target === active) return snap.shuffleMode;
    const api = this.shuffleApi();
    if (typeof api?.getShuffle === "function") {
      try { return NUM_TO_SHUFFLE(await api.getShuffle(target)); } catch { /* fall through */ }
    }
    return snap.shuffleMode;
  }
  /** Native Spotify available shuffle modes for the given or active context. */
  async getAvailableShuffleModes(contextUri?: string): Promise<NativeShuffleMode[]> {
    const snap = this.snapshot();
    const target = this.resolveShuffleContext(contextUri);
    const api = this.shuffleApi();
    if (target && typeof api?.getAvailableShuffleModes === "function") {
      try {
        const list = await api.getAvailableShuffleModes(target);
        if (Array.isArray(list) && list.length) {
          const out: NativeShuffleMode[] = [];
          for (const v of list) { const m = NUM_TO_SHUFFLE(v); if (!out.includes(m)) out.push(m); }
          return out;
        }
      } catch { /* fall through */ }
    }
    return snap.canSmartShuffle ? ["off", "shuffle", "smart"] : ["off", "shuffle"];
  }
  /** Sets Spotify's native shuffle mode directly. Never simulates Smart Shuffle or modifies the queue. */
  async setShuffleMode(mode: NativeShuffleMode, contextUri?: string): Promise<boolean> {
    const target = this.resolveShuffleContext(contextUri);
    const api = this.shuffleApi();
    if (target && typeof api?.setShuffle === "function") {
      try {
        await api.setShuffle(target, SHUFFLE_TO_NUM[mode]);
        this.events.emit("shuffle", { contextUri: target, mode });
        this.syncStateSoon();
        return true;
      } catch (e) {
        console.warn("[Obsidian] native ShuffleAPI.setShuffle failed", e);
        if (mode === "smart") return false;
      }
    }
    if (mode === "smart") return false;
    safe(() => S()?.Player?.setShuffle?.(mode === "shuffle"), undefined);
    this.syncStateSoon();
    return true;
  }
  /** Cycles through Spotify's natively available shuffle modes for the given or active context. */
  async cycleShuffleMode(contextUri?: string): Promise<NativeShuffleMode> {
    const [cur, avail] = await Promise.all([this.getShuffleMode(contextUri), this.getAvailableShuffleModes(contextUri)]);
    const order: NativeShuffleMode[] = (["off", "shuffle", "smart"] as const).filter((m) => avail.includes(m));
    const next = order.length ? order[(order.indexOf(cur) + 1) % order.length] : cur === "off" ? "shuffle" : "off";
    const ok = await this.setShuffleMode(next, contextUri);
    return ok ? next : cur;
  }
  cycleRepeat(): void {
    const cur = safe(() => Number(S()?.Player?.getRepeat?.()) || 0, 0) as RepeatMode;
    safe(() => S()?.Player?.setRepeat?.(((cur + 1) % 3) as RepeatMode), undefined);
    this.syncStateSoon();
  }
  setVolume(v: number): void {
    safe(() => S()?.Player?.setVolume?.(Math.max(0, Math.min(1, v))), undefined);
    this.syncStateSoon();
  }
  private volumeBeforeMute = 0;
  /** Spicetify's own toggleMute clicks a button that current Spotify no longer has, so it silently does nothing. */
  toggleMute(): void {
    const s = this.snapshot();
    if (s.muted || s.volume <= 0) this.setVolume(this.volumeBeforeMute || 0.5);
    else { this.volumeBeforeMute = s.volume; this.setVolume(0); }
    this.syncStateSoon();
  }
  toggleHeart(): void {
    safe(() => S()?.Player?.toggleHeart?.(), undefined);
    this.syncStateSoon();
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

  /**
   * Plays a list from a page. `rows` null plays the context in Spotify's own order; otherwise the player gets exactly the shown
   * order (sorted or filtered), still attributed to the same context.
   */
  async playList(contextUri: string, rows: { uri: string; uid?: string }[] | null, start: { uri: string; uid?: string; index: number } | null): Promise<boolean> {
    const P = S()?.Platform?.PlayerAPI;
    if (typeof P?.play !== "function") return false;
    try {
      // Spotify resolves a playlist or album address itself and ignores `pages` sent with it, so another order needs a context of its own.
      const context = rows ? { uri: OWN_CONTEXT + contextUri.replace(/^spotify:/, ""), pages: [{ items: rows.map((r) => ({ uri: r.uri })) }] } : { uri: contextUri };
      await P.play(context, {}, start ? { skipTo: { uri: start.uri, ...(start.uid && !rows ? { uid: start.uid } : {}), index: start.index } } : {});
      return true;
    } catch (e) {
      console.warn("[Obsidian] playList failed", e);
      return false;
    }
  }

  /* ---------------- Spotify Connect (real devices; the native popover cannot be anchored to our hidden bar) ---------------- */
  /** Playback state without building a full snapshot (called on every progress tick). */
  isPaused(): boolean {
    const P = S()?.Player;
    return safe(() => P?.data?.isPaused ?? (P?.isPlaying ? !P.isPlaying() : true), true);
  }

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

  /* ---------------- artist metadata ---------------- */
  /** One request per artist serves portrait, listeners and biography. */
  private overview(uri: string): Promise<any> {
    return this.remote.get(`artist:${uri}`, 6 * 3_600_000, async () => {
      const G = S()?.GraphQL;
      if (typeof G?.Request !== "function" || !G?.Definitions?.queryArtistOverview) return null;
      const r = await G.Request(G.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true });
      if (r?.errors && !r?.data?.artistUnion) throw Object.assign(new Error("artist lookup failed"), { errors: r.errors });
      const a = r?.data?.artistUnion;
      return a ? { avatar: a.visuals?.avatarImage?.sources ?? [], stats: a.stats ?? {}, bio: a.profile?.biography?.text ?? null, verified: a.profile?.verified === true } : null;
    });
  }
  /** Real artist portrait via Spicetify.GraphQL (the client's own session). "" when unavailable. */
  artistImage(uri: string): Promise<string> {
    const id = trackId(uri);
    if (!id) return Promise.resolve("");
    const stored = this.storedArtistImages()[id];
    if (stored) return Promise.resolve(stored);
    return this.overview(uri).then((a) => {
      const url = pickImage(a?.avatar);
      if (url) this.rememberArtistImage(id, url);
      return url;
    }).catch(() => "");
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

  /** Cover art through Spotify's own GraphQL session (the v1 REST endpoint rejects the desktop client). "" when unavailable. */
  private cover(uri: string, def: "getTrack" | "getAlbum"): Promise<string> {
    return this.remote.get(`cover:${uri}`, 24 * 3_600_000, async () => {
      const G = S()?.GraphQL;
      if (typeof G?.Request !== "function" || !G?.Definitions?.[def]) return "";
      const r = await G.Request(G.Definitions[def], def === "getTrack" ? { uri } : { uri, locale: "", offset: 0, limit: 1 });
      if (r?.code === 429 || r?.status === 429 || (r?.errors && !r?.data)) throw Object.assign(new Error(String(r?.errors?.[0]?.message ?? "cover lookup failed")), { status: r?.code ?? r?.status });
      return pickImage(def === "getTrack" ? r?.data?.trackUnion?.albumOfTrack?.coverArt?.sources : r?.data?.albumUnion?.coverArt?.sources);
    }).catch(() => "");
  }
  trackImage(uri: string): Promise<string> { return /^spotify:track:/.test(uri) ? this.cover(uri, "getTrack") : Promise.resolve(""); }
  albumImage(uri: string): Promise<string> { return /^spotify:album:/.test(uri) ? this.cover(uri, "getAlbum") : Promise.resolve(""); }

  /** Real artist metadata from Spotify's own GraphQL (monthly listeners, followers, bio). Nothing is invented: missing fields stay null. */
  artistInfo(uri: string): Promise<ArtistInfo | null> {
    return this.overview(uri).then((a) => {
      if (!a) return null;
      const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
      const bio = typeof a.bio === "string" ? sanitizeText(decodeEntities(a.bio.replace(/<[^>]+>/g, "")), 1200) : "";
      return { monthlyListeners: n(a.stats?.monthlyListeners), followers: n(a.stats?.followers), bio: bio || null, verified: a.verified };
    }).catch(() => null);
  }

  /** Album facts (year, type, track count, total duration when all tracks are known). */
  albumInfo(uri: string): Promise<AlbumInfo | null> {
    return this.remote.get<AlbumInfo | null>(`album:${uri}`, 6 * 3_600_000, async () => {
      const G = S()?.GraphQL;
      if (typeof G?.Request !== "function" || !G?.Definitions?.getAlbum) return null;
      const a = (await G.Request(G.Definitions.getAlbum, { uri, locale: "", offset: 0, limit: 50 }))?.data?.albumUnion;
      if (!a) return null;
      const total = Number(a.tracksV2?.totalCount) || 0;
      const items: any[] = a.tracksV2?.items ?? [];
      const ms = items.reduce((n, i) => n + (Number(i?.track?.duration?.totalMilliseconds) || 0), 0);
      const year = Number(a.date?.year) || Number(String(a.date?.isoString ?? "").slice(0, 4)) || null;
      return { type: String(a.type ?? "").toUpperCase(), year, tracks: total || null, durationMs: items.length === total && ms > 0 ? ms : null };
    }).catch(() => null);
  }

  private artistImages: Record<string, string> | null = null;
  private storedArtistImages(): Record<string, string> {
    if (this.artistImages) return this.artistImages;
    try {
      this.artistImages = JSON.parse(localStorage.getItem("obsidian:artist-img") || "{}") || {};
    } catch {
      this.artistImages = {};
    }
    return this.artistImages!;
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
  prefetchArtists(snap: PlayerSnapshot = this.snapshot()): void {
    for (const a of snap.track?.artists ?? []) if (a.uri) void this.artistImage(a.uri);
  }

  /* ---------------- queue ---------------- */
  queue(): QueueSnapshot {
    const live = this.liveQueue(), known = this.fetchedQueue;
    // After start Spicetify.Queue and the current track lag behind PlayerAPI.getQueue by up to a second: use its answer meanwhile.
    return known && !live.next.length && (!live.current || known.current?.uri === live.current.uri) ? known : live;
  }
  private fetchedQueue: QueueSnapshot | null = null;

  private liveQueue(): QueueSnapshot {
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
    const my = ++this.queueReq;
    let snap = this.liveQueue(), fetched: QueueSnapshot | null = null;
    const api = s?.Platform?.PlayerAPI;
    if (snap.next.length === 0 && typeof api?.getQueue === "function") {
      try {
        const r = await api.getQueue();
        const map = (arr: any[]) => (Array.isArray(arr) ? arr : []).map(normalizeTrack).filter((t): t is Track => !!t && !t.uri.startsWith("spotify:delimiter"));
        const next = [...map(r?.queued), ...map(r?.nextUp)];
        const current = normalizeTrack(r?.current) ?? snap.current;
        if (next.length > 0 || current) snap = this.finishQueue(current, next, map(r?.prevTracks));
        if (next.length) fetched = snap;
      } catch {
        /* keep sync snapshot */
      }
    }
    if (my !== this.queueReq) return snap; // a newer read is on its way: never announce an older queue after it
    this.fetchedQueue = fetched;
    const sig = `${snap.current?.uid ?? snap.current?.uri}|${this.snapshot().repeat}|${snap.next.map((t) => t.uid ?? t.uri).join(",")}`;
    if (sig !== this.lastQueueSig) {
      this.lastQueueSig = sig;
      this.preload(snap.next[0]?.image);
      this.events.emit("queue", snap);
    }
    return snap;
  }

  private preloaded = "";
  /** Decodes the next cover ahead of time so a track change does not flash an empty tile. */
  private preload(url?: string): void {
    if (!url || url === this.preloaded || typeof Image === "undefined") return;
    this.preloaded = url;
    const img = new Image();
    img.decoding = "async";
    img.src = url;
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
    if (cached && Date.now() < (this.lyricsExpiry.get(id) ?? Infinity)) return cached;
    const inflight = this.lyricsReq.get(id);
    if (inflight) return inflight;

    const resolvedMeta = meta ?? (this.snapshot().track?.id === id ? this.snapshot().track : null);
    const s = S();
    let uncertain = false;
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

      uncertain = hadError;
      if (hadNone) return { status: "none" };
      if (hadError) return { status: "error" };
      return { status: "unavailable" };
    })();
    this.lyricsReq.set(id, p);
    let r: LyricsResult;
    try { r = await p; } finally { this.lyricsReq.delete(id); }
    if (r.status !== "error") {
      this.lyricsCache.set(id, r);
      // "No lyrics" while one provider was unreachable is not final: ask again after two minutes.
      if (r.status === "none" && uncertain) this.lyricsExpiry.set(id, Date.now() + 120_000); else this.lyricsExpiry.delete(id);
      if (this.lyricsCache.size > 60) this.lyricsCache.delete(this.lyricsCache.keys().next().value as string);
    }
    return r;
  }
  lyricsCacheSize(): number {
    return this.lyricsCache.size;
  }
  /** The user asked to try again: do not make them wait for the automatic back-off. */
  retryRemote(): void { this.restUntil = 0; this.remote.allowRetry(""); }

  clearCaches(): void {
    this.lyricsCache.clear();
    this.lyricsExpiry.clear();
    this.remote.clear();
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
  /** The query part of the address, "?…" or "". */
  search(): string {
    return String(S()?.Platform?.History?.location?.search ?? "");
  }
  /** Changes the address without a new history entry, so Back skips it. */
  replacePath(path: string): void {
    S()?.Platform?.History?.replace?.(path);
  }
  uriToPath(uri: string): string | null {
    if (uri === "spotify:collection:tracks" || uri.endsWith(":collection")) return "/collection/tracks";
    const m = /^spotify:(artist|album|playlist|track|show|episode|user|genre|page|section):([^:]+)/.exec(uri);
    if (!m) return null;
    if (m[1] === "page") return `/genre/${m[2]}`;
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

  /** Recently played tracks via Spotify's own API. Rejects when Spotify cannot be reached and nothing is cached. */
  recentlyPlayed(limit = 20): Promise<Track[]> {
    const n = Math.max(20, limit);
    return this.remote.get(`recent:${n}`, 60_000, async () => {
      const P = S()?.Platform;
      if (typeof P?.RecentsAPI?.getContents === "function") { // current clients: a mixed list with group headers, playlists and episodes
        const items = (await P.RecentsAPI.getContents(0, Math.max(50, n * 2)))?.items?.items;
        const seen = new Set<string>();
        const tracks = toTracks((Array.isArray(items) ? items : []).filter((x: any) => x?.type === "track" && x.name)
          .map((x: any) => ({ uri: x.uri, name: x.name, artists: x.contributors, album: { name: x.parent?.name, uri: x.parent?.uri }, images: x.images, duration_ms: Number(x.duration) * 1000 })))
          .filter((tr) => !seen.has(tr.uri) && !!seen.add(tr.uri));
        if (tracks.length) return tracks;
      }
      const api = P?.HistoryAPI ?? P?.RecentlyPlayedAPI;
      return toTracks(typeof api?.getRecentlyPlayed === "function" ? await api.getRecentlyPlayed({ limit: n }) : await this.rest(`me/player/recently-played?limit=${Math.min(50, n)}`));
    }).then((l) => l.slice(0, limit));
  }

  /** Liked songs via LibraryAPI. Rejects when Spotify cannot be reached and nothing is cached. */
  likedTracks(limit = 20): Promise<Track[]> {
    const n = Math.max(25, limit);
    return this.remote.get(`liked:${n}`, 5 * 60_000, async () => {
      const lib = S()?.Platform?.LibraryAPI;
      return typeof lib?.getTracks === "function" ? toTracks(await lib.getTracks({ limit: n, offset: 0 })) : [];
    }).then((l) => l.slice(0, limit));
  }

  /** User library items (playlists, albums, artists) via LibraryAPI / RootlistAPI. Rejects when unreachable and nothing is cached. */
  libraryItems(kind: "all" | "playlists" | "albums" | "artists" = "all", limit = 24): Promise<SpotifyEntity[]> {
    const n = kind === "all" ? Math.ceil(Math.max(limit, 50) / 50) * 50 : Math.max(200, limit); // callers asking for 24, 48 and 50 items share one request
    return this.remote.get(`library:${kind}:${n}`, 5 * 60_000, () => this.fetchLibrary(kind, n)).then((l) => l.slice(0, limit));
  }

  /** Library entries as Spotify delivers them (dates, owner, pin), shared by everything that lists the library. */
  libraryRaw(limit = 200): Promise<any[]> {
    return this.remote.get(`library:raw:${limit}`, 60_000, async () => {
      const r = (await S()?.Platform?.LibraryAPI?.getContents?.({ limit, offset: 0, filters: [] }))?.items;
      return Array.isArray(r) ? r : [];
    });
  }

  private async fetchLibrary(kind: "all" | "playlists" | "albums" | "artists", limit: number): Promise<SpotifyEntity[]> {
    const P = S()?.Platform;
    if (typeof P?.LibraryAPI?.getContents === "function") {
      // Spotify's numeric filter ids are positions that change between accounts and versions ("0" meant artists, then albums),
      // so the type comes from the item itself. Pinned items are always first, whatever the library size.
      const items = await this.libraryRaw(limit);
      const type = kind.slice(0, -1);
      const out = toEntities(kind === "all" ? items : items.filter((x) => (x?.type ?? String(x?.uri).split(":")[1]) === type));
      if (out.length || items.length) return out;
    }
    if ((kind === "all" || kind === "playlists") && typeof P?.RootlistAPI?.getContents === "function") return toEntities((await P.RootlistAPI.getContents({ limit }))?.items);
    return [];
  }

  /* ---------------- Spotify GraphQL first, public REST only as a fallback ---------------- */
  /** Runs one of Spotify's own GraphQL queries. undefined when this client does not have it; rejects on a failed answer. */
  async query(def: string, variables: Record<string, unknown>): Promise<any> {
    const G = S()?.GraphQL;
    if (typeof G?.Request !== "function" || !G?.Definitions?.[def]) return undefined;
    const r = await G.Request(G.Definitions[def], variables);
    if (!r?.data) throw Object.assign(new Error(String(r?.errors?.[0]?.message ?? r?.message ?? `${def} failed`)), { status: r?.code ?? r?.status });
    return r.data;
  }

  /** Some queries only exist once Spotify has loaded the code of their page; that page is opening underneath, so wait for it. */
  async queryWhenReady(def: string, variables: Record<string, unknown>, ms = 6000): Promise<any> {
    for (const end = Date.now() + ms; !S()?.GraphQL?.Definitions?.[def] && Date.now() < end;) await new Promise((r) => setTimeout(r, 40));
    return this.query(def, variables);
  }

  private restUntil = 0;
  /**
   * api.spotify.com refuses the desktop client: CosmosAsync then *resolves* with `{ code: 429 }`. That is an error, not an empty
   * answer, and it says nothing about Spotify's own APIs, so it pauses REST only (no `status`, which would pause the whole cache).
   */
  private async rest(path: string): Promise<any> {
    const get = S()?.CosmosAsync?.get;
    if (typeof get !== "function") return null;
    if (Date.now() < this.restUntil) throw new RemoteError("failed", "REST paused");
    const r = await Promise.resolve(get.call(S().CosmosAsync, `https://api.spotify.com/v1/${path}`)).catch((e: any) => ({ code: Number(e?.status ?? e?.code) || 500 }));
    const code = Number(r?.code ?? r?.status) || 0;
    if (code === 429) this.restUntil = Date.now() + 5 * 60_000;
    if (code >= 400) throw new RemoteError("failed", `REST HTTP${code}`); // no bare "429": the cache would read it as a pause for everything
    return r;
  }

  /** Catalogue search (tracks, albums, artists, playlists): Spotify's best hits first, then interleaved so every type stays visible. Rejects when unreachable. */
  searchEntities(query: string, limit = 12): Promise<SpotifyEntity[]> {
    const qStr = query.trim().toLowerCase();
    if (!qStr) return Promise.resolve([]);
    return this.remote.get(`search:${qStr}`, 10 * 60_000, async () => {
      const vars = { searchTerm: qStr, offset: 0, limit: 20, numberOfTopResults: 20, includeAudiobooks: false, includeArtistHasConcertsField: false, includePreReleases: false, includeAlbumPreReleases: false, includeEpisodeContentRatingsV2: false, includeLocalConcertsField: false, includeAuthors: false, sectionFilters: ["GENERIC"] };
      // The quick-search query is there from the start; searchDesktop only exists once the search page has been opened.
      const found = (await this.query("searchModalResults", vars) ?? await this.query("searchDesktop", vars))?.searchV2;
      let top: SpotifyEntity[] = [], lists: SpotifyEntity[][];
      if (found) {
        const map = (items: any): SpotifyEntity[] => (Array.isArray(items) ? items : []).map((x: any) => gqlEntity(x?.item?.data ?? x?.data)).filter((e): e is SpotifyEntity => !!e);
        top = map(found.topResultsV2?.itemsV2);
        lists = [map(found.tracksV2?.items), map(found.artists?.items), map(found.albumsV2?.items), map(found.playlists?.items)];
      } else {
        const res = await this.rest(`search?q=${encodeURIComponent(qStr)}&type=track,album,artist,playlist&limit=10`);
        lists = ["track", "artist", "album", "playlist"].map((type) => (res?.[`${type}s`]?.items ?? []).filter((it: any) => it?.uri).map((it: any) => restEntity(it, type)));
      }
      const out = new Map<string, SpotifyEntity>(top.map((e) => [e.uri, e]));
      for (let i = 0; i < 10; i++) for (const l of lists) if (l[i] && !out.has(l[i].uri)) out.set(l[i].uri, l[i]);
      return [...out.values()];
    }).then((l) => l.slice(0, limit));
  }

  /** New releases from artists the user follows (Spotify's "What's New"), refreshed at most every 30 minutes. Rejects when unreachable and nothing is cached. */
  newReleases(limit = 12): Promise<SpotifyEntity[]> {
    return this.remote.get("releases", 30 * 60_000, async () => {
      const feed = (await this.query("queryWhatsNewFeed", { offset: 0, limit: 20, onlyUnPlayedItems: false, includedContentTypes: ["ALBUM"] }))?.whatsNewFeedItems;
      if (feed) return (Array.isArray(feed.items) ? feed.items : []).map((x: any) => gqlEntity(x?.content?.data)).filter((e: SpotifyEntity | null): e is SpotifyEntity => !!e);
      const res = await this.rest("browse/new-releases?limit=20");
      return (Array.isArray(res?.albums?.items) ? res.albums.items : []).filter((a: any) => a?.uri).map((a: any) => restEntity(a, "album"));
    }).then((l) => l.slice(0, limit));
  }

  /** Name, subtitle and cover for a known URI (custom shortcuts, untitled history). null when Spotify has no answer. */
  describe(uri: string): Promise<SpotifyEntity | null> {
    const m = /^spotify:(track|album|artist|playlist|show|episode):([A-Za-z0-9]+)$/.exec(uri);
    if (!m) return Promise.resolve(null);
    return this.remote.get<SpotifyEntity | null>(`entity:${uri}`, 6 * 3_600_000, async () => {
      const api = S()?.Platform?.PlaylistAPI;
      const [, type, id] = m;
      if (type === "playlist" && typeof api?.getMetadata === "function") {
        const r = await api.getMetadata(uri);
        return r?.name ? { uri, type, name: sanitizeText(String(r.name)), subtitle: sanitizeText(String(r.owner?.displayName ?? "")), image: safeImageUrl(r.images?.[0]?.url ?? "") } : null;
      }
      const data = type === "track" ? (await this.query("getTrack", { uri }))?.trackUnion
        : type === "album" ? (await this.query("getAlbum", { uri, locale: "", offset: 0, limit: 1 }))?.albumUnion
        : type === "artist" ? (await this.query("queryArtistOverview", { uri, locale: "", includePrerelease: true }))?.artistUnion : null;
      const known = gqlEntity(data ? { ...data, uri } : null);
      if (known) return known;
      const r = await this.rest(`${type}s/${id}`);
      return r?.name ? restEntity({ ...r, uri }, type) : null;
    }).catch(() => null);
  }
}

/** Track, album, artist or playlist as Spotify's GraphQL returns it. */
function gqlEntity(d: any): SpotifyEntity | null {
  const uri = String(d?.uri ?? "");
  const type = /^spotify:(track|album|artist|playlist):/.exec(uri)?.[1];
  const name = sanitizeText(String(d?.name ?? d?.profile?.name ?? ""));
  if (!type || !name) return null;
  const artists: any[] = [...(d.artists?.items ?? []), ...(d.firstArtist?.items ?? []), ...(d.otherArtists?.items ?? [])];
  return {
    uri, type, name,
    subtitle: sanitizeText(artists.map((a) => a?.profile?.name).filter(Boolean).join(", ") || String(d.ownerV2?.data?.name ?? "")),
    image: pickImage(d.albumOfTrack?.coverArt?.sources ?? d.coverArt?.sources ?? d.visuals?.avatarImage?.sources ?? d.images?.items?.[0]?.sources),
  };
}

function restEntity(it: any, type: string): SpotifyEntity {
  return {
    uri: String(it.uri), type,
    name: sanitizeText(String(it.name ?? "")),
    subtitle: sanitizeText(String(it.artists?.map((a: any) => a?.name).filter(Boolean).join(", ") || it.owner?.display_name || it.publisher || "")),
    image: safeImageUrl(it.images?.[0]?.url ?? it.album?.images?.[0]?.url ?? ""),
  };
}

/** Smallest cover of at least 160 px (sharp in lists, cheap to decode). */
function pickImage(sources: any): string {
  const src: any[] = Array.isArray(sources) ? sources : [];
  const pick = [...src].sort((x, y) => (x?.width ?? 0) - (y?.width ?? 0)).find((i) => (i?.width ?? 0) >= 160) ?? src[0];
  return safeImageUrl(pick?.url ?? "");
}

function toTracks(res: any): Track[] {
  const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
  return items.map((x: any) => normalizeTrack(x?.track ?? x)).filter((t: Track | null): t is Track => !!t);
}

function toEntities(items: any): SpotifyEntity[] {
  return (Array.isArray(items) ? items : []).filter((it) => it?.uri).map((it) => ({
    uri: String(it.uri),
    name: sanitizeText(String(it.name ?? it.title ?? "")),
    subtitle: sanitizeText(String(it.owner?.displayName ?? it.owner?.name ?? it.artists?.[0]?.name ?? "")),
    image: safeImageUrl(it.images?.[0]?.url ?? it.coverArt?.sources?.[0]?.url ?? ""),
    type: String(it.type ?? String(it.uri).split(":")[1] ?? "item"),
    pinned: !!it.pinned,
  }));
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
