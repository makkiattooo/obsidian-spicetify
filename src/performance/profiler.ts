/**
 * Opt-in performance profiler, module status registry & sanitized error buffer.
 * Expensive observers stay completely off unless `config.profiling === true`.
 */
import { Scope } from "../core/lifecycle.ts";

export interface ModuleStatus {
  name: string;
  status: "ok" | "failed" | "disabled";
  initMs: number;
  error?: string;
}

const SECRET_RE = /(Bearer\s+[A-Za-z0-9._\-]+|AQ[A-Za-z0-9_\-]{20,}|sp_dc=[^;\s]+|token=[^&\s]+)/gi;
export function sanitizeError(err: unknown): string {
  const s = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? "Unknown error");
  return s.replace(SECRET_RE, "[REDACTED]").slice(0, 240);
}

export class Profiler {
  readonly modules = new Map<string, ModuleStatus>();
  readonly timings = new Map<string, number>();
  readonly errors: { ts: number; where: string; msg: string }[] = [];
  longTasks = 0;
  avgFrameMs: number | null = null;
  private profScope: Scope | null = null;

  recordModule(name: string, status: ModuleStatus["status"], initMs: number, err?: unknown): void {
    const error = err ? sanitizeError(err) : undefined;
    this.modules.set(name, { name, status, initMs: Math.round(initMs * 10) / 10, error });
    if (error) this.recordError(name, err);
  }

  recordError(where: string, err: unknown): void {
    this.errors.unshift({ ts: Date.now(), where, msg: sanitizeError(err) });
    if (this.errors.length > 30) this.errors.length = 30;
  }

  measure<T>(label: string, fn: () => T): T {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      return fn();
    } finally {
      const dt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      this.timings.set(label, Math.round(dt * 10) / 10);
    }
  }

  setEnabled(enabled: boolean): void {
    if (enabled && !this.profScope) {
      this.profScope = new Scope("profiler");
      this.longTasks = 0;
      if (typeof PerformanceObserver !== "undefined") {
        try {
          const po = new PerformanceObserver((list) => {
            this.longTasks += list.getEntries().length;
          });
          po.observe({ entryTypes: ["longtask"] });
          this.profScope.add(() => po.disconnect());
        } catch {
          /* longtask observer unsupported */
        }
      }
      // Lightweight 2-second frame sampler only while profiling is explicitly enabled
      let last = performance.now();
      let samples: number[] = [];
      let raf = 0;
      const tick = (now: number) => {
        const dt = now - last;
        last = now;
        if (dt > 0 && dt < 250) samples.push(dt);
        if (samples.length >= 60) {
          this.avgFrameMs = Math.round((samples.reduce((a, b) => a + b, 0) / samples.length) * 10) / 10;
          samples = [];
        }
        raf = requestAnimationFrame(tick);
      };
      if (typeof requestAnimationFrame === "function") {
        raf = requestAnimationFrame(tick);
        this.profScope.add(() => cancelAnimationFrame(raf));
      }
    } else if (!enabled && this.profScope) {
      this.profScope.dispose();
      this.profScope = null;
      this.avgFrameMs = null;
    }
  }

  memoryMB(): { used: number; limit: number } | null {
    const m = (performance as any)?.memory;
    if (!m) return null;
    return { used: Math.round(m.usedJSHeapSize / 1048576), limit: Math.round(m.jsHeapSizeLimit / 1048576) };
  }

  dispose(): void {
    this.setEnabled(false);
  }
}
