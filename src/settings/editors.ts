/** Editors that need more than one control: corners, player, order of panel sections. Each writes through `save` and redraws itself. */
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { Button, IconButton, Segmented, Slider, Switch } from "../components/ui.ts";
import { DOCK_LOOK_KEYS, DOCK_PRESETS, ENUMS, RADIUS_KEYS, RADIUS_PRESETS, matchingDockPreset, sanitizePresetName, type Config, type DockLook } from "../state/config.ts";

export interface EditorDeps { get: () => Config; save: (p: Partial<Config>) => void }
const seg = <K extends keyof typeof ENUMS>(k: K, prefix: string) => (ENUMS[k] as readonly string[]).map((v) => [v, t(`${prefix}.${v}`)] as [never, string]);
export const field = (label: string, control: HTMLElement, hint = "") => h("div", { class: "ob-field" }, h("div", { class: "ob-field-label" }, h("span", null, label), hint ? h("small", null, hint) : null), control);

/** Lets an editor redraw without losing the control that has the focus. */
export function live(build: () => (HTMLElement | null)[], cls: string): { el: HTMLElement; draw: () => void } {
  const el = h("div", { class: `ob-editor ${cls}` });
  const draw = () => {
    const all = () => [...el.querySelectorAll<HTMLElement>("button, input")];
    const at = all().indexOf(document.activeElement as HTMLElement);
    replace(el, ...build());
    if (at >= 0) all()[at]?.focus();
  };
  draw();
  return { el, draw };
}

export function cornersEditor({ get, save }: EditorDeps): HTMLElement {
  const sample = h("div", { class: "ob-corner-sample", "aria-hidden": "true" },
    h("div", { class: "ob-cs-panel" }, h("div", { class: "ob-cs-card" }, h("i", { class: "ob-cs-art" }), h("b", null), h("i", { class: "ob-cs-btn" })), h("div", { class: "ob-cs-card" }, h("i", { class: "ob-cs-art" }), h("b", null), h("i", { class: "ob-cs-btn" }))),
    h("div", { class: "ob-cs-float" }));
  const { el, draw } = live(() => {
    const c = get();
    return [sample,
      Segmented(c.radiusPreset, seg("radiusPreset", "radius"), (v: Config["radiusPreset"]) => { save({ radiusPreset: v, radii: v === "custom" ? get().radii : { ...RADIUS_PRESETS[v as "soft"] } }); draw(); }),
      ...RADIUS_KEYS.map((k) => field(t(`radius.${k}`), Slider(c.radii[k], 0, 32, 1, "px", t(`radius.${k}`), (v) => {
        save({ radiusPreset: "custom", radii: { ...get().radii, [k]: v } });
        el.querySelectorAll(".ob-segmented button").forEach((b, i) => { const on = ENUMS.radiusPreset[i] === "custom"; b.classList.toggle("is-active", on); b.setAttribute("aria-checked", String(on)); });
      }))),
    ];
  }, "is-corners");
  return el;
}

/** Schematic of a player arrangement, drawn from the same values the real bar uses. */
function dockThumb(l: DockLook): HTMLElement {
  const art = h("i", { class: "art" }), text = h("i", { class: "text" }), btns = h("span", { class: "btns" }, h("i"), h("i", { class: "play" }), h("i")), line = h("i", { class: "line" }), tools = h("span", { class: "tools" }, h("i"), h("i"), h("i"));
  return h("span", { class: `ob-dock-thumb is-${l.dockLayout} is-${l.dockMode} is-bg-${l.dockBackground} is-p-${l.progressStyle}`, style: `--h:${Math.round(l.dockHeight / 2.6)}px;--a:${Math.round(l.dockArtwork / 2.6)}px` }, h("span", { class: "bar" }, art, text, btns, line, tools));
}

export function dockEditor({ get, save }: EditorDeps): HTMLElement {
  const look = (c = get()): DockLook => Object.fromEntries(DOCK_LOOK_KEYS.map((k) => [k, c[k]])) as unknown as DockLook;
  const { el, draw } = live(() => {
    const c = get(), active = matchingDockPreset(look(c), c.dockCustomPresets);
    const set = (p: Partial<Config>) => { save(p); draw(); };
    const drag = (p: Partial<Config>) => { save(p); el.querySelector(".ob-dock-presets .is-active")?.classList.remove("is-active"); };
    const card = (name: string, l: DockLook, own: boolean) => h("div", { class: `ob-dock-preset${active === name ? " is-active" : ""}` },
      h("button", { type: "button", "aria-pressed": String(active === name), onClick: () => set({ ...l }) }, dockThumb(l), h("span", null, own ? name : t(`dock.preset.${name}`))),
      own ? IconButton("delete", `${t("delete")}: ${name}`, () => { const next = { ...get().dockCustomPresets }; delete next[name]; set({ dockCustomPresets: next }); }, { size: 16 }) : null);
    const name = h("input", { type: "text", class: "ob-input", placeholder: t("dock.preset.name"), "aria-label": t("dock.preset.name"), maxlength: "32" });
    return [
      h("div", { class: "ob-dock-presets" }, ...Object.entries(DOCK_PRESETS).map(([n, l]) => card(n, l, false)), ...Object.entries(c.dockCustomPresets).map(([n, l]) => card(n, l, true))),
      active ? null : h("div", { class: "ob-dock-save" }, name, Button(t("dock.preset.save"), () => {
        const n = sanitizePresetName(name.value);
        if (n && !DOCK_PRESETS[n]) set({ dockCustomPresets: { ...get().dockCustomPresets, [n]: look() } }); else name.focus();
      }, { variant: "primary" })),
      field(t("dock.layout"), Segmented(c.dockLayout, seg("dockLayout", "dock.layout"), (v: Config["dockLayout"]) => set({ dockLayout: v }))),
      field(t("dock.mode"), Segmented(c.dockMode, seg("dockMode", "dock.mode"), (v: Config["dockMode"]) => set({ dockMode: v }))),
      field(t("s_dockHeight"), Slider(c.dockHeight, 52, 128, 2, "px", t("s_dockHeight"), (v) => drag({ dockHeight: v }))),
      field(t("s_dockArtwork"), Slider(c.dockArtwork, 32, 112, 2, "px", t("s_dockArtwork"), (v) => drag({ dockArtwork: v }))),
      field(t("s_progressStyle"), Segmented(c.progressStyle, seg("progressStyle", "dock.progress"), (v: Config["progressStyle"]) => set({ progressStyle: v }))),
      field(t("dock.bg"), Segmented(c.dockBackground, seg("dockBackground", "dock.bg"), (v: Config["dockBackground"]) => set({ dockBackground: v }))),
      c.dockBackground === "glass" || c.dockBackground === "artwork" ? field(t("dock.opacity"), Slider(Math.round(c.dockOpacity * 100), 20, 100, 5, "%", t("dock.opacity"), (v) => drag({ dockOpacity: v / 100 }))) : null,
      c.dockMode === "floating" ? field(t("dock.radius"), h("div", { class: "ob-inline" }, Switch(c.dockRadius < 0, t("dock.radius.auto"), (v) => set({ dockRadius: v ? -1 : get().radii.panel })), h("span", { class: "ob-muted" }, t("dock.radius.auto")), c.dockRadius >= 0 ? Slider(c.dockRadius, 0, 48, 1, "px", t("dock.radius"), (v) => drag({ dockRadius: v })) : null)) : null,
    ];
  }, "is-dock");
  return el;
}

/** Order and visibility of parts, used wherever a surface is made of switchable sections. */
export function sectionsEditor<T extends { id: string; on: boolean }>(get: () => T[], save: (v: T[]) => void, label: (id: string) => string): HTMLElement {
  let from = -1;
  const { el, draw } = live(() => get().map((s, i, all) => {
    const move = (to: number) => { if (to < 0 || to >= all.length || to === i) return; const a = all.map((x) => ({ ...x })); a.splice(to, 0, a.splice(i, 1)[0]); save(a); draw(); };
    const row = h("div", { class: `ob-sec-row${s.on ? "" : " is-off"}`, draggable: "true" },
      icon("drag", { size: 16 }), h("span", null, label(s.id)),
      IconButton("chevronRight", `${t("set.np.moveUp")}: ${label(s.id)}`, () => move(i - 1), { size: 16, disabled: i === 0, className: "is-up" }),
      IconButton("chevronRight", `${t("set.np.moveDown")}: ${label(s.id)}`, () => move(i + 1), { size: 16, disabled: i === all.length - 1, className: "is-down" }),
      Switch(s.on, label(s.id), (v) => { save(get().map((x, k) => (k === i ? { ...x, on: v } : { ...x }))); draw(); }));
    row.addEventListener("dragstart", (e) => { from = i; e.dataTransfer?.setData("text/plain", s.id); });
    row.addEventListener("dragover", (e) => { if (from >= 0) e.preventDefault(); });
    row.addEventListener("drop", (e) => { e.preventDefault(); if (from < 0 || from === i) return; const a = all.map((x) => ({ ...x })); a.splice(i, 0, a.splice(from, 1)[0]); from = -1; save(a); draw(); });
    return row;
  }), "is-sections");
  return el;
}
