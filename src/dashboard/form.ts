/** Options of one module: the form built from its schema, its sizes, and a live preview. Shared by the catalogue and by "Configure". */
import { h, replace } from "../core/dom.ts";
import type { Disposer } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import type { DashboardRuntimeDeps, ModuleConfigField, ModuleDefinition } from "./types.ts";
import { errorBlock } from "./kit.ts";
import { fitBody } from "./fit.ts";
import { applyLook, overflowOf } from "./look.ts";
import { CHROMELESS, instanceName } from "./modules/shared.ts";

export type Draft = Record<string, unknown>;
export interface Size { w: number; h: number }
export const SIZE_NAMES = ["small", "medium", "large", "full"] as const;

/** Ready-made sizes inside the module's own limits; equal ones are offered once. */
export function sizesOf(def: ModuleDefinition): { name: (typeof SIZE_NAMES)[number]; size: Size }[] {
  const { defaultSize: d, minSize: a, maxSize: z } = def;
  const fit = (w: number, hh: number): Size => ({ w: Math.max(a.w, Math.min(z.w, w)), h: Math.max(a.h, Math.min(z.h, hh)) });
  const all: Size[] = [fit(Math.ceil((a.w + d.w) / 2) - (d.w > a.w ? 1 : 0), Math.ceil((a.h + d.h) / 2)), fit(d.w, d.h), fit(Math.round(d.w * 1.5), d.h + 2), fit(12, d.h)];
  const seen = new Set<string>();
  return [1, 0, 2, 3].flatMap((i) => { const k = `${all[i].w}x${all[i].h}`; return seen.has(k) ? [] : (seen.add(k), [{ i, name: SIZE_NAMES[i], size: all[i] }]); }).sort((x, y) => x.i - y.i).map(({ name, size }) => ({ name, size }));
}

const label = (key: string): string => t(key);

function field(f: ModuleConfigField, draft: Draft, deps: DashboardRuntimeDeps, changed: () => void): HTMLElement {
  const set = (v: unknown) => { draft[f.key] = v; changed(); };
  const name = h("span", {}, label(f.label));
  if (f.type === "boolean") {
    const box = h("input", { type: "checkbox", className: "oh-check", checked: !!draft[f.key], onChange: () => set(box.checked) });
    return h("label", { className: "oh-field is-row" }, name, box);
  }
  if (f.type === "multi") {
    const values = (f.options ?? []).map((o) => o.value), now = () => (Array.isArray(draft[f.key]) ? (draft[f.key] as string[]) : values);
    return h("div", { className: "oh-field", role: "group", "aria-label": label(f.label) }, name, h("div", { className: "oh-chips" }, ...(f.options ?? []).map((o) => {
      const b = h("button", { className: `oh-chip${now().includes(o.value) ? " is-active" : ""}`, type: "button", "aria-pressed": String(now().includes(o.value)), onClick: () => {
        const on = !now().includes(o.value);
        set(values.filter((v) => (v === o.value ? on : now().includes(v))));
        b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", String(on));
      } }, label(o.label));
      return b;
    })));
  }
  if (f.key === "cardFormat") {
    // the shapes are easier to choose from a picture than from their names
    const chips = h("div", { className: "oh-formats", role: "radiogroup", "aria-label": label(f.label) }, ...(f.options ?? []).map((o) => {
      const on = String(draft[f.key] ?? "auto") === o.value;
      const b = h("button", { className: `oh-format${on ? " is-active" : ""}`, type: "button", role: "radio", "aria-checked": String(on), "data-format-choice": o.value, onClick: () => {
        set(o.value);
        for (const x of chips.children) { x.classList.toggle("is-active", x === b); x.setAttribute("aria-checked", String(x === b)); }
      } }, h("i", { "aria-hidden": "true" }, h("b", {}), h("u", {})), h("span", {}, label(o.label)));
      return b;
    }));
    return h("div", { className: "oh-field" }, name, chips);
  }
  if (f.type === "select") {
    const cur = String(draft[f.key] ?? "");
    const sel = h("select", { className: "oh-input", onChange: () => set(sel.value) });
    const fill = (list: { value: string; label: string }[]) => replace(sel, ...list.map((o) => h("option", { value: o.value, selected: o.value === cur }, o.label)));
    if (f.load) {
      fill([{ value: cur, label: t("home.state.loading") }]);
      const none = { value: "", label: t("cfg.choose") };
      f.load(deps).then((list) => fill([none, ...list, ...(cur && !list.some((o) => o.value === cur) ? [{ value: cur, label: cur }] : [])])).catch(() => fill([{ value: cur, label: t("home.state.error") }]));
    } else fill((f.options ?? []).map((o) => ({ value: o.value, label: label(o.label) })));
    return h("label", { className: "oh-field" }, name, sel);
  }
  if (f.type === "number") {
    const { min = 0, max = 999, step = 1 } = f;
    const inp = h("input", { className: "oh-input", type: "number", min: String(min), max: String(max), step: String(step), value: String(draft[f.key] ?? min), onInput: () => {
      const n = Number(inp.value);
      if (inp.value !== "" && Number.isFinite(n) && n >= min && n <= max) set(n); // a half-typed or impossible number never reaches the module
    }, onBlur: () => { inp.value = String(draft[f.key] ?? min); } });
    return h("label", { className: "oh-field" }, name, inp, f.key === "limit" && min === 0 ? h("small", {}, t("cfg.limitAuto")) : null);
  }
  const long = f.type === "uri-list" || f.key === "body";
  const inp = h(long ? "textarea" : "input", { className: "oh-input", ...(long ? { rows: "3" } : { type: "text" }), placeholder: f.placeholder ?? "", onInput: () => set((inp as HTMLInputElement).value) });
  (inp as HTMLInputElement).value = String(draft[f.key] ?? "");
  return h("label", { className: "oh-field" }, name, inp);
}

export function configForm(def: ModuleDefinition, draft: Draft, size: Size, deps: DashboardRuntimeDeps, changed: () => void): HTMLElement {
  const own = def.configSchema.filter((f) => !f.common), common = def.configSchema.filter((f) => f.common);
  const chips = h("div", { className: "oh-chips", role: "radiogroup", "aria-label": t("cfg.size") });
  const draw = (): void => replace(chips, ...sizesOf(def).map((s) => h("button", { className: `oh-chip${s.size.w === size.w && s.size.h === size.h ? " is-active" : ""}`, type: "button", role: "radio", "aria-checked": String(s.size.w === size.w && s.size.h === size.h), onClick: () => { Object.assign(size, s.size); draw(); changed(); } }, t(`cfg.size.${s.name}`), h("small", {}, `${s.size.w}×${s.size.h}`))));
  draw();
  // width and height on their own, within the module's limits
  const side = (key: "w" | "h", text: string) => {
    const lo = def.minSize[key], hi = def.maxSize[key];
    const inp = h("input", { className: "oh-input", type: "number", min: String(lo), max: String(hi), step: "1", value: String(size[key]), "data-size": key, onInput: () => {
      const n = Number(inp.value);
      if (Number.isInteger(n) && n >= lo && n <= hi) { size[key] = n; draw(); changed(); }
    }, onBlur: () => { inp.value = String(size[key]); } });
    return h("label", { className: "oh-field" }, h("span", {}, t(text)), inp);
  };
  const sides = h("div", { className: "oh-sides" });
  const drawSides = () => replace(sides, side("w", "cfg.width"), side("h", "cfg.height"));
  drawSides();
  chips.addEventListener("click", drawSides);
  const wrap = (f: ModuleConfigField) => ({ f, el: field(f, draft, deps, () => { sync(); changed(); }) });
  const rows = own.map(wrap), looks = common.map(wrap);
  const sync = () => { for (const r of [...rows, ...looks]) r.el.hidden = !!r.f.when && !r.f.when(draft); };
  sync();
  return h("div", { className: "oh-form" },
    ...rows.map((r) => r.el),
    h("div", { className: "oh-field" }, h("span", {}, t("cfg.size")), chips, sides),
    ...looks.map((r) => r.el),
    h("button", { className: "oh-btn oh-btn-ghost", type: "button", "data-reset": "true", onClick: (e: Event) => {
      for (const k of Object.keys(draft)) delete draft[k];
      Object.assign(draft, structuredClone(def.defaultConfig));
      Object.assign(size, def.defaultSize);
      (e.currentTarget as HTMLElement).closest(".oh-form")!.replaceWith(configForm(def, draft, size, deps, changed));
      changed();
    } }, t("home.menu.reset")));
}

/** The module itself with the draft's options, drawn again shortly after a change. Only one is ever mounted, and it goes away with the dialog. */
export function livePreview(def: ModuleDefinition, draft: Draft, size: Size, deps: DashboardRuntimeDeps): { el: HTMLElement; refresh: () => void; dispose: Disposer } {
  const title = h("h2", { className: "oh-card-title" }), body = h("div", { className: `oh-card-body oh-p-${def.pattern ?? "utility"}` });
  const head = h("header", { className: "oh-card-head" }, title), card = h("article", { className: `oh-card${CHROMELESS.has(def.type) ? " is-chromeless" : ""}`, "data-mod-type": def.type, "data-pattern": def.pattern ?? "utility" }, head, body);
  const el = h("div", { className: "oh-preview" }, h("small", {}, icon("check", { size: 16 }), t("home.library.live")), h("div", { className: "oh-preview-stage" }, card));
  let stop: Disposer | null = null, timer: ReturnType<typeof setTimeout> | null = null;
  const end = () => { const d = stop; stop = null; try { d?.(); } catch { /* a broken module must not block the dialog */ } };
  const stage = el.querySelector<HTMLElement>(".oh-preview-stage")!;
  /** The pixel size this module would have on the page now, then scaled down to the room in the dialog. */
  const scale = () => {
    const grid = document.querySelector<HTMLElement>(".oh-home:not([hidden]) .oh-grid"), gap = deps.store.get().gridGap;
    const cols = (grid && getComputedStyle(grid).gridTemplateColumns.split(" ").length) || 12, width = grid?.clientWidth || 1100, col = (width - gap * (cols - 1)) / cols;
    // the same rule the grid uses in a narrow window (see projectLayoutForColumns)
    const span = cols >= 12 ? Math.min(size.w, cols) : cols > 4 ? Math.max(1, Math.round((size.w * cols) / 12)) : size.w >= 7.2 || cols <= 2 ? cols : cols / 2;
    const w = Math.round(span * col + (span - 1) * gap), hh = size.h * 80 + (size.h - 1) * gap;
    // real size whenever it can be; a big module is scrolled rather than shrunk past reading
    const k = Math.min(1, Math.max(0.75, Math.min((stage.clientWidth || w) / w, 520 / hh)));
    Object.assign(card.style, { width: `${w}px`, height: `${hh}px`, transform: `scale(${k})`, transformOrigin: "top left", marginLeft: `${Math.max(0, ((stage.clientWidth || w) - w * k) / 2)}px` });
    stage.style.height = `${Math.round(Math.min(520, hh * k))}px`;
  };
  const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => scale()) : null;
  resize?.observe(stage);
  const draw = () => {
    end();
    title.textContent = instanceName(def, draft);
    head.hidden = !!draft.hideTitle;
    applyLook(card, draft);
    card.classList.toggle("is-short", size.h <= 2);
    card.classList.toggle("is-tiny", size.h <= 1);
    scale();
    replace(body);
    const unfit = fitBody(body, { title: instanceName(def, draft), mode: () => overflowOf(draft) });
    stop = unfit;
    try {
      const d = def.render({ container: body, instance: { id: "preview", type: def.type, x: 0, y: 0, ...size, config: { ...draft } }, deps, isEditing: false, onConfigChange: () => undefined });
      stop = () => { unfit(); if (typeof d === "function") d(); };
    } catch (e) { console.error(`[Obsidian] preview of "${def.type}" failed`, e); replace(body, errorBlock(t("home.state.error"), draw)); }
  };
  draw();
  return {
    el,
    refresh: () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; draw(); }, 250); },
    dispose: () => { if (timer) clearTimeout(timer); resize?.disconnect(); end(); },
  };
}
