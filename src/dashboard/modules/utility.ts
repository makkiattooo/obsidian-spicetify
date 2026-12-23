/** Utility modules (6): clock, date, session-timer, configurable-text, spacer, divider. */
import { replace, h, setText } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import { locale, t } from "../../i18n/index.ts";
import type { ModuleDefinition } from "../types.ts";
import { defineModule, refreshPaused } from "./shared.ts";

const APP_START = Date.now();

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
        setText(timeEl, now.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: ctx.instance.config.showSeconds ? "2-digit" : undefined, hour12: ctx.instance.config.format === "12h" }));
        setText(dateEl, ctx.instance.config.showDate !== false ? now.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" }) : "");
      };
      tick(); scope.interval(tick, 1000);
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "date", category: "utility", pattern: "timer", name: "Date", icon: "calendar", size: [3, 2, 2, 1, 6, 3], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:date");
      const day = h("span", { className: "oh-timer-value" }), rest = h("span", { className: "oh-muted" });
      replace(ctx.container, h("div", { className: "oh-timer" }, day, rest));
      const draw = () => {
        const d = new Date();
        setText(day, d.toLocaleDateString(locale(), { day: "numeric", month: "long" }));
        setText(rest, d.toLocaleDateString(locale(), { weekday: "long", year: "numeric" }));
      };
      draw();
      scope.interval(draw, 30_000); // rolls over at midnight and after the computer wakes up
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "session-timer", category: "utility", pattern: "timer", name: "Session Timer", icon: "timer", size: [3, 2, 2, 1, 6, 3], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:session");
      // The listening session of the local history; without history, the time since Obsidian started.
      let start = APP_START;
      const draw = () => setText(val, fmtDuration(Date.now() - start));
      const sync = () => {
        if (!ctx.deps.store.get().historyEnabled) { start = APP_START; draw(); return; }
        void ctx.deps.history.getSessionStats().then((s) => { start = s?.live ? s.startTs : APP_START; draw(); }).catch(() => undefined);
      };
      const val = h("span", { className: "oh-timer-value" }, "0s");
      replace(ctx.container, h("div", { className: "oh-timer" }, val, h("span", { className: "oh-muted" }, t("home.mod.activeSession"))));
      draw(); sync();
      scope.add(ctx.deps.history.events.on("changed", sync));
      scope.interval(() => { if (!refreshPaused()) draw(); }, 1000);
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
