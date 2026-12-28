/**
 * Radar's reads. Nothing here runs until the Radar view (or the artist page, for the shared overview) asks: no polling,
 * no background scanning. Requests are shared, cached and backed off by the client-wide RemoteCache.
 */
import type { RemoteCache } from "../platform/remote.ts";
import type { KV } from "../state/store.ts";
import { request, RadarError, type Operation, type RadarErrorKind } from "./api.ts";
import { mergeConcerts } from "./logic.ts";
import { concertItems, merchItems, parseAlbumFacts, parseConcertDetail, parseOverview, parsePreReleaseLookup, releaseItems, type AlbumFacts } from "./parse.ts";
import { RadarStore, type Seen } from "./store.ts";
import type { RadarConcert, RadarConcertDetail, RadarMerch, RadarOverview, RadarRelease, RadarUpcoming } from "./types.ts";

export interface RadarSettings { cache: boolean; ttlMin: number; notifications: boolean }
export interface RadarDeps {
  remote: RemoteCache;
  kv: KV;
  settings: () => RadarSettings;
  locale: () => string;
  /** Says that reads found something new, when the user asked for notifications. */
  announce: (artist: string, fresh: number) => void;
  now?: () => number;
}

export interface Loaded { data: RadarOverview; at: number }

/** The one overview request, shared by the artist page and Radar, so opening Radar usually costs nothing. */
export function overviewRaw(remote: RemoteCache, uri: string, locale: string, ttlMs: number, wait = false): Promise<any> {
  return remote.get(`overview:${uri}:${locale}`, ttlMs, async () => {
    const data = await request("queryArtistOverview", { uri, locale, preReleaseV2: false, includePreReleases: true, includeAlbumPreReleases: true });
    return { data, at: Date.now() };
  }, { wait });
}

export const errorKind = (e: unknown): RadarErrorKind | "backoff" => {
  if (e instanceof RadarError) return e.kind;
  const k = (e as { kind?: string })?.kind;
  return k === "timeout" ? "timeout" : k === "backoff" || k === "rate-limited" ? "backoff" : "network";
};

export class RadarService {
  readonly store: RadarStore;
  private deps: RadarDeps;
  /** Answers already compared with history, so one read is never counted twice. */
  private observed = new WeakSet<object>();

  constructor(deps: RadarDeps) { this.deps = deps; this.store = new RadarStore(deps.kv); }

  private now(): number { return this.deps.now?.() ?? Date.now(); }
  get ttl(): number { return this.deps.settings().ttlMin * 60_000; }

  /** What can be shown at once without any request: this session's answer, else the one stored on this computer. */
  peek(uri: string): Loaded | null {
    const locale = this.deps.locale();
    const raw = this.deps.remote.peek<{ data: unknown; at: number }>(`overview:${uri}:${locale}`);
    if (raw) { const data = parseOverview(raw.data); if (data) { this.keep(uri, raw, data); return { data, at: raw.at }; } }
    if (!this.deps.settings().cache) return null;
    const c = this.store.cached(uri, locale);
    return c ? { data: c.data, at: c.at } : null;
  }
  isFresh(at: number): boolean { return this.now() - at < this.ttl; }

  async overview(uri: string): Promise<Loaded> {
    const raw = await overviewRaw(this.deps.remote, uri, this.deps.locale(), this.ttl, true);
    const data = parseOverview(raw.data);
    if (!data) throw new RadarError("malformed", "queryArtistOverview");
    this.keep(uri, raw, data);
    return { data, at: raw.at };
  }

  private keep(uri: string, raw: { data: unknown; at: number }, data: RadarOverview): void {
    if (this.observed.has(raw)) return;
    this.observed.add(raw);
    this.note(uri, data.name, { overview: data });
    if (this.deps.settings().cache) this.store.cache({ uri, locale: this.deps.locale(), at: raw.at, data });
  }

  private note(uri: string, name: string, obs: Parameters<RadarStore["observe"]>[1]): void {
    const fresh = this.store.observe(uri, obs, this.now());
    if (fresh && this.deps.settings().notifications) this.deps.announce(name, fresh);
  }

  seen(uri: string): Seen | null { return this.store.seen(uri); }

  private read<T>(key: string, op: Operation, variables: Record<string, unknown>, parse: (data: any) => T | null, ttlMs = this.ttl): Promise<T> {
    return this.deps.remote.get(`radar:${key}`, ttlMs, async () => {
      const out = parse(await request(op, variables));
      if (out === null) throw new RadarError("malformed", op);
      return out;
    }, { wait: true });
  }

  /** The full list (the overview holds only the first ten). `nearby` also asks Spotify which events are near you. */
  async concerts(uri: string, name: string, nearby: boolean): Promise<{ all: RadarConcert[]; near: RadarConcert[]; place: string }> {
    let real = false;
    const out = await this.read(`concerts:${uri}:${nearby}`, "ArtistConcerts", { artistUri: uri, includeNearby: nearby }, (d) => {
      const items = d?.concerts?.concerts?.items;
      if (!Array.isArray(items)) return null;
      real = true;
      const near = d.nearby?.concerts;
      return { all: mergeConcerts(concertItems(items)), near: concertItems(near?.items ?? near?.concerts?.items), place: String(d.nearby?.locationName ?? "").slice(0, 80) };
    });
    if (real) this.note(uri, name, { concerts: out.all });
    return out;
  }

  concert(uri: string): Promise<RadarConcertDetail> {
    return this.read(`concert:${uri}`, "concert", { uri, authenticated: true }, parseConcertDetail);
  }
  preRelease(uri: string): Promise<RadarUpcoming> {
    return this.read(`pre:${uri}`, "albumPreRelease", { uri }, parsePreReleaseLookup);
  }
  album(uri: string): Promise<AlbumFacts> {
    return this.read(`album:${uri}:${this.deps.locale()}`, "getAlbum", { uri, locale: this.deps.locale(), limit: 50, offset: 0 }, parseAlbumFacts);
  }

  async albumMerch(artist: string, name: string, album: { uri: string; name: string }): Promise<RadarMerch[]> {
    let real = false;
    const out = await this.read(`merch:${album.uri}`, "queryAlbumMerch", { uri: album.uri, albumUri: album.uri }, (d) => {
      const a = d?.albumUnion;
      if (!a) return null;
      real = true;
      return merchItems(a.merch?.items, album);
    });
    if (real) this.note(artist, name, { merch: { source: album.uri, items: out } });
    return out;
  }

  discography(uri: string, offset: number, limit = 50): Promise<{ items: RadarRelease[]; total: number }> {
    return this.read(`disco:${uri}:${offset}`, "queryArtistDiscographyAll", { uri, offset, limit, order: "DATE_DESC" }, (d) => {
      const all = d?.artistUnion?.discography?.all;
      return Array.isArray(all?.items) ? { items: releaseItems(all.items), total: Number(all.totalCount) || 0 } : null;
    });
  }

  /** A retry asked for by the user: this artist's answers are stale again and per-key back-off is lifted. */
  refresh(uri: string): void {
    this.deps.remote.invalidate(`overview:${uri}`);
    this.deps.remote.invalidate("radar:");
  }
}
