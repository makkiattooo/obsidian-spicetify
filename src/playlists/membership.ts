/**
 * One shared answer to "is this track saved anywhere?". Spotify already knows: `CurationAPI.isCurated` answers for many uris at once,
 * `getCurationContexts` names the playlists that hold a track. Nothing is read at start-up: only what is on screen is asked, in one
 * batch per tick, and playlist contents are read on demand (to tell all from part, to count copies, and on clients without CurationAPI).
 */
import { h, replace, safeImageUrl, sanitizeText, setAttr } from "../core/dom.ts";
import { Emitter } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { platformService } from "../platform/services.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
const RETRY_MS = 60_000, LIMIT = 100_000, KEEP = 4_000, WORKERS = 4, ONLY_CURATED = 1;
const TRACKLIKE = /^spotify:(track|episode):/, PLAYLIST = /^spotify:playlist:|^spotify:user:[^:]+:playlist:/;
const curation = (): any => { const c = platformService("CurationAPI"); return typeof c?.isCurated === "function" ? c : null; };

export interface Target { uri: string; name: string; image: string; folder: string; pinned: boolean; editable: boolean }
/** yes / no / part (some of several tracks) / unknown (still being read, or it could not be read). */
export type Presence = "yes" | "no" | "part" | "unknown";

export async function rootPlaylists(): Promise<Target[]> {
  const root = await P()?.RootlistAPI?.getContents?.();
  const out: Target[] = [];
  const walk = (items: any[], folder: string) => {
    for (const x of items ?? []) {
      if (x?.type === "folder") walk(x.items, sanitizeText(x.name, 80));
      else if (PLAYLIST.test(String(x?.uri ?? ""))) out.push({ uri: x.uri, name: sanitizeText(x.name, 200), image: safeImageUrl(x.images?.[0]?.url ?? ""), folder, pinned: x.isPinned === true, editable: !!(x.canAdd || x.isOwnedBySelf) });
    }
  };
  walk(root?.items, "");
  return out;
}

export class Membership {
  readonly events = new Emitter<{ change: void }>();
  targets: Target[] = [];
  /** playlist uri → track uri → number of copies; only playlists that were needed, until Spotify reports a change */
  private lists = new Map<string, Map<string, number>>();
  private reads = new Map<string, Promise<boolean>>();
  /** Saved anywhere / in Liked Songs, as last answered. */
  private curated = new Map<string, boolean>();
  private saved = new Map<string, boolean>();
  private ask = new Set<string>();
  private asking = new Set<string>();
  /** playlist uri → all / some, for the tracks of the open panel */
  private found = new Map<string, Presence>();
  private foundFor = "";
  private opening: Promise<void> | null = null;
  private failedAt = 0;
  private hooked = false;
  private pending = false;
  private stale = false;
  private platform: SpotifyPlatform;

  constructor(platform: SpotifyPlatform) { this.platform = platform; }

  private hook(): void {
    if (this.hooked) return;
    this.hooked = true;
    const listen = (api: any, drop: (data: any) => void) => {
      try { api?.getEvents?.()?.addListener?.("operation_complete", (e: any) => { drop(e?.data ?? {}); this.invalidate(); }); }
      catch { /* this version does not report it: the next look asks again */ }
    };
    listen(P()?.PlaylistAPI, (d) => this.forget(String(d.uri ?? d.playlistUri ?? "")));
    listen(curation(), (d) => { for (const u of [...(d.addedCurationContextUris ?? []), ...(d.removedCurationContextUris ?? [])]) this.forget(String(u)); });
    this.platform.events?.on("library", () => this.invalidate());
  }
  private forget(playlist: string): void {
    if (playlist) { this.lists.delete(playlist); this.found.delete(playlist); } else this.lists.clear();
  }
  /** Something changed somewhere: what is on screen is asked again (in one batch), the rest when it is next shown. */
  private invalidate(): void {
    if (this.stale) return;
    this.stale = true;
    setTimeout(() => {
      this.stale = false;
      const shown = typeof document === "undefined" ? [] : [...(document.querySelectorAll?.("[data-ob-member]") ?? [])].map((el) => el.getAttribute("data-ob-member") ?? "");
      const again = new Set(shown.filter((u) => this.curated.has(u)));
      for (const u of [...this.curated.keys()]) if (!again.has(u)) { this.curated.delete(u); this.saved.delete(u); }
      for (const u of again) this.queue(u);
      this.changed();
    }, 200);
  }

  private changed(): void {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; this.events.emit("change", undefined); this.paintAll(); }, 30);
  }

  private queue(uri: string): void {
    if (this.asking.has(uri)) return;
    if (!this.ask.size) queueMicrotask(() => void this.flush());
    this.ask.add(uri);
  }
  /** Asks about everything that was wanted in this tick at once. */
  want(uri: string): void {
    this.hook();
    if (this.curated.has(uri) || Date.now() - this.failedAt < RETRY_MS || !TRACKLIKE.test(uri)) return;
    this.queue(uri);
  }
  private async flush(): Promise<void> {
    const all = [...this.ask];
    this.ask.clear();
    if (!all.length) return;
    if (this.curated.size > KEEP) { this.curated.clear(); this.saved.clear(); }
    all.forEach((u) => this.asking.add(u));
    const api = curation();
    try {
      for (let i = 0; i < all.length; i += 100) {
        const part = all.slice(i, i + 100);
        const any: boolean[] | null = api ? (await api.isCurated(...part)).map(Boolean) : null;
        if (any) part.forEach((u, k) => this.curated.set(u, any[k]));
        // Liked Songs is only asked about what is saved somewhere: a track saved nowhere is not liked
        const likedAsk = any ? part.filter((_, k) => any[k]) : part;
        if (any) part.forEach((u, k) => { if (!any[k]) this.saved.set(u, false); });
        if (!likedAsk.length) continue;
        const got = await this.platform.savedStatus(likedAsk);
        if (got) likedAsk.forEach((u, k) => { this.saved.set(u, got[k]); if (!any && got[k]) this.curated.set(u, true); });
        else if (!any) this.failedAt = Date.now();
      }
    } catch (e) { this.failedAt = Date.now(); console.debug("[Obsidian] saved state could not be read", e); }
    finally { all.forEach((u) => this.asking.delete(u)); this.changed(); }
  }

  liked(uri: string): boolean | null { return this.saved.get(uri) ?? null; }
  setLiked(uris: string[], on: boolean): void {
    for (const u of uris) { this.saved.set(u, on); if (on) this.curated.set(u, true); else { this.curated.delete(u); this.want(u); } }
    this.changed();
  }

  /** Playlist contents, read once until Spotify says they changed; concurrent wishes share the request. */
  read(uri: string, fresh = false): Promise<boolean> {
    this.hook();
    if (!fresh && this.lists.has(uri)) return Promise.resolve(true);
    let p = this.reads.get(uri);
    if (!p) {
      p = (async () => {
        try {
          const items: any[] = (await P().PlaylistAPI.getContents(uri, { limit: LIMIT }))?.items ?? [];
          const m = new Map<string, number>();
          for (const x of items) if (x?.uri) m.set(String(x.uri), (m.get(String(x.uri)) ?? 0) + 1);
          this.lists.set(uri, m);
          return true;
        } catch { return false; }
        finally { this.reads.delete(uri); }
      })();
      this.reads.set(uri, p);
    }
    return p;
  }
  copies(playlist: string, uri: string): number { return this.lists.get(playlist)?.get(uri) ?? 0; }
  in(playlist: string, uris: string[]): Presence {
    const m = this.lists.get(playlist);
    if (m) { const n = uris.filter((u) => m.has(u)).length; return n === 0 ? "no" : n === uris.length ? "yes" : "part"; }
    return this.foundFor === uris.join() ? this.found.get(playlist) ?? "unknown" : "unknown";
  }

  /** What the panel needs: the playlists, and which of them hold these tracks. */
  open(uris: string[]): Promise<void> {
    this.hook();
    const run = async () => {
      this.targets = await rootPlaylists();
      this.changed();
      uris.forEach((u) => this.want(u));
      const api = curation(), editable = this.targets.filter((x) => x.editable);
      let holding = editable, exact = false;
      if (typeof api?.getCurationContexts === "function" && uris.length && uris.every((u) => TRACKLIKE.test(u))) {
        try {
          const inside = new Set<string>();
          for (let offset = 0; ; offset += 50) {
            const r = await api.getCurationContexts({ curatedItemUri: uris[0], additionalCuratedItemUris: uris.slice(1), curationStateFilter: ONLY_CURATED, flatten: true, offset, limit: 50 });
            const items: any[] = r?.items ?? [];
            for (const x of items) if (x?.hasCuratedItems && x.uri) inside.add(String(x.uri));
            if (items.length < 50) break;
          }
          this.foundFor = uris.join();
          this.found = new Map(this.targets.map((x) => [x.uri, inside.has(x.uri) ? "yes" : "no"]));
          holding = editable.filter((x) => inside.has(x.uri));
          exact = uris.length === 1;
          for (const x of holding) this.lists.delete(x.uri);
        } catch (e) { console.debug("[Obsidian] curation contexts refused", e); }
      }
      if (!exact) {
        const todo = [...holding];
        const work = async () => { for (let x = todo.shift(); x; x = todo.shift()) await this.read(x.uri); };
        await Promise.all(Array.from({ length: WORKERS }, work));
      }
      this.changed();
    };
    const p = (this.opening ?? Promise.resolve()).catch(() => undefined).then(run);
    this.opening = p;
    return p;
  }
  /** After a change made here: the answers for these tracks are asked again. */
  changedBy(uris: string[], playlists: string[]): void {
    for (const k of playlists) this.forget(k);
    for (const u of uris) { this.curated.delete(u); this.want(u); }
    this.changed();
  }

  presence(uri: string): Presence {
    if (this.saved.get(uri) || this.curated.get(uri)) return "yes";
    return this.curated.get(uri) === false ? "no" : "unknown";
  }

  /* ---- the button ---- */
  paint(el: HTMLElement): void {
    const uri = el.getAttribute("data-ob-member") ?? "";
    const state = this.presence(uri);
    if (el.getAttribute("data-state") === state && el.getAttribute("data-for") === uri) return;
    el.setAttribute("data-state", state); el.setAttribute("data-for", uri);
    const tip = state === "yes" ? t(this.saved.get(uri) ? "member.liked" : "member.saved") : state === "no" ? t("member.none") : t("member.checking");
    setAttr(el, "title", tip);
    setAttr(el, "aria-label", `${t("page.addToPlaylist")}: ${tip}`);
    el.classList.toggle("is-on", state === "yes");
    replace(el, icon(state === "yes" ? "check" : "add", { size: 16 }));
  }
  private paintAll(): void { if (typeof document !== "undefined") document.querySelectorAll?.<HTMLElement>("[data-ob-member]").forEach((el) => this.paint(el)); }
  /** A button that stays right by itself. `open` is left out where the list handles the click. */
  button(uri: string, cls: string, open?: (el: HTMLElement) => void): HTMLButtonElement {
    const el = h("button", { type: "button", class: `ob-member ${cls}`, "data-ob-member": uri, "data-act": "lists", "data-action": "track.playlists", tabindex: open ? "0" : "-1", "aria-haspopup": "dialog" });
    if (open) el.addEventListener("click", (e) => { e.stopPropagation(); open(el); });
    this.want(uri);
    this.paint(el);
    return el;
  }
  /** Points an existing button (the player's) at another track. */
  retarget(el: HTMLElement, uri: string): void {
    el.setAttribute("data-ob-member", uri);
    el.setAttribute("data-action", "track.playlists");
    if (uri) { this.want(uri); this.paint(el); }
  }
}

const all = new WeakMap<SpotifyPlatform, Membership>();
export function membership(platform: SpotifyPlatform): Membership {
  let m = all.get(platform);
  if (!m) all.set(platform, (m = new Membership(platform)));
  return m;
}
