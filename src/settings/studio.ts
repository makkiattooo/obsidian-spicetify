/** Editors of the parts the user can arrange: top bar and player modules, islands, home header, library sections and interface profiles. Every change shows at once in the real interface. */
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import type { ActionRegistry } from "../core/actions.ts";
import { MODULE_ACTION, TOPBAR_ACTION } from "../core/catalog.ts";
import { Button, ColorControl, IconButton, Segmented, Select, Slider, Switch, TextField, confirmDialog, menuLine, openMenu, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { applyProfile, captureProfile, sanitizePresetName, validateConfig, type Config } from "../state/config.ts";
import { DEFAULT_TOPBAR, DOCK_GESTURES, DOCK_MODULES, ISLAND_MODES, LIB_VARIANTS, PROFILE_PARTS, TOP_FIXED, TOP_ITEMS, TOP_PRIORITIES, islandMode, topPriority, type DockSlots, type LibCfg, type ProfilePart, type TopPriority } from "../state/studio.ts";
import { downloadText } from "../history/utils.ts";
import { fitBar } from "../navigation/topbar.ts";
import { field, live, sectionsEditor, type EditorDeps } from "./editors.ts";
import { pickAction } from "./shortcuts.ts";

export interface StudioDeps extends EditorDeps { registry: ActionRegistry; notify: (m: string, bad?: boolean) => void }
type Zone = "left" | "center" | "right";
const ZONES: Zone[] = ["left", "center", "right"];

/** Three zones of small tiles: drag them, or move the focused one with the arrow keys. */
export interface TileAt { zone: Zone; zones: Zone[]; moveTo: (z: Zone) => void; remove: () => void; redraw: () => void }
export function slotsEditor(o: { registry: ActionRegistry; all: readonly string[]; label: (id: string) => string; icon: (id: string) => IconName; get: () => DockSlots; save: (s: DockSlots) => void; fixed?: Partial<Record<string, Zone>>; keep?: string;
  /** A tile of the caller's own design: its controls replace the remove button, and it gets a drag handle. */
  tile?: (id: string, at: TileAt) => { controls: (HTMLElement | null)[]; className?: string } }): HTMLElement {
  let from: { z: Zone; i: number } | null = null, focus: { z: Zone; i: number } | null = null;
  const name = (id: string) => (id.startsWith("do:") ? o.registry.label(id.slice(3)) : o.label(id));
  const glyph = (id: string): IconName => (id.startsWith("do:") ? o.registry.get(id.slice(3))?.icon ?? "more" : id === "sep" ? "drag" : id === "space" ? "swap" : o.icon(id));
  const copy = (): DockSlots => { const s = o.get(); return { left: [...s.left], center: [...s.center], right: [...s.right] }; };
  const allowed = (id: string, z: Zone) => !o.fixed?.[id] || o.fixed[id] === z;
  const move = (a: { z: Zone; i: number }, b: { z: Zone; i: number }) => {
    const s = copy(), id = s[a.z][a.i];
    if (!id || !allowed(id, b.z)) return;
    s[a.z].splice(a.i, 1);
    const i = Math.max(0, Math.min(s[b.z].length, a.z === b.z && b.i > a.i ? b.i - 1 : b.i));
    s[b.z].splice(i, 0, id);
    focus = { z: b.z, i };
    o.save(s); draw();
  };
  const add = (z: Zone, id: string) => { const s = copy(); s[z].push(id); focus = { z, i: s[z].length - 1 }; o.save(s); draw(); };
  const { el, draw } = live(() => {
    const s = o.get(), used = new Set([...s.left, ...s.center, ...s.right]);
    return ZONES.map((z) => {
      const tiles = s[z].map((id, i) => {
        const remove = () => { const n = copy(); n[z].splice(i, 1); o.save(n); draw(); };
        const own = o.tile?.(id, { zone: z, zones: ZONES.filter((x) => x !== z && allowed(id, x)), moveTo: (x) => move({ z, i }, { z: x, i: copy()[x].length }), remove, redraw: () => { focus = { z, i }; draw(); } });
        const b = h("div", { class: `ob-slot${id === "sep" || id === "space" ? " is-gap" : ""}${own?.className ? ` ${own.className}` : ""}`, draggable: "true", tabindex: "0", role: "listitem", "data-at": `${z}:${i}`, "data-slot": id, "aria-label": `${name(id)}. ${t("slots.move")}`, title: name(id) },
          own ? icon("drag", { size: 16 }) : null, icon(glyph(id), { size: own ? 20 : 16 }), h("span", null, name(id)),
          ...(own ? own.controls : [id === o.keep ? null : h("button", { type: "button", tabindex: "-1", class: "ob-slot-x", "aria-label": `${t("slots.hide")}: ${name(id)}`, onClick: remove }, icon("close", { size: 16 }))]));
        b.addEventListener("dragstart", (e) => { from = { z, i }; e.dataTransfer?.setData("text/plain", id); b.classList.add("is-drag"); });
        b.addEventListener("dragend", () => { from = null; b.classList.remove("is-drag"); });
        b.addEventListener("keydown", (e) => {
          if (e.target !== b) return;
          const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
          if (d) {
            e.preventDefault(); e.stopPropagation();
            const zi = ZONES.indexOf(z), to = i + d;
            if (to >= 0 && to < s[z].length) move({ z, i }, { z, i: d > 0 ? to + 1 : to });
            else { const nz = ZONES[zi + d]; if (nz) move({ z, i }, { z: nz, i: d > 0 ? 0 : s[nz].length }); }
          } else if ((e.key === "Delete" || e.key === "Backspace") && id !== o.keep) { e.preventDefault(); const n = copy(); n[z].splice(i, 1); focus = { z, i: Math.max(0, i - 1) }; o.save(n); draw(); }
        });
        return b;
      });
      const plus = IconButton("add", `${t("slots.add")}: ${t(`slots.${z}`)}`, () => openMenu([
        ...o.all.filter((id) => !used.has(id) && allowed(id, z)).map((id): MenuItem => ({ label: name(id), iconName: glyph(id), onSelect: () => add(z, id) })), menuLine,
        { label: t("top.item.sep"), iconName: "drag", onSelect: () => add(z, "sep") }, { label: t("top.item.space"), iconName: "swap", onSelect: () => add(z, "space") },
        { label: t("slots.own"), iconName: "bolt" as IconName, onSelect: () => setTimeout(() => pickAction(plus, o.registry, (ref) => { if (ref && !used.has(`do:${ref}`)) add(z, `do:${ref}`); }), 0) },
      ], { anchor: plus }), { size: 20 });
      const box = h("div", { class: "ob-slots-zone" }, h("header", null, h("strong", null, t(`slots.${z}`)), o.tile ? h("small", null, String(s[z].length)) : null, plus), h("div", { class: "ob-slots-list", role: "list" }, ...tiles, tiles.length ? null : h("p", { class: "ob-muted" }, t("slots.empty"))));
      const index = (e: DragEvent) => { const list = [...box.querySelectorAll<HTMLElement>(".ob-slot")]; const at = list.findIndex((n) => { const r = n.getBoundingClientRect(); return e.clientY < r.top || (e.clientY < r.bottom && e.clientX < r.left + r.width / 2); }); return at < 0 ? list.length : at; };
      box.addEventListener("dragover", (e) => { if (from) { e.preventDefault(); box.classList.add("is-over"); } });
      box.addEventListener("dragleave", (e) => { if (!box.contains(e.relatedTarget as Node)) box.classList.remove("is-over"); });
      box.addEventListener("drop", (e) => { e.preventDefault(); if (from) move(from, { z, i: index(e) }); from = null; });
      return box;
    });
  }, "is-slots");
  const redraw = draw;
  // after a move the same tile keeps the focus
  new MutationObserver(() => { if (focus) { const f = focus; focus = null; el.querySelector<HTMLElement>(`[data-at="${f.z}:${f.i}"]`)?.focus(); } }).observe(el, { childList: true });
  void redraw;
  return el;
}

const TOP_ICON: Record<string, IconName> = { library: "leftClose", panel: "rightClose", palette: "palette", account: "account", theme: "colors", home: "home", browse: "grid", marketplace: "store", search: "search" };
const PREVIEW_WIDTHS = [0, 1920, 1280, 960, 720, 560] as const;
/** The bar as it would be at a chosen window width: the same structure, styles and fitting as the real one. */
function barPreview(d: StudioDeps, glyph: (id: string) => IconName, label: (id: string) => string): { el: HTMLElement; draw: () => void } {
  let width = 0;
  const stage = h("div", { class: "ob-tbp-stage" }), note = h("p", { class: "ob-tbp-note ob-muted", "aria-live": "polite" });
  const pick = h("div", { class: "ob-segmented ob-tbp-widths", role: "radiogroup", "aria-label": t("top.preview") });
  const draw = () => {
    const c = d.get().topbar, at = c.center.indexOf("search");
    const item = (id: string) => (id === "sep" ? h("i", { class: "ob-top-sep" }) : id === "space" ? h("i", { class: "ob-top-space" }) : topPriority(c, id) === "menu" ? null : h("span", { class: "ob-chrome-btn", "data-item": id, title: label(id) }, icon(glyph(id), { size: 20 })));
    const zone = (cls: string, ids: string[]) => h("div", { class: cls }, ...ids.map(item));
    const left = zone("ob-top is-left", c.left), before = zone("ob-top-side is-before", at < 0 ? c.center : c.center.slice(0, at)), after = zone("ob-top-side is-after", at < 0 ? [] : c.center.slice(at + 1));
    const field = at < 0 ? null : h("div", { class: "ob-tbp-search" }, icon("search", { size: 16 }));
    const center = h("div", { class: "ob-tbp-center" }, before, field, after);
    const right = zone("ob-top is-right", c.right);
    right.append(h("span", { class: "ob-chrome-btn", "data-item": "more", title: t("top.more") }, icon("more", { size: 20 })));
    const nav = h("div", { class: `ob-tbp-bar${c.compact ? " is-compact" : ""}${at < 0 ? " no-search" : ""}` }, left, h("div", { class: "ob-tbp-section" }, center), right, h("i", { class: "ob-tbp-window", "aria-hidden": "true" }, "—  ▢  ✕"));
    nav.style.setProperty("--ob-top-icon", `${c.icon}px`);
    nav.style.setProperty("--ob-top-gap", `${c.gap}px`);
    replace(stage, nav);
    replace(pick, ...PREVIEW_WIDTHS.map((w) => h("button", { type: "button", role: "radio", class: w === width ? "is-active" : "", "aria-checked": String(w === width), "data-width": String(w), onClick: () => { width = w; draw(); } }, w ? String(w) : t("top.width.window"))));
    if (!stage.clientWidth) return;
    const real = width || window.innerWidth;
    nav.style.width = `${real}px`;
    const hidden = fitBar(nav, { left, center, right, before, after }, c);
    // what hides is decided at the simulated width; then empty stretches are dropped, and only real content that still does not fit is scaled
    nav.style.width = `${Math.min(real, stage.clientWidth)}px`;
    const need = nav.scrollWidth;
    if (need > nav.clientWidth) { nav.style.width = `${need}px`; nav.style.setProperty("zoom", String(Math.max(0.7, stage.clientWidth / need))); } // below 0.7 it is unreadable: the frame scrolls
    note.textContent = `${real} px · ${hidden.length ? `${t("top.hiddenNow")}: ${hidden.map(label).join(", ")}` : t("top.allShown")}`;
    note.classList.toggle("is-hiding", hidden.length > 0);
  };
  if (typeof ResizeObserver !== "undefined") { let last = 0; new ResizeObserver(() => { if (stage.clientWidth !== last) { last = stage.clientWidth; draw(); } }).observe(stage); }
  return { el: h("section", { class: "ob-tb-card ob-tbp" }, h("header", null, h("h3", null, t("top.preview")), pick), stage, note), draw };
}
/** Lit bars for how long a button stays in a narrowing window: four is critical, one is low. */
const bars = (p: TopPriority) => h("i", { class: "ob-prio-bars", "data-prio": p, "aria-hidden": "true" }, h("i", null), h("i", null), h("i", null), h("i", null));
const LEVELS = TOP_PRIORITIES.filter((v) => v !== "menu");
export function topbarEditor(d: StudioDeps): HTMLElement {
  const label = (id: string) => (id.startsWith("do:") ? d.registry.label(id.slice(3)) : t(`top.item.${id}`));
  const glyph = (id: string): IconName => TOP_ICON[id] ?? d.registry.get(id.startsWith("do:") ? id.slice(3) : TOPBAR_ACTION[id] ?? "")?.icon ?? "more";
  const preview = barPreview(d, glyph, label);
  const set = (p: Partial<Config["topbar"]>) => { d.save({ topbar: { ...d.get().topbar, ...p } }); preview.draw(); };
  const priority = (id: string, v: TopPriority | null) => { const p = { ...d.get().topbar.priority }; if (v) p[id] = v; else delete p[id]; set({ priority: p }); };
  const tile = (id: string, at: TileAt) => {
    const gap = id === "sep" || id === "space", fixed = id === "search" || TOP_FIXED.includes(id);
    if (fixed) return { controls: [h("em", { class: "ob-slot-fixed", title: t("top.fixed") }, icon("lock", { size: 16 }))], className: "is-fixed" };
    const c = d.get().topbar, value = gap ? null : topPriority(c, id), inMenu = value === "menu", name = gap ? t(`top.item.${id}`) : label(id);
    const change = (v: TopPriority | null) => { priority(id, v); at.redraw(); };
    const levels = (): MenuItem[] => LEVELS.map((v): MenuItem => ({ label: t(`top.prio.${v}`), active: v === value, onSelect: () => change(v) }));
    const place = (): MenuItem[] => [...at.zones.map((z): MenuItem => ({ label: `${t("top.moveTo")}: ${t(`slots.${z}`)}`, iconName: "swap", onSelect: () => at.moveTo(z) })), { label: t("slots.hide"), iconName: "close", onSelect: at.remove }];
    const badge: HTMLButtonElement | null = gap ? null : h("button", { type: "button", class: `ob-slot-prio${inMenu ? " is-menu" : ""}`, "data-prio": value!, "aria-haspopup": "menu", "aria-expanded": "false", title: `${t("top.prio")}: ${t(`top.prio.${value}`)}`, "aria-label": `${name} · ${t("top.prio")}: ${t(`top.prio.${value}`)}`,
      onClick: () => openPopoverMenu(badge!, levels()) }, inMenu ? icon("list", { size: 16 }) : bars(value!));
    const more: HTMLButtonElement = h("button", { type: "button", class: "ob-slot-more", "aria-haspopup": "menu", "aria-expanded": "false", title: t("top.options"), "aria-label": `${t("top.options")}: ${name}`,
      onClick: () => openPopoverMenu(more, gap ? place() : [{ label: t("top.prio"), header: true }, ...levels(), menuLine,
        { label: t("top.prio.menu"), iconName: "more", active: inMenu, onSelect: () => change(inMenu ? null : "menu") },
        ...(d.get().topbar.priority[id] ? [{ label: t("top.prioReset"), iconName: "reset" as IconName, onSelect: () => change(null) }] : []), menuLine, ...place()], "right") }, icon("more", { size: 16 }));
    return { controls: [badge, more], className: inMenu ? "is-in-menu" : "" };
  };
  const card = (title: string, ...rows: (HTMLElement | null)[]) => h("section", { class: "ob-tb-card" }, h("header", null, h("h3", null, title)), ...rows);
  const row = (name: string, control: HTMLElement, stacked = false) => h("div", { class: `ob-tb-row${stacked ? " is-stacked" : ""}` }, h("span", null, name), control);
  const rebuild = () => { const next = topbarEditor(d); el.replaceWith(next); };
  const restore = (id: string) => {
    const x = d.get().topbar, home = (["left", "center", "right"] as const).find((z) => DEFAULT_TOPBAR[z].includes(id)) ?? "right";
    set({ [home]: [...x[home], id] }); rebuild();
  };
  /** Everything that is not on the bar, one click from coming back. */
  const tray = (box: HTMLElement) => {
    const x = d.get().topbar, used = new Set([...x.left, ...x.center, ...x.right]), off = TOP_ITEMS.filter((i) => !used.has(i) && (i !== "browse" || !x.center.includes("search")));
    replace(box, h("strong", null, t("top.available")), ...(off.length ? off.map((id) => h("button", { type: "button", class: "ob-tb-add", "data-add": id, onClick: () => restore(id) }, icon(glyph(id), { size: 16 }), label(id), icon("add", { size: 16 }))) : [h("small", { class: "ob-muted" }, t("top.noneAvailable"))]));
    return box;
  };
  const { el } = live(() => {
    const c = d.get().topbar, all = TOP_ITEMS.filter((i) => i !== "browse" || !c.center.includes("search"));
    const box = h("div", { class: "ob-tb-tray" });
    return [
      preview.el,
      h("section", { class: "ob-tb-card ob-tb-zones" },
        h("header", null, h("h3", null, t("top.buttons")),
          h("ul", { class: "ob-tb-legend" }, ...LEVELS.map((v) => h("li", null, bars(v), t(`top.prio.${v}`))), h("li", null, icon("list", { size: 16 }), t("top.prio.menu")), h("li", null, icon("lock", { size: 16 }), t("top.fixed")))),
        slotsEditor({ registry: d.registry, all, label: (id) => t(`top.item.${id}`), icon: glyph, get: () => { const x = d.get().topbar; return { left: x.left, center: x.center, right: x.right }; }, save: (s) => { set(s); tray(box); }, fixed: { search: "center" }, tile }),
        tray(box)),
      h("div", { class: "ob-tb-options" },
        card(t("top.look"),
          row(t("top.icon"), Slider(c.icon, 16, 24, 1, "px", t("top.icon"), (v) => set({ icon: v })), true),
          row(t("top.gap"), Slider(c.gap, 0, 12, 1, "px", t("top.gap"), (v) => set({ gap: v })), true),
          row(t("top.compact"), Switch(c.compact, t("top.compact"), (v) => set({ compact: v })))),
        card(t("top.behaviour"),
          row(t("top.own"), Switch(c.own, t("top.own"), (v) => set({ own: v }))),
          row(t("win.controls"), Segmented(c.controls, [["auto", t("win.auto")], ["native", "Spotify"], ["own", "Obsidian"]], (v) => set({ controls: v as Config["topbar"]["controls"] })), true),
          h("div", { class: "ob-tb-row" }, h("span", null), Button(t("top.reset"), () => { d.save({ topbar: validateConfig({ topbar: DEFAULT_TOPBAR }).topbar }); rebuild(); }, { iconName: "reset" })))),
    ];
  }, "is-topbar");
  return el;
}

const DOCK_ICON: Record<string, IconName> = { cover: "image", info: "text" as IconName, prev: "prev", play: "play", next: "next", volume: "volume", like: "favorite", shuffle: "shuffle", repeat: "repeat", connect: "connect", more: "more", sleep: "timer", back15: "rewind", fwd15: "ahead", video: "video", details: "info" };
/** Modules, look details and gestures of the player bar. */
export function dockModules(d: StudioDeps): HTMLElement {
  const set = (p: Partial<Config["dockExtra"]>) => d.save({ dockExtra: { ...d.get().dockExtra, ...p } });
  const { el, draw } = live(() => {
    const x = d.get().dockExtra;
    const num = (k: "width" | "margin" | "border" | "blur" | "buttons" | "gap" | "thickness", min: number, max: number, unit = "px") => field(t(`dock.x.${k}`), Slider(x[k], min, max, 1, unit, t(`dock.x.${k}`), (v) => set({ [k]: v })));
    const sw = (k: "accent" | "time" | "labels") => field(t(`dock.x.${k}`), Switch(x[k], t(`dock.x.${k}`), (v) => set({ [k]: v })));
    const pick = <K extends "position" | "thumb" | "art" | "wheel">(k: K, all: readonly string[]) => field(t(`dock.x.${k}`), Segmented(x[k] as string, all.map((v) => [v, t(`dock.x.${k}.${v}`)]), (v) => { set({ [k]: v } as Partial<Config["dockExtra"]>); }));
    return [
      slotsEditor({ registry: d.registry, all: DOCK_MODULES, label: (id) => t(`dock.item.${id}`), icon: (id) => DOCK_ICON[id] ?? d.registry.get(MODULE_ACTION[id] ?? "")?.icon ?? "more", get: () => d.get().dockSlots, save: (s) => d.save({ dockSlots: s }), keep: "play" }),
      h("h4", { class: "ob-editor-head" }, t("dock.x.look")), pick("position", ["bottom", "top"]), num("width", 40, 100, "%"), num("margin", 0, 24), num("buttons", 28, 48), num("gap", 0, 16), num("border", 0, 3), num("blur", 0, 60), num("thickness", 2, 12), pick("thumb", ["hover", "always", "none"]), pick("art", ["square", "round", "vinyl"]), sw("time"), sw("labels"), sw("accent"),
      h("h4", { class: "ob-editor-head" }, t("dock.x.gestures")), pick("wheel", ["none", "volume", "seek", "track"]),
      ...DOCK_GESTURES.map((g) => { const ref = x.gestures[g]; const b = Button(ref ? d.registry.label(ref) : t("dock.x.nothing"), () => pickAction(b, d.registry, (r) => { const n = { ...d.get().dockExtra.gestures }; if (r) n[g] = r; else delete n[g]; set({ gestures: n }); draw(); }, t("dock.x.nothing"))); return field(t(`dock.g.${g}`), b); }),
    ];
  }, "is-dock-modules");
  return el;
}

export function islandsEditor(d: EditorDeps): HTMLElement {
  const { el, draw } = live(() => {
    const c = d.get(), i = c.islands, mode = islandMode(i), set = (p: Partial<Config["islands"]>, again = false) => { d.save({ islands: { ...d.get().islands, ...p } }); if (again) draw(); };
    const thumb = (m: { left: boolean; right: boolean; dock: boolean; top: boolean }) => h("span", { class: `ob-isl-thumb${m.left ? " jl" : ""}${m.right ? " jr" : ""}${m.dock ? " jd" : ""}${m.top ? " jt" : ""}`, "aria-hidden": "true" }, h("i", { class: "t" }), h("i", { class: "a" }), h("i", { class: "m" }), h("i", { class: "z" }), h("i", { class: "d" }));
    return [
      h("div", { class: "ob-dock-presets" }, ...Object.entries(ISLAND_MODES).map(([n, m]) => h("div", { class: `ob-dock-preset${mode === n ? " is-active" : ""}` }, h("button", { type: "button", "aria-pressed": String(mode === n), onClick: () => set(m, true) }, thumb(m), h("span", null, t(`isl.mode.${n}`)))))),
      field(t("isl.custom"), h("div", { class: "ob-checks" }, ...(["left", "right", "dock", "top"] as const).map((k) => h("button", { type: "button", class: `ob-check${i[k] ? " is-on" : ""}`, "aria-pressed": String(i[k]), onClick: () => set({ [k]: !d.get().islands[k] }, true) }, i[k] ? icon("check", { size: 16 }) : null, t(`isl.join.${k}`))))),
      field(t("s_panelGap"), Slider(c.panelGap, 0, 24, 1, "px", t("s_panelGap"), (v) => d.save({ panelGap: v }))),
      field(t("isl.outer"), h("div", { class: "ob-inline" }, Switch(i.outer < 0, t("isl.outer.auto"), (v) => set({ outer: v ? -1 : d.get().panelGap }, true)), h("span", { class: "ob-muted" }, t("isl.outer.auto")), i.outer >= 0 ? Slider(i.outer, 0, 32, 1, "px", t("isl.outer"), (v) => set({ outer: v })) : null)),
      field(t("s_borders"), Switch(c.borders, t("s_borders"), (v) => d.save({ borders: v }))),
      field(t("isl.border"), Slider(i.border, 0, 3, 1, "px", t("isl.border"), (v) => set({ border: v }))),
      field(t("isl.seam"), Switch(i.seam, t("isl.seam"), (v) => set({ seam: v })), t("isl.seam_desc")),
      field(t("isl.shadow"), Slider(i.shadow, 0, 3, 1, "", t("isl.shadow"), (v) => set({ shadow: v }))),
      field(t("isl.back"), ColorControl(i.back, "", (v) => set({ back: v }))),
    ];
  }, "is-islands");
  return el;
}

export function headerEditor(d: EditorDeps): HTMLElement {
  const { el, draw } = live(() => {
    const c = d.get(), x = c.dashboardHeader, set = (p: Partial<Config["dashboardHeader"]>) => { d.save({ dashboardHeader: { ...d.get().dashboardHeader, ...p } }); draw(); };
    const sw = (k: "showGreeting" | "showName" | "showMessage" | "showStreak" | "compact") => field(t(`hdr.${k}`), Switch(x[k], t(`hdr.${k}`), (v) => set({ [k]: v })));
    return [
      field(t("hdr.show"), Switch(!x.hidden, t("hdr.show"), (v) => set({ hidden: !v })), t("hdr.show_desc")),
      ...(x.hidden ? [] : [sw("showGreeting"),
        ...(x.showGreeting ? [
          field(t("home.pers.customGreeting"), TextField(c.homePersonalization.customGreeting, "{greeting}, {name}", (v) => d.save({ homePersonalization: { ...d.get().homePersonalization, customGreeting: v } })), t("home.pers.customGreeting_desc")),
          field(t("home.pers.dynamicGreetings"), Switch(c.homePersonalization.dynamicGreetings, t("home.pers.dynamicGreetings"), (v) => d.save({ homePersonalization: { ...d.get().homePersonalization, dynamicGreetings: v } }))), sw("showName")] : []),
        sw("showMessage"), ...(x.showMessage ? [sw("showStreak")] : []),
        field(t("hdr.size"), Segmented(x.size, (["s", "m", "l"] as const).map((v) => [v, t(`hdr.size.${v}`)]), (v) => set({ size: v }))),
        field(t("hdr.align"), Segmented(x.align, (["left", "center", "right"] as const).map((v) => [v, t(`slots.${v}`)]), (v) => set({ align: v }))),
        sw("compact")]),
    ];
  }, "is-header");
  return el;
}

const LIB_LOOK: Record<string, Partial<LibCfg> & { mode?: Config["libraryMode"]; rail?: boolean; art?: number }> = {
  icons: { rail: true }, compact: { mode: "compact", row: 34, rail: false }, standard: { mode: "expanded", row: 0, art: 48, rail: false, owner: true, type: true }, extended: { mode: "expanded", row: 76, art: 60, rail: false, owner: true, type: true, header: true, search: true, filters: true },
  covers: { mode: "artwork", cover: 104, rail: false }, big: { mode: "artwork", cover: 210, rail: false }, tree: { mode: "expanded", row: 0, art: 40, rail: false, grouped: true },
};
export function libraryEditor(d: EditorDeps): HTMLElement {
  const { el, draw } = live(() => {
    const c = d.get(), l = c.lib, set = (p: Partial<LibCfg>, again = false) => { d.save({ lib: { ...d.get().lib, ...p, ...(again ? {} : { variant: "custom" }) } }); if (again) draw(); };
    const variant = (v: (typeof LIB_VARIANTS)[number]) => { const { mode, rail, art, ...lib } = LIB_LOOK[v] ?? {}; d.save({ lib: { ...d.get().lib, ...(v === "custom" ? {} : { grouped: false }), ...lib, variant: v }, ...(mode ? { libraryMode: mode } : {}), ...(rail === undefined ? {} : { libraryRail: rail }), ...(art ? { libraryArtwork: art } : {}) }); draw(); };
    const num = (k: "row" | "font" | "cover" | "min" | "max" | "autoRail", min: number, max: number, step: number, unit = "px") => field(t(`libc.${k}`), Slider(l[k], min, max, step, unit, t(`libc.${k}`), (v) => set({ [k]: v })), k === "row" || k === "autoRail" ? t(`libc.${k}_desc`) : "");
    const check = (keys: ("owner" | "type" | "downloaded" | "pins" | "header" | "search" | "filters" | "play" | "foot" | "hover" | "overlay" | "remember" | "grouped")[]) => h("div", { class: "ob-checks" }, ...keys.map((k) => h("button", { type: "button", class: `ob-check${l[k] ? " is-on" : ""}`, "aria-pressed": String(l[k]), onClick: () => { set({ [k]: !d.get().lib[k] }); draw(); } }, l[k] ? icon("check", { size: 16 }) : null, t(`libc.${k}`))));
    return [
      field(t("libc.variant"), Select(l.variant, LIB_VARIANTS.map((v) => [v, t(`libc.v.${v}`)]), t("libc.variant"), (v) => variant(v))),
      num("row", 0, 120, 2), num("font", 80, 140, 5, "%"), c.libraryMode === "artwork" ? num("cover", 72, 260, 4) : field(t("s_libraryArtwork"), Slider(c.libraryArtwork, 28, 96, 2, "px", t("s_libraryArtwork"), (v) => d.save({ libraryArtwork: v }))),
      field(t("libc.show"), check(["header", "search", "filters", "owner", "type", "pins", "downloaded", "play", "foot"])),
      field(t("libc.behaviour"), check(["hover", "overlay", "remember"]), t("libc.behaviour_desc")),
      num("min", 160, 400, 10), num("max", 260, 900, 10), num("autoRail", 0, 2400, 50),
      h("h4", { class: "ob-editor-head" }, t("libc.sections")), field(t("libc.grouped"), Switch(l.grouped, t("libc.grouped"), (v) => set({ grouped: v }))), h("p", { class: "ob-muted" }, t("libc.sections_desc")),
      sectionsEditor(() => d.get().lib.sections, (v) => set({ sections: v }), (id) => t(`lib.sec.${id}`)),
    ];
  }, "is-library");
  return el;
}

/** Named snapshots of whole parts of the interface. */
export function profilesEditor(d: StudioDeps): HTMLElement {
  const parts = Object.keys(PROFILE_PARTS) as ProfilePart[];
  let chosen = new Set<ProfilePart>(parts);
  const { el, draw } = live(() => {
    const all = d.get().uiProfiles, name = h("input", { type: "text", class: "ob-input", maxlength: "32", placeholder: t("prof.name"), "aria-label": t("prof.name") });
    const save = () => { const n = sanitizePresetName(name.value); if (!n || !chosen.size) { name.focus(); return; } d.save({ uiProfiles: { ...d.get().uiProfiles, [n]: captureProfile(d.get(), [...chosen]) } }); d.notify(t("prof.saved", { name: n })); draw(); };
    return [
      h("p", { class: "ob-muted" }, t("prof.desc")),
      ...Object.entries(all).map(([n, p]) => h("div", { class: "ob-key-row" }, icon("profiles" as IconName, { size: 20 }), h("span", { class: "ob-key-name" }, n, h("small", null, p.parts.map((x) => t(`prof.p.${x}`)).join(" · "))),
        Button(t("prof.apply"), () => { d.save(applyProfile(d.get(), p)); d.notify(t("prof.applied", { name: n })); draw(); }, { variant: "primary" }),
        IconButton("reset", `${t("prof.update")}: ${n}`, () => { d.save({ uiProfiles: { ...d.get().uiProfiles, [n]: captureProfile(d.get(), p.parts) } }); d.notify(t("prof.saved", { name: n })); }, { size: 20 }),
        IconButton("export", `${t("export")}: ${n}`, () => downloadText(`obsidian-profile-${n}.json`, JSON.stringify({ type: "obsidian-profile", version: 1, name: n, profile: p }, null, 2), "application/json"), { size: 20 }),
        IconButton("delete", `${t("delete")}: ${n}`, () => void confirmDialog(t("delete"), n, true).then((ok) => { if (!ok) return; const x = { ...d.get().uiProfiles }; delete x[n]; d.save({ uiProfiles: x }); draw(); }), { size: 20 }))),
      h("h4", { class: "ob-editor-head" }, t("prof.new")),
      h("div", { class: "ob-checks" }, ...parts.map((p) => h("button", { type: "button", class: `ob-check${chosen.has(p) ? " is-on" : ""}`, "aria-pressed": String(chosen.has(p)), onClick: () => { const v = name.value; chosen = new Set(chosen); if (!chosen.delete(p)) chosen.add(p); draw(); el.querySelector<HTMLInputElement>("input")!.value = v; } }, chosen.has(p) ? icon("check", { size: 16 }) : null, t(`prof.p.${p}`)))),
      h("div", { class: "ob-dock-save" }, name, Button(t("prof.save"), save, { variant: "primary" }), Button(t("import"), () => {
        const f = h("input", { type: "file", accept: ".json" });
        f.onchange = async () => {
          try {
            const j = JSON.parse(await (f.files?.[0]?.text() ?? "")), n = sanitizePresetName(j?.name);
            const ok = j?.type === "obsidian-profile" && n ? validateConfig({ uiProfiles: { [n]: j.profile } }).uiProfiles[n] : null;
            if (!ok) throw new Error("profile");
            d.save({ uiProfiles: { ...d.get().uiProfiles, [n]: ok } }); draw();
          } catch { d.notify(t("prof.bad"), true); }
        };
        f.click();
      }, { iconName: "import" })),
    ];
  }, "is-profiles");
  return el;
}

export function openProfiles(anchor: HTMLElement, d: StudioDeps, manage: () => void): void {
  const all = Object.entries(d.get().uiProfiles);
  openPopoverMenu(anchor, [...(all.length ? all.map(([n, p]): MenuItem => ({ label: n, iconName: "profiles" as IconName, onSelect: () => { d.save(applyProfile(d.get(), p)); d.notify(t("prof.applied", { name: n })); } })) : [{ label: t("prof.none"), header: true, onSelect: () => undefined }]), menuLine, { label: t("prof.manage"), iconName: "tune", onSelect: manage }], "right");
}
