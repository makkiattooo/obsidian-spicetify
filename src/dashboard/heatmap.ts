/**
 * Calendar heatmap (GitHub-style): weeks as columns, weekdays as rows, month and weekday labels, legend and
 * per-day tooltips. Shared by Home ("Listening Heatmap" module) and Obsidian Insights.
 */
import { h } from "../core/dom.ts";
import { fmtDuration } from "../core/format.ts";
import { locale, t } from "../i18n/index.ts";
import { heatGrid, parseDay, type DayValue } from "../insights/series.ts";

export function mountHeatmap(days: DayValue[], onPick?: (day: string) => void): HTMLElement {
  const { cells, weeks, monthStarts } = heatGrid(days);
  const loc = locale();
  const dayFmt = new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
  const monFmt = new Intl.DateTimeFormat(loc, { month: "short" });
  const wdFmt = new Intl.DateTimeFormat(loc, { weekday: "short" });
  // Monday-first labels for rows 0, 2, 4 (Mon, Wed, Fri)
  const wdLabel = (row: number) => wdFmt.format(new Date(2024, 0, 1 + row));
  const grid = h("div", { className: "oh-heat2-grid", style: `--weeks:${weeks}` });
  for (const m of monthStarts) grid.append(h("span", { className: "oh-heat2-month", style: `grid-column:${m.week + 1}; grid-row:1` }, monFmt.format(new Date(m.year, m.month, 1))));
  for (const r of [0, 2, 4]) grid.append(h("span", { className: "oh-heat2-wd", style: `grid-row:${r + 2}` }, wdLabel(r)));
  for (const c of cells) {
    const label = `${dayFmt.format(parseDay(c.key))}: ${c.ms > 0 ? fmtDuration(c.ms) : t("ins.heat.none")}`;
    if (onPick && c.ms > 0) grid.append(h("button", { type: "button", className: `oh-heat2-cell l${c.level}`, style: `grid-column:${c.week + 2}; grid-row:${c.row + 2}`, title: label, "aria-label": label, "data-key": c.key, onClick: () => onPick(c.key) }));
    else grid.append(h("i", { className: `oh-heat2-cell l${c.level}`, style: `grid-column:${c.week + 2}; grid-row:${c.row + 2}`, title: label, "aria-label": label, role: "img" }));
  }
  const legend = h("div", { className: "oh-heat2-legend", "aria-hidden": "true" }, h("span", {}, t("ins.heat.less")), ...[0, 1, 2, 3, 4].map((l) => h("i", { className: `oh-heat2-cell l${l}` })), h("span", {}, t("ins.heat.more")));
  return h("div", { className: "oh-heat2", role: "group", "aria-label": t("ins.c.heatmap") }, grid, legend);
}
