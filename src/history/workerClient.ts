/**
 * Main-thread side of the analytics worker. Optional: when workers or the build-time worker source are unavailable
 * (tests, locked-down runtimes) `available()` is false and callers use the bounded main-thread path.
 */
import type { AnalyticsFilter, FullAnalytics, RankedItem, TimeRangePreset } from "./analytics.ts";
import type { EntityAgg, EntityKind } from "./aggregates.ts";
import type { ListenEvent } from "./tracker.ts";

declare const __OBSIDIAN_WORKER__: string | undefined;

export interface WorkerRequest {
  dbName: string;
  account: string;
  preset: TimeRangePreset;
  custom?: { from: number; to: number };
  sortBy?: "listenedMs" | "qualifiedPlays";
  withPrev: boolean;
  extra: ListenEvent[];
  nowMs: number;
  filter?: AnalyticsFilter;
  earliest: number | null;
}

export class AnalyticsWorker {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (d: never) => void; reject: (e: Error) => void }>();
  private failed = false;
  readonly stats = { requests: 0, cancelled: 0, lastMs: 0 };

  available(): boolean {
    if (this.failed) return false;
    if (typeof Worker === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") return false;
    return typeof __OBSIDIAN_WORKER__ === "string" && __OBSIDIAN_WORKER__.length > 0;
  }

  private ensure(): Worker | null {
    if (this.worker) return this.worker;
    if (!this.available()) return null;
    try {
      const url = URL.createObjectURL(new Blob([__OBSIDIAN_WORKER__ as string], { type: "text/javascript" }));
      const w = new Worker(url);
      URL.revokeObjectURL(url);
      w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; data?: unknown; error?: string; ms?: number }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok && e.data.data) { this.stats.lastMs = e.data.ms ?? 0; p.resolve(e.data.data as never); } else p.reject(new Error(e.data.error ?? "worker error"));
      };
      w.onerror = () => { this.failed = true; this.dispose(); };
      this.worker = w;
      return w;
    } catch { this.failed = true; return null; }
  }

  /** Runs an analytics computation off the main thread. Rejects (caller falls back) if the worker is unusable. */
  run(req: WorkerRequest): { promise: Promise<FullAnalytics>; cancel: () => void } {
    const w = this.ensure();
    if (!w) return { promise: Promise.reject(new Error("no worker")), cancel: () => {} };
    const id = ++this.seq;
    this.stats.requests++;
    const promise = new Promise<FullAnalytics>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (d: never) => void, reject });
      w.postMessage({ id, op: "analytics", ...req });
    });
    return {
      promise,
      cancel: () => {
        if (this.pending.delete(id)) { this.stats.cancelled++; w.postMessage({ id: ++this.seq, op: "cancel", target: id }); }
      },
    };
  }

  /** Ranking of one entity kind over a day range, read and merged inside the worker (the row read never touches the UI thread). */
  rankings(req: { dbName: string; account: string; kind: EntityKind; fromDay: string; toDay: string; sortBy?: "listenedMs" | "qualifiedPlays"; limit: number; extraRows: EntityAgg[] }): { promise: Promise<RankedItem[]>; cancel: () => void } {
    const w = this.ensure();
    if (!w) return { promise: Promise.reject(new Error("no worker")), cancel: () => {} };
    const id = ++this.seq;
    this.stats.requests++;
    const promise = new Promise<RankedItem[]>((resolve, reject) => { this.pending.set(id, { resolve, reject }); w.postMessage({ id, op: "rankings", ...req }); });
    return { promise, cancel: () => { if (this.pending.delete(id)) { this.stats.cancelled++; w.postMessage({ id: ++this.seq, op: "cancel", target: id }); } } };
  }

  invalidate(): void { this.worker?.postMessage({ id: ++this.seq, op: "invalidate" }); }

  dispose(): void {
    for (const p of this.pending.values()) p.reject(new Error("worker disposed"));
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
  }
}
