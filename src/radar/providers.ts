/**
 * Optional sources outside Spotify, off by default. Public endpoints only: no keys, no cookies, no proxy. Each provider is
 * isolated (own timeout, cache and rate-limit pause), says where its data came from and only enriches what Spotify gave.
 * A new source is one more entry in PROVIDERS.
 */
import { sanitizeText } from "../core/dom.ts";
import { RemoteCache } from "../platform/remote.ts";
import { fold } from "../pages/model.ts";
import { webUrl } from "./parse.ts";

export type Capability = "identity" | "releases";
export interface Identity { wikidata: string; ids: Record<string, string> }
export interface ExternalRelease { id: string; name: string; date: string; tracks: number; price: number | null; currency: string; url: string }
export type ProviderData =
  | { kind: "identity"; status: "matched"; identity: Identity; links: { name: string; url: string }[] }
  | { kind: "identity"; status: "ambiguous" | "unknown" }
  | { kind: "releases"; items: ExternalRelease[] };

export interface Query { spotifyId: string; identity: Identity | null; country: string }
export interface Provider {
  id: string;
  label: string;
  host: string;
  capabilities: Capability[];
  /** false: nothing to ask for this artist (for example no matching id). */
  supports: (q: Query) => boolean;
  ttlMs: number;
  load: (q: Query, get: (url: string) => Promise<any>) => Promise<ProviderData>;
}

const PROPS: [string, string, string, (id: string) => string][] = [
  ["P2850", "apple", "Apple Music", (id) => (/^\d+$/.test(id) ? `https://music.apple.com/artist/${id}` : "")],
  ["P434", "musicbrainz", "MusicBrainz", (id) => (/^[0-9a-f-]{36}$/i.test(id) ? `https://musicbrainz.org/artist/${id}` : "")],
  ["P1953", "discogs", "Discogs", (id) => (/^\d+$/.test(id) ? `https://www.discogs.com/artist/${id}` : "")],
  ["P2373", "genius", "Genius", (id) => (/^[\w.-]+$/.test(id) ? `https://genius.com/artists/${id}` : "")],
  ["P2722", "deezer", "Deezer", (id) => (/^\d+$/.test(id) ? `https://www.deezer.com/artist/${id}` : "")],
  ["P2397", "youtube", "YouTube", (id) => (/^UC[\w-]{22}$/.test(id) ? `https://www.youtube.com/channel/${id}` : "")],
  ["P856", "website", "Website", webUrl],
];
const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*";

/** Wikidata is only used to say which profiles elsewhere belong to this Spotify artist (P1902). */
export const wikidata: Provider = {
  id: "wikidata", label: "Wikidata", host: "www.wikidata.org", capabilities: ["identity"], ttlMs: 7 * 86_400_000,
  supports: (q) => /^[A-Za-z0-9]{22}$/.test(q.spotifyId),
  async load(q, get) {
    const found = (await get(`${WD}&action=query&list=search&srlimit=3&srsearch=${encodeURIComponent(`haswbstatement:P1902=${q.spotifyId}`)}`))?.query?.search;
    if (!Array.isArray(found)) throw new Error("unexpected answer");
    if (!found.length) return { kind: "identity", status: "unknown" };
    // two items claiming one Spotify id cannot be told apart from here, so neither is used
    if (found.length > 1) return { kind: "identity", status: "ambiguous" };
    const qid = String(found[0].title);
    if (!/^Q\d+$/.test(qid)) throw new Error("unexpected answer");
    const claims = (await get(`${WD}&action=wbgetentities&props=claims&ids=${qid}`))?.entities?.[qid]?.claims;
    if (!claims) throw new Error("unexpected answer");
    const ids: Record<string, string> = {}, links: { name: string; url: string }[] = [];
    for (const [prop, key, name, url] of PROPS) {
      const all = (claims[prop] ?? []).filter((c: any) => c?.rank !== "deprecated");
      const best = all.find((c: any) => c.rank === "preferred") ?? all[0];
      const value = String(best?.mainsnak?.datavalue?.value ?? "");
      const link = value && url(value);
      if (link) { ids[key] = value; links.push({ name, url: link }); }
    }
    return { kind: "identity", status: "matched", identity: { wikidata: qid, ids }, links };
  },
};

export const itunes: Provider = {
  id: "itunes", label: "iTunes", host: "itunes.apple.com", capabilities: ["releases"], ttlMs: 6 * 3_600_000,
  supports: (q) => /^\d+$/.test(q.identity?.ids.apple ?? ""),
  async load(q, get) {
    const country = /^[A-Z]{2}$/.test(q.country) ? q.country : "US";
    const res = (await get(`https://itunes.apple.com/lookup?id=${q.identity!.ids.apple}&entity=album&limit=200&country=${country}`))?.results;
    if (!Array.isArray(res)) throw new Error("unexpected answer");
    const items = res.filter((r: any) => r?.wrapperType === "collection" && r.collectionName).map((r: any): ExternalRelease => ({
      id: String(r.collectionId), name: sanitizeText(String(r.collectionName), 300), date: String(r.releaseDate ?? "").slice(0, 10), tracks: Number(r.trackCount) || 0,
      price: Number(r.collectionPrice) > 0 ? Number(r.collectionPrice) : null, currency: /^[A-Z]{3}$/.test(r.currency ?? "") ? r.currency : "", url: webUrl(r.collectionViewUrl),
    }));
    return { kind: "releases", items: items.sort((a, b) => b.date.localeCompare(a.date)) };
  },
};

export const PROVIDERS: Provider[] = [wikidata, itunes];

/** Apple writes "Name - Single" / "- EP"; Spotify does not. */
export const sameTitle = (a: string): string => fold(a).replace(/\s*-\s*(single|ep)$/, "").replace(/[^\p{L}\p{N}]+/gu, "");

export interface ProviderResult { provider: Provider; status: "ok" | "skipped" | "unreachable" | "limited"; data: ProviderData | null; at: number }

export class ExternalSources {
  /** Separate from Spotify's cache: a 429 from here must not pause Spotify reads. One per host, for the same reason. */
  private caches = new Map<string, RemoteCache>();
  private aborts = new Set<AbortController>();
  private fetcher: typeof fetch;
  private timeoutMs: number;
  constructor(fetcher?: typeof fetch, timeoutMs = 8000) { this.fetcher = fetcher ?? ((...a) => fetch(...a)); this.timeoutMs = timeoutMs; }

  private async get(url: string): Promise<any> {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), this.timeoutMs);
    this.aborts.add(abort);
    try {
      const r = await this.fetcher(url, { signal: abort.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
      return await r.json();
    } finally { clearTimeout(timer); this.aborts.delete(abort); }
  }

  private async one(p: Provider, q: Query): Promise<ProviderResult> {
    if (!p.supports(q)) return { provider: p, status: "skipped", data: null, at: Date.now() };
    let cache = this.caches.get(p.id);
    if (!cache) this.caches.set(p.id, (cache = new RemoteCache({ max: 60, timeoutMs: this.timeoutMs * 2 + 500 })));
    try {
      const out = await cache.get(`${q.spotifyId}:${q.country}`, p.ttlMs, async () => ({ data: await p.load(q, (u) => this.get(u)), at: Date.now() }), { wait: true });
      return { provider: p, status: "ok", ...out };
    } catch (e) {
      const limited = (e as { status?: number })?.status === 429 || (e as { kind?: string })?.kind === "rate-limited";
      return { provider: p, status: limited ? "limited" : "unreachable", data: null, at: Date.now() };
    }
  }

  /** Identity first (others need its ids), then the rest side by side. One failing source changes nothing for the others. */
  async load(spotifyId: string, country: string, providers: Provider[] = PROVIDERS): Promise<ProviderResult[]> {
    const q: Query = { spotifyId, country, identity: null };
    const out: ProviderResult[] = [];
    for (const p of providers.filter((x) => x.capabilities.includes("identity"))) {
      const r = await this.one(p, q);
      if (r.data?.kind === "identity" && r.data.status === "matched") q.identity = r.data.identity;
      out.push(r);
    }
    return out.concat(await Promise.all(providers.filter((x) => !x.capabilities.includes("identity")).map((p) => this.one(p, q))));
  }

  cancel(): void { for (const a of this.aborts) a.abort(); this.aborts.clear(); }
}
