/**
 * IndexedDB persistence for listening events.
 * DB "obsidian-history" v1, store "events" keyed by id with indexes:
 *   endTs, uri, source, sessionId.
 */
import type { ListenEvent } from "./tracker.ts";

const DB_NAME = "obsidian-history";
const STORE = "events";

export interface HistoryQuery {
  from?: number;
  to?: number;
  source?: ListenEvent["source"];
  limit?: number;
}

export class HistoryDB {
  private dbp: Promise<IDBDatabase> | null = null;
  private idb: IDBFactory | undefined;

  constructor(idb: IDBFactory | undefined = globalThis.indexedDB) {
    this.idb = idb;
  }

  get supported(): boolean {
    return !!this.idb;
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbp) return this.dbp;
    this.dbp = new Promise((resolve, reject) => {
      if (!this.idb) return reject(new Error("IndexedDB unavailable"));
      const req = this.idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const s = db.createObjectStore(STORE, { keyPath: "id" });
          s.createIndex("endTs", "endTs");
          s.createIndex("uri", "uri");
          s.createIndex("source", "source");
          s.createIndex("sessionId", "sessionId");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbp;
  }

  async put(events: ListenEvent[]): Promise<number> {
    if (!events.length) return 0;
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const st = tx.objectStore(STORE);
      for (const e of events) st.put(e);
      tx.oncomplete = () => resolve(events.length);
      tx.onerror = () => reject(tx.error);
    });
  }

  /** Returns ids that already exist (duplicate prevention for imports). */
  async existing(ids: string[]): Promise<Set<string>> {
    const db = await this.open();
    const out = new Set<string>();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const st = tx.objectStore(STORE);
      for (const id of ids) {
        const r = st.getKey(id);
        r.onsuccess = () => {
          if (r.result !== undefined) out.add(id);
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return out;
  }

  async query(q: HistoryQuery = {}): Promise<ListenEvent[]> {
    const db = await this.open();
    const range = q.from !== undefined || q.to !== undefined ? IDBKeyRange.bound(q.from ?? 0, q.to ?? Number.MAX_SAFE_INTEGER) : undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const idx = tx.objectStore(STORE).index("endTs");
      const out: ListenEvent[] = [];
      const req = idx.openCursor(range, "prev");
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur || (q.limit && out.length >= q.limit)) return resolve(out);
        const v = cur.value as ListenEvent;
        if (!q.source || v.source === q.source) out.push(v);
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async count(): Promise<number> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(STORE, "readonly").objectStore(STORE).count();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  async earliest(): Promise<number | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const r = db.transaction(STORE, "readonly").objectStore(STORE).index("endTs").openCursor(undefined, "next");
      r.onsuccess = () => resolve(r.result ? (r.result.value as ListenEvent).endTs : null);
      r.onerror = () => reject(r.error);
    });
  }

  async deleteBefore(ts: number): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = tx.objectStore(STORE).index("endTs").openCursor(IDBKeyRange.upperBound(ts, true));
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          c.delete();
          c.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteSource(source: ListenEvent["source"] | "all"): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const st = tx.objectStore(STORE);
      if (source === "all") st.clear();
      else {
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
  }
}
