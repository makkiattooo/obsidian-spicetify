/** Shortcut editor: every action, its combinations, recording, conflicts, macros. Only what differs from the defaults is stored. */
import { h, replace } from "../core/dom.ts";
import { ACTION_CATEGORIES, bindingsOf, canonical, chordOf, conflictsOf, prettyKeys, reservedBy, type ActionRegistry, type KeyService } from "../core/actions.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { Button, confirmDialog, IconButton, openMenu, openModal, Select, type MenuItem } from "../components/ui.ts";
import { fold } from "../pages/model.ts";
import type { Config } from "../state/config.ts";
import { validateKeys, validateMacros, type Macro } from "../state/studio.ts";
import { downloadText } from "../history/utils.ts";

export interface ShortcutDeps { registry: ActionRegistry; keys: KeyService; get: () => Config; save: (p: Partial<Config>) => void; notify: (m: string, bad?: boolean) => void }

/** Asks for a combination, up to three presses long. Resolves with null when cancelled. */
export function recordKeys(d: ShortcutDeps, ref: string): Promise<string | null> {
  return new Promise((resolve) => {
    let seq: string[] = [], done = false;
    const view = h("div", { class: "ob-keyrec-keys", "aria-live": "assertive" }), note = h("p", { class: "ob-keyrec-note" });
    const ok = Button(t("save"), () => finish(seq.join(" ")), { variant: "primary", disabled: true });
    const paint = () => {
      const s = seq.join(" "), who = reservedBy(s);
      replace(view, ...(seq.length ? seq.map((c) => h("kbd", null, prettyKeys(c))) : [h("span", { class: "ob-muted" }, t("keys.press"))]));
      const clash = s ? bindingsOf(d.registry, d.get().keys).filter((b) => b.ref !== ref && (b.seq === s || b.seq.startsWith(`${s} `) || s.startsWith(`${b.seq} `))) : [];
      note.className = `ob-keyrec-note${who === "system" ? " is-bad" : who || clash.length ? " is-warn" : ""}`;
      note.textContent = who === "system" ? t("keys.system") : clash.length ? t(clash[0].seq === s ? "keys.taken" : "keys.prefix", { name: d.registry.label(clash[0].ref) }) : who === "spotify" ? t("keys.spotify") : t("keys.recordHint");
      ok.disabled = !s || who === "system";
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); finish(null); return; }
      if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.altKey && !e.metaKey) return; // reach and press the buttons
      const c = chordOf(e);
      if (!c) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      seq = seq.length >= 3 ? [c] : [...seq, c];
      paint();
    };
    const finish = (v: string | null) => { if (done) return; done = true; d.keys.recording = false; document.removeEventListener("keydown", key, true); close(); resolve(v); };
    d.keys.recording = true;
    document.addEventListener("keydown", key, true);
    const close = openModal({ title: d.registry.label(ref), body: h("div", { class: "ob-keyrec" }, view, note), actions: [Button(t("keys.again"), () => { seq = []; paint(); }), Button(t("cancel"), () => finish(null)), ok], onClose: () => finish(null) });
    paint();
  });
}

/** Choice of an action (and its value), used by macros, own buttons and gestures. */
export function pickAction(anchor: HTMLElement, reg: ActionRegistry, done: (ref: string) => void, none?: string): void {
  const items: MenuItem[] = none ? [{ label: none, iconName: "close", onSelect: () => done("") }] : [];
  for (const cat of ACTION_CATEGORIES) {
    const list = reg.list().filter((a) => a.category === cat && !a.id.startsWith("macro."));
    if (!list.length) continue;
    items.push({ label: t(`act.cat.${cat}`), iconName: list[0].icon, children: () => list.map((a): MenuItem => ({ label: a.label(), iconName: a.icon, ...(a.values ? { children: () => a.values!().map((v) => ({ label: v.label, onSelect: () => done(`${a.id}:${v.value}`) })) } : a.number ? { children: () => numbers(a.number!).map((n) => ({ label: `${n}${a.number!.unit}`, onSelect: () => done(`${a.id}:${n}`) })) } : { onSelect: () => done(a.id) }) })) });
  }
  openMenu(items, { anchor });
}
const numbers = (n: { min: number; max: number; step: number }): number[] => { const all: number[] = []; const step = Math.max(n.step, Math.round((n.max - n.min) / 20)); for (let v = n.min; v <= n.max; v += step) all.push(v); return all; };

export function shortcutsEditor(d: ShortcutDeps): HTMLElement {
  let q = "", cat = "all", only: "all" | "set" | "changed" | "conflict" = "all";
  const { registry: reg } = d;
  const el = h("div", { class: "ob-editor is-keys" }), body = h("div", { class: "ob-keys-list" });
  const search = h("input", { type: "search", class: "ob-input", placeholder: t("keys.search"), "aria-label": t("keys.search") });
  search.addEventListener("input", () => { q = search.value.trim(); draw(); });

  const defaults = (ref: string) => (reg.get(ref)?.id === ref ? (reg.get(ref)!.keys ?? []).map(canonical) : []);
  const current = (ref: string) => (d.get().keys[ref] ?? defaults(ref)).map(canonical);
  const store = (ref: string, list: string[]) => {
    const next = { ...d.get().keys }, uniq = [...new Set(list.map(canonical).filter(Boolean))];
    if (uniq.join("|") === defaults(ref).join("|")) delete next[ref]; else next[ref] = uniq;
    d.save({ keys: next });
    draw();
  };
  const add = async (ref: string) => {
    const got = await recordKeys(d, ref);
    if (!got) return;
    const other = bindingsOf(reg, d.get().keys).find((b) => b.seq === canonical(got) && b.ref !== ref && b.context === (reg.get(ref)?.context ?? "app"));
    if (other) {
      if (!(await confirmDialog(t("keys.replaceTitle"), t("keys.replaceAsk", { name: reg.label(other.ref) })))) return;
      store(other.ref, current(other.ref).filter((k) => k !== other.seq));
    }
    store(ref, [...current(ref), got]);
  };

  const draw = () => {
    const keys = d.get().keys, clash = conflictsOf(bindingsOf(reg, keys));
    const bad = (ref: string) => current(ref).some((k) => clash.has(`${ref}|${k}`) || reservedBy(k));
    const refs = [...new Set([...reg.list().filter((a) => !a.values && !a.number).map((a) => a.id), ...Object.keys(keys).filter((r) => reg.has(r))])];
    const words = fold(q).split(/\s+/).filter(Boolean);
    const hits = refs.filter((r) => (cat === "all" || reg.get(r)!.category === cat) && (only === "all" || (only === "set" ? current(r).length : only === "changed" ? r in keys : bad(r))) && words.every((w) => fold(`${reg.label(r)} ${current(r).join(" ")} ${t(`act.cat.${reg.get(r)!.category}`)}`).includes(w)));
    const out: HTMLElement[] = [];
    for (const c of ACTION_CATEGORIES) {
      const list = hits.filter((r) => reg.get(r)!.category === c);
      if (!list.length) continue;
      out.push(h("h4", { class: "ob-editor-head" }, t(`act.cat.${c}`)));
      for (const ref of list) {
        const label = reg.label(ref);
        out.push(h("div", { class: `ob-key-row${ref in keys ? " is-changed" : ""}` }, icon(reg.get(ref)!.icon, { size: 20 }), h("span", { class: "ob-key-name" }, label, reg.get(ref)!.context && reg.get(ref)!.context !== "app" ? h("small", null, t(`keys.ctx.${reg.get(ref)!.context}`)) : null),
          h("span", { class: "ob-key-set" }, ...current(ref).map((k) => {
            const c1 = clash.get(`${ref}|${k}`)?.[0], who = reservedBy(k);
            const why = c1 ? t(c1.prefix ? "keys.prefix" : "keys.taken", { name: reg.label(c1.with) }) : who === "spotify" ? t("keys.spotify") : who === "system" ? t("keys.system") : "";
            return h("span", { class: `ob-key${why ? " is-warn" : ""}`, title: why || undefined }, why ? icon("warning", { size: 16 }) : null, h("kbd", null, prettyKeys(k)), h("button", { type: "button", "aria-label": `${t("keys.remove")}: ${prettyKeys(k)}`, onClick: () => store(ref, current(ref).filter((x) => x !== k)) }, icon("close", { size: 16 })));
          })),
          IconButton("add", `${t("keys.add")}: ${label}`, () => void add(ref), { size: 16 }),
          ref in keys ? IconButton("undo", `${t("keys.reset")}: ${label}`, () => { const next = { ...d.get().keys }; delete next[ref]; d.save({ keys: next }); draw(); }, { size: 16 }) : h("i", { class: "ob-key-gap" })));
      }
    }
    replace(body, ...(out.length ? out : [h("p", { class: "ob-muted" }, t("keys.none"))]));
  };

  const file = h("input", { type: "file", accept: ".json", hidden: true });
  file.addEventListener("change", () => { const f = file.files?.[0]; file.value = ""; if (!f || f.size > 200_000) return; void f.text().then((s) => { const o = JSON.parse(s); if (o?.type !== "obsidian-keys") throw new Error("type"); d.save({ keys: validateKeys(o.keys), macros: validateMacros(o.macros) }); drawMacros(); draw(); d.notify(t("keys.imported")); }).catch(() => d.notify(t("keys.importBad"), true)); });
  const withValue: HTMLButtonElement = Button(t("keys.addValue"), () => pickAction(withValue, reg, (ref) => { if (ref) void add(ref); }), { iconName: "add" });
  const tools = h("div", { class: "ob-inline is-wrap" }, search,
    Select(cat, [["all", t("keys.allCats")], ...ACTION_CATEGORIES.map((c) => [c, t(`act.cat.${c}`)] as [string, string])], t("keys.category"), (v) => { cat = v; draw(); }),
    Select(only, (["all", "set", "changed", "conflict"] as const).map((v) => [v, t(`keys.only.${v}`)] as ["all", string]), t("keys.show"), (v) => { only = v; draw(); }));
  const foot = h("div", { class: "ob-inline is-wrap" }, withValue,
    Button(t("keys.resetAll"), () => void confirmDialog(t("keys.resetAll"), t("keys.resetAsk"), true).then((ok) => { if (ok) { d.save({ keys: {} }); draw(); } }), { iconName: "reset" }),
    Button(t("keys.export"), () => downloadText("obsidian-shortcuts.json", JSON.stringify({ type: "obsidian-keys", version: 1, keys: d.get().keys, macros: d.get().macros }, null, 2), "application/json"), { iconName: "export" }),
    Button(t("keys.import"), () => file.click(), { iconName: "import" }), file);

  const macros = h("div", { class: "ob-macros" });
  const saveMacro = (m: Macro) => { d.save({ macros: [...d.get().macros.filter((x) => x.id !== m.id), m] }); drawMacros(); draw(); };
  const editMacro = (from?: Macro) => {
    const m: Macro = from ? { ...from, steps: [...from.steps] } : { id: Math.random().toString(36).slice(2, 10), name: "", steps: [] };
    const name = h("input", { type: "text", class: "ob-input", maxlength: "40", value: m.name, placeholder: t("macro.name"), "aria-label": t("macro.name") }), steps = h("div", { class: "ob-macro-steps" });
    const paint = () => replace(steps, ...m.steps.map((s, i) => h("div", { class: "ob-key-row" }, h("b", null, String(i + 1)), icon(reg.get(s)?.icon ?? "warning", { size: 20 }), h("span", { class: "ob-key-name" }, reg.label(s)),
      IconButton("up", t("set.np.moveUp"), () => { m.steps.splice(i - 1, 0, m.steps.splice(i, 1)[0]); paint(); }, { size: 16, disabled: !i }), IconButton("delete", t("delete"), () => { m.steps.splice(i, 1); paint(); }, { size: 16 }))), addStep);
    const addStep: HTMLButtonElement = Button(t("macro.addStep"), () => pickAction(addStep, reg, (ref) => { if (ref && m.steps.length < 12) { m.steps.push(ref); paint(); } }), { iconName: "add" });
    paint();
    const close = openModal({ title: t(from ? "macro.edit" : "macro.new"), body: h("div", { class: "ob-form" }, name, steps), actions: [Button(t("cancel"), () => close()), Button(t("save"), () => { m.name = name.value.trim(); if (!m.name) { name.focus(); return; } if (!m.steps.length) return; close(); saveMacro(m); }, { variant: "primary" })] });
    name.focus();
  };
  const drawMacros = () => replace(macros, h("h4", { class: "ob-editor-head" }, t("macro.title")), h("p", { class: "ob-muted" }, t("macro.hint")),
    ...d.get().macros.map((m) => h("div", { class: "ob-key-row" }, icon("sparkle", { size: 20 }), h("span", { class: "ob-key-name" }, m.name, h("small", null, m.steps.map((s) => reg.label(s)).join(" → "))), IconButton("play", `${t("macro.run")}: ${m.name}`, () => void reg.run(`macro.${m.id}`), { size: 16 }), IconButton("edit", `${t("macro.edit")}: ${m.name}`, () => editMacro(m), { size: 16 }), IconButton("delete", `${t("delete")}: ${m.name}`, () => { const keys = { ...d.get().keys }; delete keys[`macro.${m.id}`]; d.save({ macros: d.get().macros.filter((x) => x.id !== m.id), keys }); drawMacros(); draw(); }, { size: 16 }))),
    Button(t("macro.new"), () => editMacro(), { iconName: "add" }));
  drawMacros();
  draw();
  el.append(tools, body, foot, macros);
  return el;
}
