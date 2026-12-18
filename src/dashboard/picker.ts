/** Module library: searchable, filterable catalogue with live-looking previews, installed indicators and recommendations. */
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { openHomeDialog } from "./dialog.ts";
import { moduleName } from "./modules/shared.ts";
import type { ModuleRegistry } from "./registry.ts";
import type { ModuleCategory, ModuleDefinition } from "./types.ts";

const CATEGORIES: (ModuleCategory | "all")[] = ["all", "playback", "library", "discovery", "analytics", "utility"];
const RECOMMENDED = ["now-playing", "quick-access", "listening-overview", "listening-activity", "top-artists", "new-releases", "recently-played", "lyrics"];

const bars = (n: number, cls = "") => Array.from({ length: n }, (_, i) => h("i", { className: cls, style: `height:${28 + ((i * 37) % 60)}%` }));
const lines = (n: number) => Array.from({ length: n }, (_, i) => h("i", { style: `width:${90 - ((i * 23) % 50)}%` }));

/** Small illustration that mirrors the module's real presentation pattern. */
export function modulePreview(pattern: string): HTMLElement {
  const wrap = (cls: string, ...kids: (HTMLElement | null)[]) => h("div", { className: `oh-pv oh-pv-${cls}`, "aria-hidden": "true" }, ...kids);
  switch (pattern) {
    case "picks": return wrap("tracks", ...[0, 1, 2].map(() => h("span", {}, h("b", {}), h("em", {}, h("i", {}), h("i", {})))));
    case "media": return wrap("media", ...[0, 1, 2, 3].map(() => h("span", {}, h("b", {}), h("i", {}))));
    case "discovery": return wrap("media", ...[0, 1, 2].map(() => h("span", {}, h("b", {}), h("i", {}))));
    case "tracks": return wrap("tracks", ...[0, 1, 2].map(() => h("span", {}, h("b", {}), h("em", {}, h("i", {}), h("i", {})))));
    case "artists": return wrap("artists", ...[0, 1, 2].map((i) => h("span", {}, h("b", { className: "is-round" }), h("em", {}, h("i", {}), h("i", { className: "bar", style: `width:${80 - i * 22}%` })))));
    case "playback": return wrap("playback", h("b", {}), h("em", {}, h("i", {}), h("i", {}), h("u", {}, h("s", {})), h("span", {}, h("a", {}), h("a", { className: "p" }), h("a", {}))));
    case "stats": return wrap("stats", ...[0, 1, 2].map((i) => h("span", {}, h("strong", {}, ["12h", "148", "37"][i]), h("i", {}))));
    case "chart": return wrap("chart", ...bars(14));
    case "timer": return wrap("timer", h("strong", {}, "12:30"), h("i", {}));
    case "lyrics": return wrap("lyrics", ...lines(5));
    default: return wrap("utility", ...lines(3));
  }
}

/** Individual, localized description of one module (never a generic category/pattern text). */
export function descOf(d: ModuleDefinition): string {
  const key = `moddesc.${d.type}`;
  const v = t(key);
  return v === key ? d.description || d.name : v;
}

const needsHistory = (d: ModuleDefinition): boolean => d.dataDependencies.includes("history") && !historyOn();
let historyOn = (): boolean => true;
export function setHistoryProbe(fn: () => boolean): void { historyOn = fn; }

export function openModuleLibrary(registry: ModuleRegistry, installed: () => Map<string, number>, onAdd: (type: string) => void): void {
  let cat: ModuleCategory | "all" = "all";
  let query = "";
  openHomeDialog({
    title: t("home.library.title"), subtitle: t("home.library.subtitle"), wide: true, className: "oh-library",
    build(body, close) {
      const grid = h("div", { className: "oh-lib-grid", role: "list" });
      const count = h("p", { className: "oh-lib-count", "aria-live": "polite" });
      const chips = h("div", { className: "oh-lib-cats", role: "tablist", "aria-label": t("home.library.categories") });
      const catLabel = (c: ModuleCategory | "all") => t(`home.cat.${c}`);
      const search = h("input", { className: "oh-input", type: "search", placeholder: t("home.searchModules"), "aria-label": t("home.searchModules"), "data-autofocus": "true", onInput: (e: Event) => { query = (e.target as HTMLInputElement).value; draw(); } });

      const card = (d: ModuleDefinition, rec: boolean): HTMLElement => {
        const n = installed().get(d.type) ?? 0;
        const add = h("button", { className: "oh-btn oh-btn-primary", type: "button", "aria-label": `${t("home.library.add")}: ${moduleName(d)}`, onClick: () => { onAdd(d.type); draw(); } }, icon("add", { size: 16 }), h("span", {}, t("home.library.add")));
        return h("article", { className: "oh-lib-card", role: "listitem" },
          modulePreview(d.pattern ?? "utility"),
          h("div", { className: "oh-lib-meta" },
            h("div", { className: "oh-lib-name" }, icon(d.icon, { size: 16 }), h("strong", {}, moduleName(d)),
              rec ? h("span", { className: "oh-badge is-accent" }, t("home.library.recommended")) : null),
            h("p", {}, descOf(d)),
            h("p", { className: "oh-lib-size" }, t("home.library.size", { w: d.defaultSize.w, h: d.defaultSize.h, minw: d.minSize.w, minh: d.minSize.h }), d.configSchema.length ? ` · ${t("home.library.configurable", { n: d.configSchema.length })}` : ""),
            needsHistory(d) ? h("p", { className: "oh-lib-warn" }, icon("warning", { size: 16 }), t("home.library.needsHistory")) : null,
            h("div", { className: "oh-lib-foot" },
              n > 0 ? h("span", { className: "oh-badge" }, icon("check", { size: 16 }), t("home.library.installed", { n })) : h("span", { className: "oh-lib-size" }, `${d.defaultSize.w}×${d.defaultSize.h}`),
              add)));
      };

      const draw = () => {
        const q = query.trim().toLowerCase();
        const all = registry.all().filter((d) => (cat === "all" || d.category === cat) && (!q || moduleName(d).toLowerCase().includes(q) || d.name.toLowerCase().includes(q) || d.type.includes(q)));
        const have = installed();
        const rec = cat === "all" && !q ? all.filter((d) => RECOMMENDED.includes(d.type) && !have.has(d.type)).slice(0, 4) : [];
        const recSet = new Set(rec.map((d) => d.type));
        count.textContent = t("home.library.count", { n: all.length });
        if (!all.length) { replace(grid, h("div", { className: "oh-empty" }, icon("search", { size: 28 }), h("p", {}, t("home.library.noResults")))); return; }
        const kids: HTMLElement[] = [];
        if (rec.length) { kids.push(h("h3", { className: "oh-lib-sec" }, t("home.library.recommended"))); kids.push(...rec.map((d) => card(d, true))); kids.push(h("h3", { className: "oh-lib-sec" }, t("home.library.all"))); }
        kids.push(...all.filter((d) => !recSet.has(d.type)).map((d) => card(d, false)));
        replace(grid, ...kids);
        chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.cat === cat ? "true" : "false"));
        chips.querySelectorAll("button").forEach((b) => b.classList.toggle("is-active", b.dataset.cat === cat));
      };

      replace(chips, ...CATEGORIES.map((c) => h("button", { className: "oh-chip", type: "button", role: "tab", "data-cat": c, onClick: () => { cat = c; draw(); } }, catLabel(c))));
      replace(body, h("div", { className: "oh-lib-bar" }, h("div", { className: "oh-search" }, icon("search", { size: 16 }), search), count), chips, grid);
      void close;
      draw();
    },
    footer: (close) => [h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: close }, t("close"))],
  });
}
