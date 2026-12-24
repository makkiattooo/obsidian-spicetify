/** Editors that need more than one control: corners, player, order of panel sections. Each writes through `save` and redraws itself. */
import { h, replace } from "../core/dom.ts";
import { icon, type IconName } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, ColorControl, IconButton, Segmented, Slider, Switch } from "../components/ui.ts";
import { CINE_ENUMS, CINE_PRESETS, matchingCinePreset, type CineLook, DOCK_LOOK_KEYS, DOCK_PRESETS, ENUMS, RADIUS_KEYS, RADIUS_PRESETS, matchingDockPreset, sanitizePresetName, type Config, type DockLook } from "../state/config.ts";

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

/** Schematic of a cinematic composition, laid out by the same attributes as the real one. */
export interface CineDeps extends EditorDeps { /** The track that plays, so the miniatures show it. */ now?: () => { image: string; title: string; artist: string } }
/** The composition itself, small: the same elements, attributes and stylesheet as the real view (07-cinematic.css), scaled as a whole. */
function cineThumb(l: CineLook, now: CineDeps["now"]): HTMLElement {
  const n = now?.(), art = (cls: string) => (n?.image ? h("img", { class: cls, src: n.image, alt: "", decoding: "async" }) : h("i", { class: cls })), ic = (name: IconName, fill = false) => h("span", { class: "ob-icon-btn" }, icon(name, { size: 28, fill }));
  const root = h("div", { class: `ob-cine is-thumb is-paused${l.video !== "off" ? " shows-video" : ""}`, ...cineAttrs(l) },
    h("div", { class: "ob-cine-bg" }, art("ob-cine-bg-img")),
    h("div", { class: "ob-cine-frame" },
      h("div", { class: "ob-cine-clock" }, h("span", { class: "ob-cine-clock-time" }, "12:45"), l.clockDate ? h("span", { class: "ob-cine-clock-date" }, new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })) : null),
      h("div", { class: "ob-cine-stage" },
        h("div", { class: "ob-cine-main" }, h("div", { class: "ob-cine-art" }, art("")), h("div", { class: "ob-cine-meta" }, h("p", { class: "ob-cine-title" }, n?.title || t("ts.demo.title")), l.artist ? h("p", { class: "ob-cine-artist" }, n?.artist || t("ts.demo.artist")) : null)),
        // bars instead of words: the size, weight and place are what counts here
        h("div", { class: "ob-cine-lyrics" }, ...[62, 84, 70, 92, 56, 78, 66].map((w, i) => h("div", { class: `ob-cine-line${i === 3 ? " is-active" : ""}` }, h("i", { style: `width:${w}%` }))))),
      h("div", { class: "ob-cine-foot" }, h("div", { class: "ob-cine-seek" }, h("i")), h("div", { class: "ob-cine-row" }, h("div", { class: "ob-cine-side" }, ic("favorite")), h("div", { class: "ob-cine-controls" }, ic("shuffle"), ic("prev", true), h("span", { class: "ob-cine-play" }, icon("play", { size: 32, fill: true })), ic("next", true), ic("repeat")), h("div", { class: "ob-cine-side is-end" }, ic("volume")))),
      h("i", { class: "ob-cine-edge" })));
  for (const [k, v] of Object.entries(cineVars(l))) root.style.setProperty(k, v);
  return h("span", { class: "ob-cine-thumb", "aria-hidden": "true" }, root);
}
/** Measures of a composition for the stylesheet. */
export const cineVars = (l: CineLook): Record<string, string> => ({ "--font": `${l.font}px`, "--weight": String(l.weight), "--lh": String(l.lineHeight), "--inactive": String(l.inactive), "--art": `${l.artSize}px`, "--alpha": String(l.surfaceOpacity), "--clock": `${l.clockSize}px`, "--color": l.color, "--bright": String(l.brightness), "--blur": `${l.blur}px`, "--scrim": String(l.contrast), "--ratio": l.aspect === "fill" ? "auto" : l.aspect.replace(":", " / ") });
export const cineAttrs = (l: CineLook): Record<string, string> => ({ "data-art": l.art, "data-lyrics": l.lyrics, "data-meta": l.meta, "data-align": l.align, "data-controls": l.controls, "data-surface": l.surface, "data-progress": l.progress, "data-bg": l.bg, "data-motion": l.motion, "data-aspect": l.aspect, "data-clock": String(l.clock), "data-video": l.video });

function cineCards({ get, save, now }: CineDeps, own: boolean, redraw: () => void, picked: (name: string) => void = () => undefined, removable = false): HTMLElement {
  const c = get(), active = matchingCinePreset(c.cine, c.cineCustomPresets);
  return h("div", { class: "ob-dock-presets" }, ...Object.entries(own ? c.cineCustomPresets : CINE_PRESETS).map(([name, look]) => h("div", { class: `ob-dock-preset${active === name ? " is-active" : ""}` },
    h("button", { type: "button", "aria-pressed": String(active === name), onClick: () => { picked(own ? name : ""); save({ cine: { ...look } }); redraw(); } }, cineThumb(look, now), h("span", null, own ? name : t(`cine.preset.${name}`))),
    removable ? IconButton("delete", `${t("delete")}: ${name}`, () => { const next = { ...get().cineCustomPresets }; delete next[name]; save({ cineCustomPresets: next }); redraw(); }, { size: 16 }) : null)));
}

export interface CineQuickDeps extends CineDeps { video: () => { canVideo: boolean; canAudio: boolean; playing: boolean } | null; toVideo: (on: boolean) => void; advanced: () => void }
/** What one changes while listening. Everything else is behind "Advanced". */
export function cineQuick(d: CineQuickDeps): { el: HTMLElement; draw: () => void } {
  // what a part looked like before it was hidden, so showing it again brings back the same arrangement
  const was: Partial<CineLook> = {};
  const self = live(() => {
    const c = d.get(), l = c.cine, v = d.video();
    const set = (p: Partial<CineLook>) => { d.save({ cine: { ...d.get().cine, ...p } }); draw(); };
    const part = (k: "lyrics" | "art" | "controls", label: string) => {
      const on = l[k] !== "hidden";
      if (on) Object.assign(was, { [k]: l[k] });
      return h("div", { class: "ob-cq-row" }, h("span", null, label), Switch(on, label, (x) => set({ [k]: x ? was[k] ?? CINE_PRESETS.stage[k] : "hidden" } as Partial<CineLook>)));
    };
    if (l.idleSec) was.idleSec = l.idleSec;
    return [
      h("h3", null, t("cine.editor")), cineCards(d, false, () => draw()),
      ...(Object.keys(c.cineCustomPresets).length ? [h("h3", null, t("cine.own")), cineCards(d, true, () => draw())] : []),
      h("h3", null, t("cine.head.background")),
      h("div", { class: "ob-cq-bgs", role: "radiogroup", "aria-label": t("cine.head.background") }, ...CINE_ENUMS.bg.map((b) => h("button", { type: "button", role: "radio", "aria-checked": String(l.bg === b), title: t(`cine.bg.${b}`), "aria-label": t(`cine.bg.${b}`), "data-bg": b, style: `--c:${l.color}`, onClick: () => set({ bg: b }) }, (b === "blurred" || b === "cover") && d.now?.().image ? h("img", { src: d.now().image, alt: "" }) : null))),
      h("div", { class: "ob-cq-rows" },
        v && (v.canVideo || v.canAudio || v.playing) ? h("div", { class: "ob-cq-row" }, h("span", null, t("cine.video")), Segmented(v.playing ? "video" : "audio", [["audio", t("set.sec.spAudio")], ["video", t("set.sec.video")]], (x) => d.toVideo(x === "video"))) : null,
        part("lyrics", t("cine.head.lyrics")), part("art", t("cine.art")), part("controls", t("set.sec.player")),
        h("div", { class: "ob-cq-row" }, h("span", null, t("cine.autoHide")), Switch(l.idleSec > 0, t("cine.autoHide"), (x) => set({ idleSec: x ? was.idleSec || 3 : 0 })))),
      Button(t("set.sec.advanced"), d.advanced, { iconName: "tune" }),
    ];
  }, "is-cine-quick");
  function draw(): void { self.draw(); }
  return self;
}

const CINE_TABS = ["presets", "layout", "lyrics", "background", "controls", "clock"] as const;
/** Every detail of a composition, one topic at a time. Used in Settings and, over the running picture, in cinematic itself. */
export function cineEditor(d: CineDeps): HTMLElement {
  const { get, save } = d;
  let tab: (typeof CINE_TABS)[number] = "presets", editing = "";
  const { el, draw } = live(() => {
    const c = get(), l = c.cine, active = matchingCinePreset(l, c.cineCustomPresets);
    const set = (p: Partial<CineLook>) => { save({ cine: { ...get().cine, ...p } }); draw(); };
    const drag = (p: Partial<CineLook>) => save({ cine: { ...get().cine, ...p } });
    const pick = <K extends keyof typeof CINE_ENUMS>(k: K) => field(t(`cine.${k}`), Segmented(l[k] as string, CINE_ENUMS[k].map((v) => [v, k === "aspect" && v !== "fill" ? v : t(`cine.${k}.${v}`)]), (v) => set({ [k]: v } as Partial<CineLook>)));
    const slide = (k: "artSize" | "font" | "weight" | "blur" | "clockSize" | "idleSec", min: number, max: number, step: number, unit: string) => field(t(`cine.${k}`), Slider(l[k], min, max, step, unit, t(`cine.${k}`), (v) => drag({ [k]: v })));
    const part = (k: "brightness" | "contrast" | "inactive" | "surfaceOpacity", min: number, max: number) => field(t(`cine.${k}`), Slider(Math.round(l[k] * 100), min, max, 5, "%", t(`cine.${k}`), (v) => drag({ [k]: v / 100 })));
    const checks = (keys: ("artist" | "album" | "next" | "clock" | "clock12" | "clockSeconds" | "clockDate" | "hideCursor")[]) => h("div", { class: "ob-checks" }, ...keys.map((k) => h("button", { type: "button", class: `ob-check${l[k] ? " is-on" : ""}`, "aria-pressed": String(l[k]), onClick: () => set({ [k]: !get().cine[k] }) }, l[k] ? icon("check", { size: 16 }) : null, t(`cine.${k}`))));
    const lyrics = l.lyrics !== "hidden", picture = l.bg === "blurred" || l.bg === "cover", own = Object.keys(c.cineCustomPresets).length > 0;
    if (c.cineCustomPresets[active]) editing = active;
    const name = h("input", { type: "text", class: "ob-input", value: editing, placeholder: t("dock.preset.name"), "aria-label": t("dock.preset.name"), maxlength: "32" });
    const pages: Record<(typeof CINE_TABS)[number], () => (HTMLElement | null)[]> = {
      presets: () => [cineCards(d, false, () => draw(), (n) => { editing = n; }), own ? h("h4", { class: "ob-editor-head" }, t("cine.own")) : null, own ? cineCards(d, true, () => draw(), (n) => { editing = n; }, true) : null,
        active ? null : h("div", { class: "ob-dock-save" }, name, Button(t("dock.preset.save"), () => {
          const n = sanitizePresetName(name.value);
          if (n && !CINE_PRESETS[n]) { save({ cineCustomPresets: { ...get().cineCustomPresets, [n]: { ...get().cine } } }); draw(); } else name.focus();
        }, { variant: "primary" }))],
      layout: () => [pick("art"), l.art === "hidden" ? null : slide("artSize", 120, 720, 10, "px"), pick("video"), pick("meta"), l.meta === "hidden" ? null : field(t("cine.show"), checks(["artist", "album", "next"])), pick("aspect")],
      lyrics: () => [pick("lyrics"), ...(lyrics ? [pick("align"), slide("font", 20, 110, 2, "px"), slide("weight", 300, 800, 100, ""), field(t("cine.lineHeight"), Slider(l.lineHeight, 1.1, 1.9, 0.05, "", t("cine.lineHeight"), (v) => drag({ lineHeight: v }))), l.lyrics === "line" ? null : part("inactive", 5, 80)] : [])],
      background: () => [pick("bg"), l.bg === "static" ? field(t("cine.color"), ColorControl(l.color, "#09090b", (v) => drag({ color: v || "#09090b" }))) : null, ...(picture ? [part("brightness", 15, 100), slide("blur", 0, 120, 4, "px"), part("contrast", 0, 90)] : []), l.bg === "amoled" || l.bg === "static" ? null : pick("motion")],
      controls: () => [pick("controls"), ...(l.controls === "hidden" ? [] : [pick("surface"), l.surface === "transparent" ? null : part("surfaceOpacity", 5, 95)]), pick("progress"), slide("idleSec", 0, 30, 1, "s"), field(t("cine.show"), checks(["hideCursor"]))],
      clock: () => [field(t("cine.show"), checks(l.clock ? ["clock", "clockDate", "clockSeconds", "clock12"] : ["clock"])), l.clock ? slide("clockSize", 40, 280, 4, "px") : null],
    };
    return [h("div", { class: "ob-ws-tabs", role: "tablist" }, ...CINE_TABS.map((k) => h("button", { type: "button", role: "tab", class: k === tab ? "is-active" : "", "aria-selected": String(k === tab), onClick: () => { tab = k; draw(); } }, t(k === "presets" ? "cine.editor" : k === "clock" ? "cine.clock" : `cine.head.${k}`)))), ...pages[tab]()];
  }, "is-cine");
  return el;
}
