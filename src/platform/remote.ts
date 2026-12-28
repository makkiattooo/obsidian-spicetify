/**
 * One cache for every remote read (library, history, GraphQL, new releases).
 * - concurrent callers of a key share one request;
 * - a value past its TTL is returned immediately and revalidated in the background (stale-while-revalidate),
 *   unless the caller asks to `wait` for the fresh one;
 * - a failed refresh keeps the last good value; a key that never loaded rejects, so the UI can show a real error;
 * - failures back off per key, HTTP 429 pauses every key, and a request that never settles times out.
 */
export class RemoteError extends Error {
  readonly kind: "timeout" | "rate-limited" | "backoff" | "failed";
  constructor(kind: RemoteError["kind"], message: string = kind) {
    super(message);
    this.name = "RemoteError";
    this.kind = kind;
  }
}

interface Entry { value: unknown; has: boolean; at: number; req: Promise<unknown> | null; fails: number; retryAt: number; gen: number }

export interface RemoteOpts {
  now?: () => number;
  timeoutMs?: number;
  max?: number;
  /** Called when a background revalidation produced a different value. */
  onRefresh?: (key: string) => void;
}

const statusOf = (x: any): number => Number(x?.status ?? x?.code) || (/\b429\b/.test(String(x?.message ?? x?.errors?.[0]?.message ?? "")) ? 429 : 0);

export class RemoteCache {
  private entries = new Map<string, Entry>();
  private cooldownUntil = 0;
  private cooldownStep = 0;
  private opts: Required<Omit<RemoteOpts, "onRefresh">> & Pick<RemoteOpts, "onRefresh">;
  readonly stats = { hits: 0, stale: 0, shared: 0, loads: 0, errors: 0 };

  constructor(opts: RemoteOpts = {}) {
    this.opts = { now: opts.now ?? Date.now, timeoutMs: opts.timeoutMs ?? 12_000, max: opts.max ?? 400, onRefresh: opts.onRefresh };
  }

  get<T>(key: string, ttlMs: number, load: () => Promise<T>, opts: { wait?: boolean } = {}): Promise<T> {
    const now = this.opts.now();
    let e = this.entries.get(key);
    if (!e) {
      e = { value: undefined, has: false, at: 0, req: null, fails: 0, retryAt: 0, gen: 0 };
      this.entries.set(key, e);
      if (this.entries.size > this.opts.max) this.evict(key);
    } else {
      this.entries.delete(key); // most recently used last
      this.entries.set(key, e);
    }
    if (e.has && now - e.at < ttlMs) { this.stats.hits++; return Promise.resolve(e.value as T); }
    const blocked = now < this.cooldownUntil ? "rate-limited" : now < e.retryAt ? "backoff" : null;
    if (e.has && opts.wait) {
      if (e.req) { this.stats.shared++; return e.req as Promise<T>; }
      return blocked ? Promise.reject(new RemoteError(blocked)) : this.run(key, e, load, false);
    }
    if (e.has) {
      this.stats.stale++;
      if (!e.req && !blocked) void this.run(key, e, load, true).catch(() => undefined);
      return Promise.resolve(e.value as T);
    }
    if (e.req) { this.stats.shared++; return e.req as Promise<T>; }
    if (blocked) return Promise.reject(new RemoteError(blocked));
    return this.run(key, e, load, false);
  }

  private run<T>(key: string, e: Entry, load: () => Promise<T>, background: boolean): Promise<T> {
    this.stats.loads++;
    const gen = e.gen;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, no) => { timer = setTimeout(() => no(new RemoteError("timeout")), this.opts.timeoutMs); });
    const req: Promise<T> = Promise.race([Promise.resolve().then(load), limit]).then(
      (v) => {
        if (statusOf(v) === 429) throw Object.assign(new RemoteError("rate-limited"), { status: 429 });
        this.cooldownStep = 0;
        const changed = background && JSON.stringify(e.value) !== JSON.stringify(v);
        e.value = v;
        e.has = true;
        e.at = e.gen === gen ? this.opts.now() : 0; // invalidated while loading: usable, but already stale
        e.fails = 0;
        e.retryAt = 0;
        if (changed) this.opts.onRefresh?.(key);
        return v;
      },
    ).catch((err) => {
      this.stats.errors++;
      e.fails = Math.min(e.fails + 1, 6);
      e.retryAt = this.opts.now() + Math.min(120_000, 2_000 * 2 ** (e.fails - 1));
      if (statusOf(err) === 429) {
        this.cooldownStep = Math.min(this.cooldownStep + 1, 5);
        this.cooldownUntil = this.opts.now() + Math.min(600_000, 15_000 * 2 ** this.cooldownStep);
      }
      throw err;
    }).finally(() => { clearTimeout(timer); if (e.req === req) e.req = null; });
    e.req = req;
    return req;
  }

  private evict(keep: string): void {
    for (const [k, e] of this.entries) if (k !== keep && !e.req) { this.entries.delete(k); return; }
  }

  /** Last known value without touching the network. */
  peek<T>(key: string): T | undefined {
    return this.entries.get(key)?.value as T | undefined;
  }

  /** Marks matching keys stale (values stay available until the refresh arrives) and lifts their back-off. */
  invalidate(prefix = ""): void {
    for (const [k, e] of this.entries) if (k.startsWith(prefix)) { e.at = 0; e.gen++; e.retryAt = 0; e.fails = 0; }
  }

  /** User-requested retry: ignores the back-off of matching keys (never a server-imposed 429 pause). */
  allowRetry(prefix: string): void {
    for (const [k, e] of this.entries) if (k.startsWith(prefix)) e.retryAt = 0;
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
