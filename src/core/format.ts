import { locale as activeLocale } from "../i18n/index.ts";

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hh = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return hh > 0 ? `${hh}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Human duration: "3 h 12 min" / "3 godz. 12 min" via Intl unit formatting. */
export function formatDuration(ms: number, locale: string): string {
  const totalMin = Math.round(Math.max(0, ms) / 60000);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  const unit = (v: number, u: "hour" | "minute") => new Intl.NumberFormat(locale, { style: "unit", unit: u, unitDisplay: "short" }).format(v);
  if (totalMin === 0 && ms > 0) { // "0 min" would deny a real listen
    const sec = (n: number) => new Intl.NumberFormat(locale, { style: "unit", unit: "second", unitDisplay: "short" }).format(n);
    return ms < 1000 ? `<${sec(1)}` : sec(Math.floor(ms / 1000));
  }
  if (hh === 0) return unit(mm, "minute");
  if (mm === 0) return unit(hh, "hour");
  return `${unit(hh, "hour")} ${unit(mm, "minute")}`;
}

export function formatNumber(n: number, locale: string, opts?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, opts).format(n);
}

export function formatPercent(ratio: number, locale: string): string {
  if (!Number.isFinite(ratio)) return "—";
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(ratio);
}

export const fmtClock = formatClock;
export function fmtDuration(ms: number, locale = activeLocale()): string {
  return formatDuration(ms, locale);
}
export function fmtPct(ratio: number, locale = activeLocale()): string {
  return formatPercent(ratio, locale);
}

export function formatDate(ts: number, locale: string, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  return new Intl.DateTimeFormat(locale, opts).format(new Date(ts));
}

export function formatRelative(ts: number, now: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const diff = ts - now;
  const abs = Math.abs(diff);
  const table: [number, Intl.RelativeTimeFormatUnit][] = [
    [60_000, "second"],
    [3_600_000, "minute"],
    [86_400_000, "hour"],
    [604_800_000, "day"],
    [2_629_800_000, "week"],
    [31_557_600_000, "month"],
    [Infinity, "year"],
  ];
  const div: Record<string, number> = { second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_629_800_000, year: 31_557_600_000 };
  for (const [limit, unit] of table) {
    if (abs < limit) return rtf.format(Math.round(diff / div[unit]), unit);
  }
  return rtf.format(Math.round(diff / div.year), "year");
}

/** Local-day key YYYY-MM-DD. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
