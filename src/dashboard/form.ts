/** Options of one module: the form built from its schema, its sizes, and a live preview. Shared by the catalogue and by "Configure". */
import { h, replace } from "../core/dom.ts";
import type { Disposer } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import type { DashboardRuntimeDeps, ModuleConfigField, ModuleDefinition } from "./types.ts";
import { errorBlock } from "./kit.ts";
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
  const draw = () => replace(chips, ...sizesOf(def).map((s) => h("button", { className: `oh-chip${s.size.w === size.w && s.size.h === size.h ? " is-active" : ""}`, type: "button", role: "radio", "aria-checked": String(s.size.w === size.w && s.size.h === size.h), onClick: () => { Object.assign(size, s.size); draw(); changed(); } }, t(`cfg.size.${s.name}`), h("small", {}, `${s.size.w}×${s.size.h}`))));
  draw();
  return h("div", { className: "oh-form" },
    ...own.map((f) => field(f, draft, deps, changed)),
    h("div", { className: "oh-field" }, h("span", {}, t("cfg.size")), chips),
    ...common.map((f) => field(f, draft, deps, changed)));
}

/** The module itself with the draft's options, drawn again shortly after a change. Only one is ever mounted, and it goes away with the dialog. */
export function livePreview(def: ModuleDefinition, draft: Draft, size: Size, deps: DashboardRuntimeDeps): { el: HTMLElement; refresh: () => void; dispose: Disposer } {
  const title = h("h2", { className: "oh-card-title" }), body = h("div", { className: `oh-card-body oh-p-${def.pattern ?? "utility"}` });
  const head = h("header", { className: "oh-card-head" }, title), card = h("article", { className: `oh-card${CHROMELESS.has(def.type) ? " is-chromeless" : ""}`, "data-mod-type": def.type, "data-pattern": def.pattern ?? "utility" }, head, body);
  const el = h("div", { className: "oh-preview" }, h("small", {}, icon("check", { size: 16 }), t("home.library.live")), h("div", { className: "oh-preview-stage" }, card));
  let stop: Disposer | null = null, timer: ReturnType<typeof setTimeout> | null = null;
  const end = () => { const d = stop; stop = null; try { d?.(); } catch { /* a broken module must not block the dialog */ } };
  const draw = () => {
    end();
    title.textContent = instanceName(def, draft);
    head.hidden = !!draft.hideTitle;
    card.classList.toggle("is-plain", draft.surface === "plain");
    card.style.height = `${size.h * 80 + (size.h - 1) * 16}px`;
    card.style.width = `${Math.round(Math.min(1, size.w / 6) * 100)}%`;
    card.classList.toggle("is-short", size.h <= 2);
    replace(body);
    try {
      const d = def.render({ container: body, instance: { id: "preview", type: def.type, x: 0, y: 0, ...size, config: { ...draft } }, deps, isEditing: false, onConfigChange: () => undefined });
      stop = typeof d === "function" ? d : null;
    } catch { replace(body, errorBlock(t("home.state.error"))); }
  };
  draw();
  return {
    el,
    refresh: () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; draw(); }, 250); },
    dispose: () => { if (timer) clearTimeout(timer); end(); },
  };
}
