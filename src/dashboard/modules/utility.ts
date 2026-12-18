/**
 * Utility Dashboard Modules (6):
 * clock, date, session-timer, configurable-text, spacer, divider.
 */
import { h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import type { ModuleDefinition } from "../types.ts";

export const UTILITY_MODULES: ModuleDefinition[] = [
  {
    type: "clock",
    category: "utility",
    name: "Clock",
    description: "Live local digital clock with optional seconds and date.",
    icon: "clock",
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 2, h: 1 },
    maxSize: { w: 8, h: 4 },
    configSchema: [
      { key: "format", label: "Format", type: "select", options: [{ value: "24h", label: "24-hour" }, { value: "12h", label: "12-hour" }] },
      { key: "showSeconds", label: "Show seconds", type: "boolean" },
      { key: "showDate", label: "Show date", type: "boolean" },
    ],
    defaultConfig: { format: "24h", showSeconds: false, showDate: true },
    dataDependencies: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:clock");
      const timeEl = h("div", { className: "ob-mod-clock-time" });
      const dateEl = h("div", { className: "ob-mod-muted" });
      ctx.container.replaceChildren(h("div", { className: "ob-mod-clock" }, timeEl, dateEl));

      const tick = () => {
        const now = new Date();
        const is12 = ctx.instance.config.format === "12h";
        const showSec = !!ctx.instance.config.showSeconds;
        timeEl.textContent = now.toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          second: showSec ? "2-digit" : undefined,
          hour12: is12,
        });
        dateEl.textContent =
          ctx.instance.config.showDate !== false
            ? now.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
            : "";
      };

      tick();
      scope.interval(tick, 1000);
      return () => scope.dispose();
    },
  },

  {
    type: "date",
    category: "utility",
    name: "Date",
    description: "Current calendar date and weekday.",
    icon: "calendar",
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 2, h: 1 },
    maxSize: { w: 6, h: 3 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:date");
      const dayEl = h("div", { className: "ob-mod-kpi-val" });
      const subEl = h("div", { className: "ob-mod-muted" });
      ctx.container.replaceChildren(h("div", { className: "ob-mod-clock" }, dayEl, subEl));

      const tick = () => {
        const now = new Date();
        dayEl.textContent = now.toLocaleDateString(undefined, { month: "short", day: "numeric" });
        subEl.textContent = now.toLocaleDateString(undefined, { weekday: "long", year: "numeric" });
      };
      tick();
      scope.interval(tick, 60_000);
      return () => scope.dispose();
    },
  },

  {
    type: "session-timer",
    category: "utility",
    name: "Session Timer",
    description: "Elapsed time since Obsidian started this listening session.",
    icon: "timer",
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 2, h: 1 },
    maxSize: { w: 6, h: 3 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:session-timer");
      const start = Date.now();
      const val = h("div", { className: "ob-mod-kpi-val" }, "0m");
      ctx.container.replaceChildren(h("div", { className: "ob-mod-clock" }, val, h("div", { className: "ob-mod-muted" }, "Active session")));
      scope.interval(() => {
        val.textContent = fmtDuration(Date.now() - start);
      }, 1000);
      return () => scope.dispose();
    },
  },

  {
    type: "configurable-text",
    category: "utility",
    name: "Configurable Text",
    description: "Custom plain-text note, mantra, or section heading.",
    icon: "typography",
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 2, h: 1 },
    maxSize: { w: 12, h: 4 },
    configSchema: [
      { key: "heading", label: "Heading", type: "text", placeholder: "Note title" },
      { key: "body", label: "Body text", type: "text", placeholder: "Write your note…" },
    ],
    defaultConfig: { heading: "Obsidian Note", body: "Customize this text in module settings." },
    dataDependencies: [],
    render(ctx) {
      const heading = String(ctx.instance.config.heading ?? "");
      const body = String(ctx.instance.config.body ?? "");
      ctx.container.replaceChildren(
        h(
          "div",
          { className: "ob-mod-text" },
          heading ? h("div", { className: "ob-mod-title" }, heading) : null,
          h("div", { className: "ob-mod-sub" }, body),
        ),
      );
    },
  },

  {
    type: "spacer",
    category: "utility",
    name: "Spacer",
    description: "Empty structural space to balance your dashboard grid.",
    icon: "grid",
    defaultSize: { w: 2, h: 1 },
    minSize: { w: 1, h: 1 },
    maxSize: { w: 12, h: 6 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: [],
    render(ctx) {
      ctx.container.replaceChildren(h("div", { className: "ob-mod-spacer" }, ctx.isEditing ? "Spacer" : ""));
    },
  },

  {
    type: "divider",
    category: "utility",
    name: "Divider",
    description: "Subtle horizontal divider line with optional section label.",
    icon: "minus",
    defaultSize: { w: 12, h: 1 },
    minSize: { w: 2, h: 1 },
    maxSize: { w: 12, h: 1 },
    configSchema: [{ key: "label", label: "Section label", type: "text", placeholder: "Optional label" }],
    defaultConfig: { label: "" },
    dataDependencies: [],
    render(ctx) {
      const label = String(ctx.instance.config.label ?? "").trim();
      ctx.container.replaceChildren(
        h(
          "div",
          { className: "ob-mod-divider" },
          label ? h("span", { className: "ob-mod-divider-lbl" }, label) : null,
          h("span", { className: "ob-mod-divider-line" }),
        ),
      );
    },
  },
];
