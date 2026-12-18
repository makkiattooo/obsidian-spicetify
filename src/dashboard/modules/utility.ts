/** Utility modules (6): clock, date, session-timer, configurable-text, spacer, divider. */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import { locale, t } from "../../i18n/index.ts";
import type { ModuleDefinition } from "../types.ts";
import { defineModule } from "./shared.ts";

export const UTILITY_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "clock", category: "utility", pattern: "timer", name: "Clock", icon: "clock", size: [3, 2, 2, 1, 8, 4],
    config: [{ key: "format", label: "cfg.format", type: "select", options: [{ value: "24h", label: "cfg.format.24" }, { value: "12h", label: "cfg.format.12" }] }, { key: "showSeconds", label: "cfg.showSeconds", type: "boolean" }, { key: "showDate", label: "cfg.showDate", type: "boolean" }],
    defaults: { format: "24h", showSeconds: false, showDate: true }, deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:clock");
      const timeEl = h("span", { className: "oh-timer-value" }), dateEl = h("span", { className: "oh-muted" });
      replace(ctx.container, h("div", { className: "oh-timer" }, timeEl, dateEl));
      const tick = () => {
        const now = new Date();
        timeEl.textContent = now.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: ctx.instance.config.showSeconds ? "2-digit" : undefined, hour12: ctx.instance.config.format === "12h" });
        dateEl.textContent = ctx.instance.config.showDate !== false ? now.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" }) : "";
      };
      tick(); scope.interval(tick, 1000);
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "date", category: "utility", pattern: "timer", name: "Date", icon: "calendar", size: [3, 2, 2, 1, 6, 3], deps: ["clock"],
    render(ctx) {
      const d = new Date();
      replace(ctx.container, h("div", { className: "oh-timer" },
        h("span", { className: "oh-timer-value" }, d.toLocaleDateString(locale(), { day: "numeric", month: "long" })),
        h("span", { className: "oh-muted" }, d.toLocaleDateString(locale(), { weekday: "long", year: "numeric" }))));
    },
  }),
  defineModule({
    type: "session-timer", category: "utility", pattern: "timer", name: "Session Timer", icon: "timer", size: [3, 2, 2, 1, 6, 3], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:session"); const start = Date.now();
      const val = h("span", { className: "oh-timer-value" }, "0s");
      replace(ctx.container, h("div", { className: "oh-timer" }, val, h("span", { className: "oh-muted" }, t("home.mod.activeSession"))));
      scope.interval(() => { val.textContent = fmtDuration(Date.now() - start); }, 1000);
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "configurable-text", category: "utility", pattern: "utility", name: "Configurable Text", icon: "typography", size: [4, 2, 2, 1, 12, 4],
    config: [{ key: "heading", label: "cfg.heading", type: "text", placeholder: "" }, { key: "body", label: "cfg.body", type: "text", placeholder: "" }],
    defaults: { heading: "", body: "" }, deps: [],
    render(ctx) {
      const heading = String(ctx.instance.config.heading ?? ""), body = String(ctx.instance.config.body ?? "");
      if (!heading && !body) { replace(ctx.container, h("p", { className: "oh-muted" }, t("home.mod.textEmpty"))); return; }
      replace(ctx.container, h("div", { className: "oh-note" }, heading ? h("h4", {}, heading) : null, body ? h("p", {}, body) : null));
    },
  }),
  defineModule({
    type: "spacer", category: "utility", pattern: "utility", name: "Spacer", icon: "grid", size: [2, 1, 1, 1, 12, 6], deps: [],
    render(ctx) { replace(ctx.container, h("div", { className: "oh-spacer-fill" }, ctx.isEditing ? t("mod.spacer") : "")); },
  }),
  defineModule({
    type: "divider", category: "utility", pattern: "utility", name: "Divider", icon: "minus", size: [12, 1, 2, 1, 12, 1],
    config: [{ key: "label", label: "cfg.label", type: "text", placeholder: "" }], defaults: { label: "" }, deps: [],
    render(ctx) {
      const label = String(ctx.instance.config.label ?? "").trim();
      replace(ctx.container, h("div", { className: "oh-divider" }, label ? h("span", {}, label) : null, h("i", {})));
    },
  }),
];
