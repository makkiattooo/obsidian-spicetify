/**
 * Parts of the Spotify client that Obsidian's own menus, profile, downloads and settings use. Every value comes from the client and every
 * change goes through it; a method the installed version does not have is reported as missing instead of being imitated.
 */
import { Emitter, Scope } from "../core/lifecycle.ts";
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import type { SpotifyPlatform } from "./spotify.ts";

const S = (): any => (globalThis as any).Spicetify;
const P = (): any => S()?.Platform;
const image = (u: unknown): string => { const s = String(u ?? ""); return safeImageUrl(s.startsWith("spotify:image:") ? `https://i.scdn.co/image/${s.slice(14)}` : s); };
const biggest = (l: any): string => image([...(Array.isArray(l) ? l : l?.sources ?? [])].sort((a, b) => (b?.width ?? 0) - (a?.width ?? 0))[0]?.url);

export interface Me { uri: string; id: string; name: string; image: string; product: string }
export interface FeedItem { id: string; uri: string; name: string; by: string; image: string; date: string; kind: "album" | "episode"; isNew: boolean }
export interface Friend { uri: string; name: string; image: string; at: number; track: string; trackUri: string; artist: string; context: string; contextUri: string }
export interface ProfileInfo { uri: string; name: string; image: string; followers: number | null; following: number | null; playlists: { uri: string; name: string; image: string; followers: number | null; owner: string }[]; self: boolean; isFollowing: boolean | null }
export interface Person { uri: string; name: string; image: string; followers: number | null; following: boolean | null }
export type Offline = "no" | "waiting" | "downloading" | "yes";
export interface DownloadProgress { syncing: boolean; percentage: number; currentItem: number; totalItems: number }
export interface DownloadEntry { uri: string; name: string; by: string; image: string; state: Offline; kind: string }
export interface DownloadSummary { active: number; waiting: number; done: number; failed: number; percent: number | null; currentItem: number; totalItems: number }

export class ClientServices {
  readonly events = new Emitter<{ private: boolean; downloads: { uri: string; state: Offline } | null; progress: { done: number; total: number; percent: number } | null; downloadError: string }>();
  private scope = new Scope("client");
  private privateOn: boolean | null = null;
  private seen = new Map<string, Offline>();
  /** Lists that are kept offline, from Spotify's own overview. */
  private lists = new Set<string>();
  private watched = new Set<string>();
  private progress = new Map<string, DownloadProgress>();
  private totalProg: DownloadProgress | null = null;
  private failed = new Set<string>();
  private spotify: SpotifyPlatform;
  constructor(spotify: SpotifyPlatform) { this.spotify = spotify; }

  /** Spotify adds these services some time after the page starts, so a missing one is looked for again for a while. */
  init(tries = 40): void {
    if (!this.linked.session) this.linked.session = this.linkSession();
    if (!this.linked.offline) this.linked.offline = this.linkOffline();
    if ((!this.linked.session || !this.linked.offline) && tries > 0) this.scope.timeout(() => this.init(tries - 1), 500);
  }
  private linked = { session: false, offline: false };
  private linkSession(): boolean {
    const api = P()?.PrivateSessionAPI;
    if (typeof api?.subscribeToPrivateSession !== "function") return false;
    try {
      const off = api.subscribeToPrivateSession((v: boolean) => { if (this.privateOn === !!v) return; this.privateOn = !!v; this.events.emit("private", !!v); });
      if (typeof off === "function") this.scope.add(off);
    } catch { /* not in this version */ }
    return true;
  }
  private linkOffline(): boolean {
    const ev = P()?.OfflineAPI?.getEvents?.();
    if (typeof ev?.addListener !== "function") return false;
    const on = (type: string, fn: (d: any) => void) => { const f = (e: any) => fn(e?.data ?? e); ev.addListener(type, f); this.scope.add(() => ev.removeListener?.(type, f)); };
    void this.refreshLists();
    on("update_total_progress", (d) => {
      const x = d?.progress, total = Number(x?.totalItems) || 0, done = Number(x?.currentItem) || 0;
      const pct = Number.isFinite(Number(x?.percentage)) ? Math.round(Number(x.percentage)) : total ? Math.round((done / total) * 100) : 0;
      const syncing = !!x?.syncing && (total > 0 || pct < 100);
      this.totalProg = syncing ? { syncing: true, percentage: pct, currentItem: done, totalItems: total } : null;
      this.events.emit("progress", syncing ? { done, total, percent: pct } : null);
    });
    on("error", (d) => { if (d?.uri) this.failed.add(d.uri); this.events.emit("downloadError", String(d?.uri ?? "")); });
    return true;
  }

  // ---- account
  me(): Promise<Me> {
    return this.spotify.remote.get("client:me", 3_600_000, async () => {
      const u = await P().UserAPI.getUser();
      const id = String(u?.username ?? P().username ?? "");
      return { id, uri: String(u?.uri ?? `spotify:user:${id}`), name: sanitizeText(u?.displayName ?? id, 80), image: biggest(u?.images), product: String(P().initialProductState?.product ?? P().initialProductState?.catalogue ?? "") };
    });
  }
  privateSession(): boolean | null { return typeof P()?.PrivateSessionAPI?.setPrivateSession === "function" ? !!this.privateOn : null; }
  async setPrivate(on: boolean): Promise<void> { await P().PrivateSessionAPI.setPrivateSession(on); }
  canLogout(): boolean { return typeof P()?.logout === "function"; }
  logout(): void { P()?.logout?.(); }

  // ---- what's new
  feed(limit = 50): Promise<FeedItem[]> {
    return this.spotify.remote.get(`client:feed:${limit}`, 5 * 60_000, async () => {
      const r = await this.spotify.query("queryWhatsNewFeed", { offset: 0, limit, onlyUnPlayedItems: false, includedContentTypes: [] });
      const items = (r?.data ?? r)?.whatsNewFeedItems?.items;
      if (!Array.isArray(items)) throw new Error("no feed");
      return items.map((x: any): FeedItem | null => {
        const d = x?.content?.data;
        if (!d?.uri) return null;
        const ep = d.__typename === "Episode" || d.__typename === "Chapter";
        return { id: String(x.id ?? d.uri), uri: String(d.uri), name: sanitizeText(d.name, 200), by: sanitizeText(ep ? d.podcastV2?.data?.name : (d.artists?.items ?? []).map((a: any) => a?.profile?.name).filter(Boolean).join(", "), 200), image: biggest(d.coverArt), date: String(ep ? d.releaseDate?.isoString ?? "" : d.date?.isoString ?? d.releaseDate?.isoString ?? ""), kind: ep ? "episode" : "album", isNew: x?.state?.state === "NEW" };
      }).filter((x: FeedItem | null): x is FeedItem => !!x);
    });
  }
  async hasNews(): Promise<boolean> {
    const r = await this.spotify.query("whatsNewFeedNewItems", {}).catch(() => null);
    return !!(r?.data ?? r)?.whatsNewFeedHasNewItems;
  }
  /** What Spotify's own list does when it is shown. */
  async markSeen(items: FeedItem[]): Promise<void> {
    const fresh = items.filter((i) => i.isNew);
    if (fresh.length) await this.spotify.query("SetItemsStateInWhatsNewFeed", { items: fresh.map((i) => ({ id: i.id, state: "SEEN" })) }).catch(() => null);
  }

  // ---- people
  private view(path: string): Promise<any> { return S().CosmosAsync.get(`https://spclient.wg.spotify.com/${path}`).then((r: any) => { if (r?.code >= 400) throw new Error(`profile ${r.code}`); return r; }); }
  friends(): Promise<Friend[]> {
    return this.spotify.remote.get("client:friends", 60_000, async () => {
      const r = await this.view("presence-view/v1/buddylist");
      return (r?.friends ?? []).map((f: any): Friend => ({ uri: String(f?.user?.uri ?? ""), name: sanitizeText(f?.user?.name, 80), image: image(f?.user?.imageUrl), at: Number(f?.timestamp) || 0, track: sanitizeText(f?.track?.name, 200), trackUri: String(f?.track?.uri ?? ""), artist: sanitizeText(f?.track?.artist?.name, 200), context: sanitizeText(f?.track?.context?.name, 200), contextUri: String(f?.track?.context?.uri ?? "") })).filter((f: Friend) => f.uri).reverse();
    });
  }
  profile(id: string): Promise<ProfileInfo> {
    return this.spotify.remote.get(`client:profile:${id}`, 5 * 60_000, async () => {
      const r = await this.view(`user-profile-view/v3/profile/${encodeURIComponent(id)}?playlist_limit=50&artist_limit=20&episode_limit=0&market=from_token`);
      if (!r?.uri) throw new Error("no profile");
      return { uri: String(r.uri), name: sanitizeText(r.name ?? id, 80), image: image(r.image_url), followers: typeof r.followers_count === "number" ? r.followers_count : null, following: typeof r.following_count === "number" ? r.following_count : null, self: !!r.is_current_user, isFollowing: typeof r.is_following === "boolean" ? r.is_following : r.is_current_user ? null : false,
        playlists: (r.public_playlists ?? []).map((p: any) => ({ uri: String(p.uri), name: sanitizeText(p.name, 200), image: image(p.image_url), followers: typeof p.followers_count === "number" ? p.followers_count : null, owner: sanitizeText(p.owner_name, 80) })) };
    });
  }
  people(id: string, kind: "followers" | "following"): Promise<Person[]> {
    return this.spotify.remote.get(`client:people:${kind}:${id}`, 5 * 60_000, async () => ((await this.view(`user-profile-view/v3/profile/${encodeURIComponent(id)}/${kind}?market=from_token`))?.profiles ?? []).map((p: any) => ({ uri: String(p.uri), name: sanitizeText(p.name, 80), image: image(p.image_url), followers: typeof p.followers_count === "number" ? p.followers_count : null, following: typeof p.is_following === "boolean" ? p.is_following : null })));
  }
  async follow(uri: string, on: boolean): Promise<void> {
    if (uri.startsWith("spotify:artist:")) await P().LibraryAPI[on ? "add" : "remove"]({ uris: [uri] });
    else await P().FollowAPI[on ? "followUsers" : "unfollowUsers"]([uri]);
    this.spotify.remote.invalidate("client:p");
  }
  /** Spotify only answers this for the account that is signed in. */
  async top(range: "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM"): Promise<{ artists: any[]; tracks: any[] }> {
    return this.spotify.remote.get(`client:top:${range}`, 30 * 60_000, async () => {
      const input = { offset: 0, limit: 20, sortBy: "AFFINITY", timeRange: range };
      const r = await this.spotify.query("userTopContent", { includeTopArtists: true, topArtistsInput: input, includeTopTracks: true, topTracksInput: input });
      const me = (r?.data ?? r)?.me?.profile;
      if (!me) throw new Error("no top content");
      return { artists: (me.topArtists?.items ?? []).map((x: any) => x?.data).filter(Boolean), tracks: (me.topTracks?.items ?? []).map((x: any) => x?.data).filter(Boolean) };
    });
  }

  // ---- downloads (Spotify's own offline mechanism; no file ever passes through here)
  private norm(v: unknown): Offline { const s = String(v ?? "no").toLowerCase(); return s === "yes" ? "yes" : s === "downloading" ? "downloading" : s === "waiting" ? "waiting" : "no"; }
  canDownload(uri = ""): boolean {
    const api = P()?.OfflineAPI;
    if (typeof api?.addDownload !== "function" || P()?.initialProductState?.offline === "0") return false;
    return !uri || /^spotify:(playlist|album|show|episode):|^spotify:(user:[^:]+:)?collection(:tracks)?$/.test(uri);
  }
  offline(uri: string): Offline {
    let now: Offline = "no";
    try { now = this.norm(P()?.OfflineAPI?.getAvailabilitySync?.(uri)); } catch { /* not in this version */ }
    return now === "no" && this.lists.has(uri) && !this.watched.has(uri) ? "yes" : now;
  }
  /** Offline availability of a single track/episode directly from Spotify's sync cache. */
  trackOffline(uri: string): Offline {
    try { return this.norm(P()?.OfflineAPI?.getAvailabilitySync?.(uri)); } catch { return "no"; }
  }
  /** Percentage of a running download, when Spotify reports one. */
  percent(uri: string): number | null {
    if (this.offline(uri) !== "downloading") return null;
    const p = this.progress.get(uri);
    return p ? p.percentage : null;
  }
  /** Detailed native progress (percentage + currentItem / totalItems) for a downloading context. */
  contextProgress(uri: string): DownloadProgress | null {
    const st = this.offline(uri);
    if (st !== "downloading" && st !== "waiting") return null;
    return this.progress.get(uri) ?? null;
  }
  totalProgress(): DownloadProgress | null { return this.totalProg; }
  downloadSummary(): DownloadSummary {
    let active = 0, waiting = 0, done = 0;
    const uris = new Set([...this.lists, ...this.seen.keys()]);
    for (const u of uris) {
      const s = this.offline(u);
      if (s === "downloading") active++;
      else if (s === "waiting") waiting++;
      else if (s === "yes") done++;
    }
    const tp = this.totalProg;
    return {
      active,
      waiting,
      done,
      failed: this.failed.size,
      percent: tp ? tp.percentage : null,
      currentItem: tp?.currentItem ?? 0,
      totalItems: tp?.totalItems ?? 0,
    };
  }
  /** Spotify reports the state of a list only to listeners that name it. One listener per list, kept for the session. */
  watch(uri: string): void {
    const ev = P()?.OfflineAPI?.getEvents?.();
    if (this.watched.has(uri) || this.watched.size >= 300 || typeof ev?.addListener !== "function" || !this.canDownload(uri)) return;
    let last: Offline = "no";
    const state = (e: any) => {
      const d = e?.data ?? e;
      if (d?.uri !== uri) return;
      const now = this.norm(d.availability);
      if (now === last) return;
      last = now; this.seen.set(uri, now);
      if (now === "yes") { this.lists.add(uri); this.progress.delete(uri); } else if (now === "no") { this.lists.delete(uri); this.progress.delete(uri); }
      if (now !== "no") this.failed.delete(uri);
      this.events.emit("downloads", { uri, state: now });
    };
    const share = (e: any) => {
      const d = e?.data ?? e, p = d?.progress;
      if (d?.uri !== uri || !p) return;
      const pct = Number(p.percentage), cur = Number(p.currentItem) || 0, tot = Number(p.totalItems) || 0;
      if (!Number.isFinite(pct)) return;
      const next: DownloadProgress = { syncing: !!p.syncing, percentage: Math.round(pct), currentItem: cur, totalItems: tot };
      const prev = this.progress.get(uri);
      if (prev && prev.percentage === next.percentage && prev.currentItem === next.currentItem && prev.totalItems === next.totalItems) return;
      this.progress.set(uri, next);
      this.events.emit("downloads", { uri, state: this.offline(uri) });
    };
    const o = { uri };
    try {
      ev.addListener("update_availability", state, o);
      this.scope.add(() => ev.removeListener?.("update_availability", state, o));
      this.watched.add(uri);
      ev.addListener("update_context_progress", share, o);
      this.scope.add(() => ev.removeListener?.("update_context_progress", share, o));
    } catch (e) { console.warn("[Obsidian] download state is not available", e); }
  }
  private async refreshLists(): Promise<void> {
    try {
      const list: any[] = (await P().OfflineAPI.getDownloads()) ?? [];
      for (const x of list) if (x?.uri) { this.lists.add(String(x.uri)); this.watch(String(x.uri)); }
      if (list.length) this.events.emit("downloads", null);
    } catch { /* Spotify is not ready yet */ }
  }
  hasFailed(uri: string): boolean { return this.failed.has(uri); }
  async download(uri: string): Promise<void> { this.failed.delete(uri); this.watch(uri); this.progress.delete(uri); await P().OfflineAPI.addDownload(uri); this.seen.set(uri, this.offline(uri)); this.events.emit("downloads", { uri, state: this.offline(uri) }); }
  async undownload(uri: string): Promise<void> { await P().OfflineAPI.removeDownload(uri); this.failed.delete(uri); this.lists.delete(uri); this.seen.delete(uri); this.events.emit("downloads", { uri, state: this.offline(uri) }); }
  async downloads(): Promise<DownloadEntry[]> {
    const list = await P().OfflineAPI.getDownloads();
    const out = new Map<string, DownloadEntry>();
    for (const x of list ?? []) if (x?.uri) out.set(x.uri, { uri: x.uri, name: sanitizeText(x.name, 200), by: sanitizeText(x.owner?.name ?? x.artists?.map((a: any) => a.name).join(", ") ?? x.publisher ?? "", 200), image: biggest(x.images), state: this.offline(x.uri) === "no" ? "yes" : this.offline(x.uri), kind: String(x.type ?? x.uri.split(":")[1]) });
    // what was asked for in this session but is not in Spotify's list of finished ones yet
    for (const uri of new Set([...this.seen.keys(), ...this.failed])) {
      const state = this.offline(uri);
      if (out.has(uri) || (state === "no" && !this.failed.has(uri)) || !this.canDownload(uri)) continue;
      const e = await this.spotify.describe(uri).catch(() => null);
      out.set(uri, { uri, name: e?.name ?? uri, by: e?.subtitle ?? "", image: e?.image ?? "", state, kind: uri.split(":")[1] });
    }
    return [...out.values()];
  }
  async storage(): Promise<{ used: number; downloads: number } | null> { try { const s = await P().OfflineAPI.getStatistics(); return { used: Number(s.currentSizeMB) || 0, downloads: Number(s.currentLockedSizeMB) || 0 }; } catch { return null; } }
  /** Removes the streaming cache; downloads stay. */
  async clearCache(): Promise<void> { await P().OfflineAPI.removeCache(); }

  dispose(): void { this.scope.dispose(); }
}
