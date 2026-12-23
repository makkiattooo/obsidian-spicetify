/** Module catalogue: categories, search and filters on the left, one module with a live preview and its options on the right. */
import { h, replace } from "../core/dom.ts";
import type { Disposer } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { fold } from "../pages/model.ts";
import { openHomeDialog } from "./dialog.ts";
import { configForm, livePreview, type Draft, type Size } from "./form.ts";
import { moduleName } from "./modules/shared.ts";
import type { ModuleRegistry } from "./registry.ts";
import type { DashboardRuntimeDeps, DataDependency, ModuleCategory, ModuleDefinition } from "./types.ts";

type Cat = ModuleCategory | "all" | "installed";
const CATEGORIES: Cat[] = ["all", "playback", "library", "discovery", "analytics", "utility", "installed"];
const RECOMMENDED = ["now-playing", "quick-access", "listening-overview", "listening-activity", "top-artists", "new-releases", "recently-played", "lyrics"];
const SOURCES: Record<DataDependency, "spotify" | "history" | "player" | "local"> = { playback: "player", queue: "player", connect: "player", lyrics: "spotify", library: "spotify", discovery: "spotify", history: "history", clock: "local" };

/** Where a module's numbers and covers come from, in the user's words. */
export const sourcesOf = (d: ModuleDefinition): string[] => [...new Set(d.dataDependencies.map((x) => SOURCES[x]))].map((s) => t(`home.source.${s}`));

/** Individual, localized description of one module (never a generic category/pattern text). */
export function descOf(d: ModuleDefinition): string {
  const key = `moddesc.${d.type}`;
  const v = t(key);
  return v === key ? d.description || d.name : v;
}

export function openModuleLibrary(o: { registry: ModuleRegistry; deps: DashboardRuntimeDeps; installed: () => Map<string, number>; onAdd: (type: string, config?: Draft, size?: Size) => void }): void {
  const { registry, deps, installed } = o;
  let cat: Cat = "all", query = "", picked = "", stop: Disposer | null = null;
  openHomeDialog({
    title: t("home.library.title"), subtitle: t("home.library.subtitle"), wide: true, className: "oh-library",
    onClose: () => stop?.(),
    build(body) {
      const list = h("div", { className: "oh-lib-list", role: "listbox", "aria-label": t("home.library.title") }), side = h("div", { className: "oh-lib-side", "aria-live": "polite" });
      const nav = h("nav", { className: "oh-lib-cats", "aria-label": t("home.library.categories") });
      const search = h("input", { className: "oh-input", type: "search", placeholder: t("home.searchModules"), "aria-label": t("home.searchModules"), "data-autofocus": "true", onInput: () => { query = search.value; draw(); }, onKeyDown: (e: KeyboardEvent) => { if (e.key === "ArrowDown") { e.preventDefault(); list.querySelector<HTMLElement>("[role=option]")?.focus(); } } });
      const text = new Map(registry.all().map((d) => [d.type, fold(`${moduleName(d)} ${d.name} ${descOf(d)} ${sourcesOf(d).join(" ")} ${t(`home.cat.${d.category}`)}`)]));
      const inCat = (d: ModuleDefinition, c: Cat, have: Map<string, number>) => c === "all" || (c === "installed" ? have.has(d.type) : d.category === c);
      const add = (d: ModuleDefinition, config?: Draft, size?: Size) => { o.onAdd(d.type, config, size); draw(); };

      const open = (d: ModuleDefinition) => {
        picked = d.type;
        stop?.(); stop = null;
        for (const el of list.querySelectorAll("[role=option]")) el.setAttribute("aria-selected", String((el as HTMLElement).dataset.type === d.type));
        const draft: Draft = structuredClone(d.defaultConfig), size: Size = { ...d.defaultSize };
        const view = livePreview(d, draft, size, deps);
        stop = view.dispose;
        const off = d.dataDependencies.includes("history") && !deps.store.get().historyEnabled;
        replace(side,
          h("header", {}, icon(d.icon, { size: 24 }), h("div", {}, h("h3", {}, moduleName(d)), h("p", {}, descOf(d)))),
          h("p", { className: "oh-lib-facts" }, ...[...sourcesOf(d), t("home.library.sizes", { min: `${d.minSize.w}×${d.minSize.h}`, max: `${d.maxSize.w}×${d.maxSize.h}` })].map((x) => h("span", {}, x))),
          off ? h("p", { className: "oh-lib-warn" }, icon("warning", { size: 16 }), t("home.library.needsHistory")) : null,
          view.el,
          configForm(d, draft, size, deps, view.refresh),
          h("footer", {}, h("button", { className: "oh-btn oh-btn-primary", type: "button", onClick: () => add(d, draft, size) }, icon("add", { size: 16 }), h("span", {}, t("home.library.add")))));
        side.scrollTop = 0;
      };

      const item = (d: ModuleDefinition, n: number, rec: boolean) => h("div", { className: "oh-lib-item", role: "option", tabIndex: 0, "data-type": d.type, "aria-selected": String(picked === d.type), onClick: () => open(d),
        onKeyDown: (e: KeyboardEvent) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(d); return; }
          const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          const all = [...list.querySelectorAll<HTMLElement>("[role=option]")], at = all.indexOf(e.currentTarget as HTMLElement) + step;
          if (at < 0) search.focus(); else all[at]?.focus();
        } },
        h("span", { className: "oh-lib-icon" }, icon(d.icon, { size: 20 })),
        h("span", { className: "oh-lib-text" }, h("strong", {}, moduleName(d), rec ? h("em", {}, t("home.library.recommended")) : null), h("small", {}, descOf(d))),
        n ? h("span", { className: "oh-lib-n", title: t("home.library.installed", { n }) }, icon("check", { size: 16 }), n > 1 ? String(n) : null) : null,
        h("button", { className: "oh-icon-btn is-small", type: "button", title: t("home.library.quickAdd"), "aria-label": `${t("home.library.quickAdd")}: ${moduleName(d)}`, onClick: (e: Event) => { e.stopPropagation(); add(d); } }, icon("add", { size: 20 })));

      const draw = () => {
        const words = fold(query).split(/\s+/).filter(Boolean), have = installed(), top = list.scrollTop;
        const hit = registry.all().filter((d) => words.every((w) => text.get(d.type)!.includes(w)));
        const shown = hit.filter((d) => inCat(d, cat, have));
        const rec = (d: ModuleDefinition) => cat === "all" && !words.length && !have.has(d.type) && RECOMMENDED.includes(d.type);
        shown.sort((a, b) => Number(rec(b)) - Number(rec(a)));
        replace(nav, ...CATEGORIES.map((c) => h("button", { type: "button", className: cat === c ? "is-active" : "", "aria-current": cat === c ? "true" : undefined, onClick: () => { cat = c; draw(); list.scrollTop = 0; } }, h("span", {}, t(`home.cat.${c}`)), h("small", {}, String(hit.filter((d) => inCat(d, c, have)).length)))));
        replace(list, ...(shown.length ? shown.map((d) => item(d, have.get(d.type) ?? 0, rec(d))) : [h("div", { className: "oh-empty" }, icon("search", { size: 28 }), h("p", {}, t("home.library.noResults")))]));
        list.scrollTop = top;
        if (!picked && shown.length) open(shown[0]);
      };
      replace(body, h("div", { className: "oh-lib-left" }, h("div", { className: "oh-search" }, icon("search", { size: 16 }), search), nav), list, side);
      draw();
    },
  });
}
