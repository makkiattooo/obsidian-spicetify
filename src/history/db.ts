/**
 * IndexedDB persistence for listening events and incremental daily aggregates.
 *
 * DB "obsidian-history" v2:
 *   - Store "events" (keyPath: id): raw ListenEvent records
 *       indexes: endTs, uri, source, sessionId, accountHash, dayKey
 *   - Store "daily_agg" (keyPath: key = `${accountHash}:${dayKey}`): incremental daily aggregates
 *       indexes: dayKey, accountHash
 *   - Store "meta" (keyPath: key): schema/migration metadata
 *
 * Non-destructive migration from v1 -> v2 preserves all existing events.
 */
import { isQualifiedPlay, toDayKey, type ListenEvent } from "./tracker.ts";

const DEFAULT_DB_NAME = "obsidian-history";
const DB_VERSION = 2;
const STORE_EVENTS = "events";
const STORE_DAILY = "daily_agg";
const STORE_META = "meta";
const BATCH_SIZE = 500;

export interface HistoryQuery {
  from?: number;
  to?: number;
  source?: ListenEvent["source"];
  accountHash?: string;
  limit?: number;
}

export interface DailyAggregate {
  key: string; // `${accountHash}:${dayKey}`
  accountHash: string;
  dayKey: string; // YYYY-MM-DD
  totalEvents: number;
  qualifiedPlays: number;
  completedPlays: number;
  skippedPlays: number;
  replayPlays: number;
  totalListenedMs: number;
  observedMs: number;
  importedMs: number;
  hourlyMs: number[]; // 24 buckets
  uniqueTrackCount?: number;
}

export interface StorageStats {
  eventCount: number;
  dailyAggregateCount: number;
  estimatedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

function emptyDaily(accountHash: string, dayKey: string): DailyAggregate {
  return {
    key: `${accountHash}:${dayKey}`,
    accountHash,
    dayKey,
    totalEvents: 0,
    qualifiedPlays: 0,
    completedPlays: 0,
    skippedPlays: 0,
    replayPlays: 0,
    totalListenedMs: 0,
    observedMs: 0,
    importedMs: 0,
    hourlyMs: new Array(24).fill(0),
  };
}

function applyEventToDaily(agg: DailyAggregate, e: ListenEvent): void {
  agg.totalEvents++;
  const qual = e.qualified ?? isQualifiedPlay(e.listenedMs, e.durationMs);
  if (qual) agg.qualifiedPlays++;
  if (e.completed) agg.completedPlays++;
  if (e.skipped) agg.skippedPlays++;
  if (e.replay) agg.replayPlays++;
  agg.totalListenedMs += e.listenedMs;
  if (e.source === "imported") agg.importedMs += e.listenedMs;
  else agg.observedMs += e.listenedMs;
  const h = new Date(e.endTs).getHours();
  if (h >= 0 && h < 24) agg.hourlyMs[h] += e.listenedMs;
}

export class HistoryDB {
  private dbp: Promise<IDBDatabase> | null = null;
  private idb: IDBFactory | undefined;
  private dbName: string;

  constructor(idb: IDBFactory | undefined = globalThis.indexedDB, dbName: string = DEFAULT_DB_NAME) {
    this.idb = idb;
    this.dbName = dbName;
  }

  get supported(): boolean {
    return !!this.idb;
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbp) return this.dbp;
    this.dbp = new Promise((resolve, reject) => {
      if (!this.idb) return reject(new Error("IndexedDB unavailable"));
      const req = this.idb.open(this.dbName, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = req.result;
        const tx = req.transaction;
        let evStore: IDBObjectStore;
        if (!db.objectStoreNames.contains(STORE_EVENTS)) {
          evStore = db.createObjectStore(STORE_EVENTS, { keyPath: "id" });
          evStore.createIndex("endTs", "endTs");
          evStore.createIndex("uri", "uri");
          evStore.createIndex("source", "source");
          evStore.createIndex("sessionId", "sessionId");
          evStore.createIndex("accountHash", "accountHash");
          evStore.createIndex("dayKey", "dayKey");
        } else if (tx) {
          evStore = tx.objectStore(STORE_EVENTS);
          if (!evStore.indexNames.contains("accountHash")) evStore.createIndex("accountHash", "accountHash");
          if (!evStore.indexNames.contains("dayKey")) evStore.createIndex("dayKey", "dayKey");
        }

        if (!db.objectStoreNames.contains(STORE_DAILY)) {
          const d = db.createObjectStore(STORE_DAILY, { keyPath: "key" });
          d.createIndex("dayKey", "dayKey");
          d.createIndex("accountHash", "accountHash");
        }

        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }

        if (tx && ev.oldVersion < DB_VERSION) {
          tx.objectStore(STORE_META).put({
            key: "schema",
            version: DB_VERSION,
            migratedFrom: ev.oldVersion,
            migratedAt: Date.now(),
            aggregatesDirty: ev.oldVersion > 0,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.dbp = null;
        reject(req.error);
      };
    });
    return this.dbp;
  }

  async close(): Promise<void> {
    if (!this.dbp) return;
    try {
      const db = await this.dbp;
      db.close();
    } catch {
      /* ignore */
    }
    this.dbp = null;
  }

  async put(events: ListenEvent[], opts?: { skipAggregates?: boolean; onProgress?: (done: number, total: number) => void; signal?: AbortSignal }): Promise<number> {
    if (!events.length) return 0;
    const db = await this.open();
    let written = 0;

    for (let i = 0; i < events.length; i += BATCH_SIZE) {
      if (opts?.signal?.aborted) throw new Error("Aborted");
      const batch = events.slice(i, i + BATCH_SIZE);
      await new Promise<void>((resolve, reject) => {
        const stores = opts?.skipAggregates ? [STORE_EVENTS] : [STORE_EVENTS, STORE_DAILY];
        const tx = db.transaction(stores, "readwrite");
        const evSt = tx.objectStore(STORE_EVENTS);

        const dailyDelta = new Map<string, ListenEvent[]>();
        for (const raw of batch) {
          const acc = raw.accountHash || "default";
          const dk = raw.dayKey || toDayKey(raw.endTs);
          const normalized: ListenEvent = {
            ...raw,
            accountHash: acc,
            dayKey: dk,
            qualified: raw.qualified ?? isQualifiedPlay(raw.listenedMs, raw.durationMs),
          };
          evSt.put(normalized);
          if (!opts?.skipAggregates) {
            const k = `${acc}:${dk}`;
            let list = dailyDelta.get(k);
            if (!list) dailyDelta.set(k, (list = []));
            list.push(normalized);
          }
        }

        if (!opts?.skipAggregates && dailyDelta.size > 0) {
          const dSt = tx.objectStore(STORE_DAILY);
          for (const [key, list] of dailyDelta) {
            const getReq = dSt.get(key);
            getReq.onsuccess = () => {
              const existing = getReq.result as DailyAggregate | undefined;
              const agg = existing ?? emptyDaily(list[0].accountHash || "default", list[0].dayKey || toDayKey(list[0].endTs));
              for (const ev of list) applyEventToDaily(agg, ev);
              dSt.put(agg);
            };
          }
        }

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      written += batch.length;
      opts?.onProgress?.(written, events.length);
    }
    return written;
  }

  /** Returns ids that already exist (duplicate prevention for imports). */
  async existing(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const db = await this.open();
    const out = new Set<string>();
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const chunk = ids.slice(i, i + BATCH_SIZE);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EVENTS, "readonly");
        const st = tx.objectStore(STORE_EVENTS);
        for (const id of chunk) {
          const r = st.getKey(id);
          r.onsuccess = () => {
            if (r.result !== undefined) out.add(id);
          };
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    return out;
  }

  async query(q: HistoryQuery = {}): Promise<ListenEvent[]> {
    const db = await this.open();
    const range = q.from !== undefined || q.to !== undefined ? IDBKeyRange.bound(q.from ?? 0, q.to ?? Number.MAX_SAFE_INTEGER) : undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, "readonly");
      const idx = tx.objectStore(STORE_EVENTS).index("endTs");
      const out: ListenEvent[] = [];
      const req = idx.openCursor(range, "prev");
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur || (q.limit && out.length >= q.limit)) return resolve(out);
        const v = cur.value as ListenEvent;
        if (q.source && v.source !== q.source) {
          cur.continue();
          return;
        }
        if (q.accountHash && (v.accountHash || "default") !== q.accountHash && (v.accountHash || "default") !== "default") {
          cur.continue();
          return;
        }
        out.push(v);
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async queryDailyAggregates(fromDay?: string, toDay?: string, accountHash?: string): Promise<DailyAggregate[]> {
    const db = await this.open();
    const range = fromDay || toDay ? IDBKeyRange.bound(fromDay ?? "0000-00-00", toDay ?? "9999-99-99") : undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DAILY, "readonly");
      const idx = tx.objectStore(STORE_DAILY).index("dayKey");
      const out: DailyAggregate[] = [];
      const req = idx.openCursor(range, "next");
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return resolve(out);
        const v = cur.value as DailyAggregate;
        if (!accountHash || v.accountHash === accountHash || v.accountHash === "default") {
          out.push(v);
        }
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** Rebuilds daily_agg from raw events (for schema upgrades or user-triggered reset). */
  async rebuildAggregates(onProgress?: (processed: number) => void): Promise<number> {
    const db = await this.open();
    const map = new Map<string, DailyAggregate>();
    let processed = 0;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, "readonly");
      const req = tx.objectStore(STORE_EVENTS).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return resolve();
        const e = cur.value as ListenEvent;
        const acc = e.accountHash || "default";
        const dk = e.dayKey || toDayKey(e.endTs);
        const key = `${acc}:${dk}`;
        let agg = map.get(key);
        if (!agg) map.set(key, (agg = emptyDaily(acc, dk)));
        applyEventToDaily(agg, e);
        processed++;
        if (processed % 1000 === 0) onProgress?.(processed);
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    });

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DAILY, STORE_META], "readwrite");
      const dSt = tx.objectStore(STORE_DAILY);
      dSt.clear();
      for (const agg of map.values()) dSt.put(agg);
      tx.objectStore(STORE_META).put({
        key: "schema",
        version: DB_VERSION,
        aggregatesDirty: false,
        rebuiltAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return map.size;
  }

  async getMeta<T = Record<string, unknown>>(key: string): Promise<T | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(STORE_META, "readonly").objectStore(STORE_META).get(key);
      r.onsuccess = () => resolve((r.result as T) ?? null);
      r.onerror = () => reject(r.error);
    });
  }

  async count(): Promise<number> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(STORE_EVENTS, "readonly").objectStore(STORE_EVENTS).count();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  async storageStats(): Promise<StorageStats> {
    const db = await this.open();
    const [eventCount, dailyAggregateCount] = await Promise.all([
      new Promise<number>((resolve, reject) => {
        const r = db.transaction(STORE_EVENTS, "readonly").objectStore(STORE_EVENTS).count();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
      new Promise<number>((resolve, reject) => {
        const r = db.transaction(STORE_DAILY, "readonly").objectStore(STORE_DAILY).count();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
    ]);
    let quotaBytes: number | null = null;
    let usageBytes: number | null = null;
    try {
      const est = await globalThis.navigator?.storage?.estimate?.();
      if (est) {
        quotaBytes = est.quota ?? null;
        usageBytes = est.usage ?? null;
      }
    } catch {
      /* ignore */
    }
    return {
      eventCount,
      dailyAggregateCount,
      estimatedBytes: eventCount * 420 + dailyAggregateCount * 320,
      quotaBytes,
      usageBytes,
    };
  }

  async earliest(): Promise<number | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(STORE_EVENTS, "readonly").objectStore(STORE_EVENTS).index("endTs").openCursor(undefined, "next");
      r.onsuccess = () => resolve(r.result ? (r.result.value as ListenEvent).endTs : null);
      r.onerror = () => reject(r.error);
    });
  }

  async deleteBefore(ts: number): Promise<void> {
    const db = await this.open();
    let deleted = 0;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, "readwrite");
      const req = tx.objectStore(STORE_EVENTS).index("endTs").openCursor(IDBKeyRange.upperBound(ts, true));
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          c.delete();
          deleted++;
          c.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (deleted > 0) await this.rebuildAggregates();
  }

  async deleteSource(source: ListenEvent["source"] | "all"): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_EVENTS, STORE_DAILY], "readwrite");
      const st = tx.objectStore(STORE_EVENTS);
      if (source === "all") {
        st.clear();
        tx.objectStore(STORE_DAILY).clear();
      } else {
        const req = st.index("source").openCursor(IDBKeyRange.only(source));
        req.onsuccess = () => {
          const c = req.result;
          if (c) {
            c.delete();
            c.continue();
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (source !== "all") await this.rebuildAggregates();
  }
}
