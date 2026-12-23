/** Pure helpers that turn sparse analytics series into dense, chart-ready ones (testable without a DOM). */
import type { FullAnalytics } from "../history/analytics.ts";

export interface DayValue { key: string; listenedMs: number; qualifiedPlays: number }

const pad = (n: number) => String(n).padStart(2, "0");
export const keyOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (k: string): Date => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };

/** Every calendar day of the analysed window (days without listening are explicit zeros). Capped to `maxDays` most recent days. */
export function denseDaily(a: Pick<FullAnalytics, "dailySeries" | "window">, nowMs: number, maxDays = 371): DayValue[] {
  const by = new Map(a.dailySeries.map((d) => [d.key, d]));
  const first = a.dailySeries.length ? parseDay(a.dailySeries[0].key) : null;
  const toTs = Math.min(a.window.to || nowMs, nowMs);
  let from = a.window.from > 0 && a.window.days < 36500 ? new Date(a.window.from) : first ?? new Date(toTs);
  if (first && first < from) from = first;
  const end = new Date(toTs);
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const out: DayValue[] = [];
  for (const d = new Date(start); d <= last && out.length < 5000; d.setDate(d.getDate() + 1)) {
    const k = keyOf(d);
    const v = by.get(k);
    out.push({ key: k, listenedMs: v?.listenedMs ?? 0, qualifiedPlays: v?.qualifiedPlays ?? 0 });
  }
  return out.slice(-maxDays);
}

/** 0..4 intensity (quartiles of the busiest day); 0 only for real zero. */
export function levelOf(ms: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (ms <= 0 || max <= 0) return 0;
  const r = ms / max;
  return r < 0.25 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : 4;
}

export interface HeatCell { key: string; ms: number; level: 0 | 1 | 2 | 3 | 4; week: number; row: number }

/** Calendar grid: one column per week (Monday first), 7 rows. Returns cells plus the week index where each month begins. */
export function heatGrid(days: DayValue[], weekStartsOn = 1): { cells: HeatCell[]; weeks: number; monthStarts: { week: number; month: number; year: number }[] } {
  if (!days.length) return { cells: [], weeks: 0, monthStarts: [] };
  const max = days.reduce((m, d) => Math.max(m, d.listenedMs), 0);
  const first = parseDay(days[0].key);
  const offset = (first.getDay() - weekStartsOn + 7) % 7;
  const cells: HeatCell[] = [];
  const monthStarts: { week: number; month: number; year: number }[] = [];
  let lastMonth = -1;
  days.forEach((d, i) => {
    const idx = i + offset;
    const week = Math.floor(idx / 7);
    const row = idx % 7;
    const dt = parseDay(d.key);
    if (dt.getMonth() !== lastMonth && (row === 0 || i === 0 || dt.getDate() <= 7)) {
      if (!monthStarts.length || monthStarts[monthStarts.length - 1].week !== week) monthStarts.push({ week, month: dt.getMonth(), year: dt.getFullYear() });
      lastMonth = dt.getMonth();
    }
    cells.push({ key: d.key, ms: d.listenedMs, level: levelOf(d.listenedMs, max), week, row });
  });
  return { cells, weeks: Math.floor((days.length - 1 + offset) / 7) + 1, monthStarts };
}

/** The compared period laid under the days of the current one: the first day with the first, and so on. */
export function alignPrevious(days: DayValue[], previous: readonly { key: string; listenedMs: number; qualifiedPlays: number }[], from: number): DayValue[] {
  const by = new Map(previous.map((d) => [d.key, d])), f = new Date(from);
  return days.map((_, i) => { const key = keyOf(new Date(f.getFullYear(), f.getMonth(), f.getDate() + i)), v = by.get(key); return { key, listenedMs: v?.listenedMs ?? 0, qualifiedPlays: v?.qualifiedPlays ?? 0 }; });
}
