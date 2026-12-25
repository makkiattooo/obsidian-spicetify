/**
 * Everything one can set in Cinematic. The same panel stands beside the running picture and, with a preview of its own, in Settings.
 * On top: the scene and the two or three things one changes while listening. Below: the details, one topic open at a time.
 */
import { h } from "../core/dom.ts";
import { icon, type IconName } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, ColorControl, IconButton, Segmented, Slider, Switch } from "../components/ui.ts";
import { CINE_ENUMS, CINE_PRESETS, CINE_SCENES, cineVideoPlace, matchingCinePreset, sameCine, sanitizePresetName, settleCine, switchScene, type CineLook, type CineScene } from "../state/config.ts";
import { field, live, type EditorDeps } from "./editors.ts";

export interface CineDeps extends EditorDeps {
  /** The track that plays, so the miniatures show it. */
  now?: () => { image: string; title: string; artist: string };
  /** Only beside the running picture. */
  player?: { video: () => { canVideo: boolean; canAudio: boolean; playing: boolean; remote: boolean } | null; toVideo: (on: boolean) => void; /** Moves playback to this computer and shows the video. */ videoHere: () => void };
}
export const SCENE_ICON: Record<CineScene, IconName> = { cover: "album", lyrics: "lyrics", video: "video", clock: "clock" };
const SCENE_LABEL: Record<CineScene, string> = { cover: "cine.art", lyrics: "cine.head.lyrics", video: "cine.video", clock: "cine.clock" };
export const sceneLabel = (s: CineScene): string => t(SCENE_LABEL[s]);

/** Measures of a composition for the stylesheet. */
export const cineVars = (l: CineLook): Record<string, string> => ({ "--font": `${l.font}px`, "--weight": String(l.weight), "--lh": String(l.lineHeight), "--inactive": String(l.inactive), "--art": `${l.artSize}px`, "--alpha": String(l.surfaceOpacity), "--clock": `${l.clockSize}px`, "--clock-n": String(l.clockSize), "--color": l.color, "--bright": String(l.brightness), "--sat": String(l.saturation), "--blur": `${l.blur}px`, "--scrim": String(l.contrast), "--ratio": l.aspect === "fill" ? "auto" : l.aspect.replace(":", " / ") });
export const cineAttrs = (l: CineLook): Record<string, string> => ({ "data-scene": l.scene, "data-art": l.art, "data-shape": l.shape, "data-lyrics": l.lyrics, "data-face": l.face, "data-tint": String(l.tint), "data-soft": String(l.soft), "data-meta": l.meta, "data-align": l.align, "data-controls": l.controls, "data-surface": l.surface, "data-progress": l.progress, "data-bg": l.bg, "data-motion": l.motion, "data-grain": String(l.grain), "data-aspect": l.aspect, "data-clock": String(l.clock), "data-clock-long": String(l.clock12 || l.clockSeconds), "data-video": cineVideoPlace(l) });

/** The composition itself, small: the same elements, attributes and stylesheet as the real view (07-cinematic.css), scaled as a whole. */
function cineThumb(l: CineLook, now: CineDeps["now"]): HTMLElement {
  const n = now?.(), art = (cls: string) => (n?.image ? h("img", { class: cls, src: n.image, alt: "", decoding: "async" }) : h("i", { class: cls })), ic = (name: IconName, fill = false) => h("span", { class: "ob-icon-btn" }, icon(name, { size: 28, fill }));
  const root = h("div", { class: `ob-cine is-thumb is-paused${l.scene === "video" ? " shows-video" : ""}`, ...cineAttrs(l) },
    h("div", { class: "ob-cine-bg" }, art("ob-cine-bg-img")),
    h("div", { class: "ob-cine-frame" },
      h("div", { class: "ob-cine-clock" }, h("span", { class: "ob-cine-clock-time" }, "21:37"), l.clockDate ? h("span", { class: "ob-cine-clock-date" }, new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })) : null),
      h("div", { class: "ob-cine-stage" },
        h("div", { class: "ob-cine-main" }, h("div", { class: "ob-cine-art" }, art("")), h("div", { class: "ob-cine-meta" }, h("p", { class: "ob-cine-title" }, n?.title || t("ts.demo.title")), l.artist ? h("p", { class: "ob-cine-artist" }, n?.artist || t("ts.demo.artist")) : null)),
        // bars instead of words: the size, weight and place are what counts here
        h("div", { class: "ob-cine-lyrics" }, ...[62, 84, 70, 92, 56, 78, 66].map((w, i) => h("div", { class: `ob-cine-line${i === 3 ? " is-active" : ""}` }, h("i", { style: `width:${w}%` }))))),
      h("div", { class: "ob-cine-foot" }, h("div", { class: "ob-cine-seek" }, h("i")), h("div", { class: "ob-cine-row" }, h("div", { class: "ob-cine-side" }, ic("favorite")), h("div", { class: "ob-cine-controls" }, ic("shuffle"), ic("prev", true), h("span", { class: "ob-cine-play" }, icon("play", { size: 32, fill: true })), ic("next", true), ic("repeat")), h("div", { class: "ob-cine-side is-end" }, ic("volume")))),
      h("i", { class: "ob-cine-edge" })));
  for (const [k, v] of Object.entries(cineVars(l))) root.style.setProperty(k, v);
  return h("span", { class: "ob-cine-thumb", "aria-hidden": "true" }, root);
}

type Num = "artSize" | "font" | "weight" | "blur" | "clockSize" | "idleSec";
type Part = "brightness" | "contrast" | "inactive" | "surfaceOpacity" | "saturation";
type Flag = "artist" | "album" | "next" | "clock" | "clock12" | "clockSeconds" | "clockDate" | "hideCursor" | "tint" | "soft" | "grain";
const SECTIONS = ["layout", "lyrics", "background", "controls", "clock", "behave"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION: Record<Section, [IconName, string]> = { layout: ["layers", "cine.head.layout"], lyrics: ["text", "cine.head.lyrics"], background: ["image", "cine.head.background"], controls: ["dock", "set.sec.player"], clock: ["clock", "cine.clock"], behave: ["tune", "cine.behave"] };
const SIZES: [string, number][] = [["S", 44], ["M", 64], ["L", 88]];

export function cineStudio(d: CineDeps): { el: HTMLElement; draw: () => void } {
  const { get, save } = d;
  let open: Section | "" = "";
  const self = live(() => {
    const c = get(), l = c.cine, own = Object.entries(c.cineCustomPresets), active = matchingCinePreset(l, c.cineCustomPresets);
    const put = (p: Partial<CineLook>) => save({ cine: settleCine({ ...get().cine, ...p }, p) });
    const set = (p: Partial<CineLook>) => { put(p); draw(); };
    // while a slider is dragged only the picture changes, never the control under the hand
    const drag = (p: Partial<CineLook>) => { put(p); preview?.replaceChildren(cineThumb(get().cine, d.now)); };
    const pick = <K extends keyof typeof CINE_ENUMS>(k: K, only: readonly string[] = CINE_ENUMS[k]) => field(t(`cine.${k}`), Segmented(l[k] as string, only.map((v) => [v, k === "aspect" && v !== "fill" ? v : t(`cine.${k}.${v}`)]), (v) => set({ [k]: v } as Partial<CineLook>)));
    const slide = (k: Num, min: number, max: number, step: number, unit: string) => field(t(`cine.${k}`), Slider(l[k], min, max, step, unit, t(`cine.${k}`), (v) => drag({ [k]: v })));
    const part = (k: Part, min: number, max: number) => field(t(`cine.${k}`), Slider(Math.round(l[k] * 100), min, max, 5, "%", t(`cine.${k}`), (v) => drag({ [k]: v / 100 })));
    const flag = (k: Flag) => h("div", { class: "ob-cs-row" }, h("span", null, t(`cine.${k}`)), Switch(l[k], t(`cine.${k}`), (v) => set({ [k]: v })));
    const row = (label: string, on: boolean, change: (v: boolean) => void) => h("div", { class: "ob-cs-row" }, h("span", null, label), Switch(on, label, change));
    const preview = d.player ? null : h("div", { class: "ob-cs-preview" }, cineThumb(l, d.now));

    /* what one changes while listening */
    const v = d.player?.video() ?? null, words = l.lyrics === "center" ? "side" : l.lyrics;
    const amount = () => field(t("cine.head.lyrics"), Segmented(words as string, (["hidden", "line", "side"] as const).map((x) => [x, t(`cine.amount.${x}`)]), (x) => set(
      x === "side" ? { lyrics: "side", align: "left", font: 44 } : x === "line" ? { lyrics: "line", align: "center", font: 34, ...(l.scene === "cover" ? { art: "center" } : {}) } : { lyrics: "hidden", ...(l.scene === "cover" ? { art: "center", align: "center" } : {}) })));
    const near = SIZES.reduce((a, b) => (Math.abs(b[1] - l.font) < Math.abs(a[1] - l.font) ? b : a))[0];
    const swatches = () => h("div", { class: "ob-cs-bgs", role: "radiogroup", "aria-label": t("cine.head.background") }, ...(["gradient", "ambient", "blurred", "cover", "amoled", "static"] as const).map((b) => h("button", { type: "button", role: "radio", "aria-checked": String(l.bg === b), "data-bg": b, onClick: () => set({ bg: b }) },
      h("i", { style: `--c:${l.color}` }, (b === "blurred" || b === "cover") && d.now?.().image ? h("img", { src: d.now().image, alt: "" }) : null), h("span", null, t(`cine.bg.${b}`)))));
    const quick = [
      v?.remote && (v.canVideo || v.canAudio) ? h("div", { class: "ob-cs-row" }, h("span", null, t("cine.video"), h("small", null, t("video.remote"))), Button(t("video.here"), d.player!.videoHere))
        : v && (v.canVideo || v.canAudio || v.playing) ? field(t("cine.video"), Segmented(v.playing ? "video" : "audio", [["audio", t("set.sec.spAudio")], ["video", t("set.sec.video")]], (x) => d.player!.toVideo(x === "video")))
        : v && l.scene === "video" ? h("p", { class: "ob-cs-note" }, t("video.none")) : null,
      l.scene === "cover" || l.scene === "video" ? amount() : null,
      l.scene === "lyrics" ? field(t("cine.font"), Segmented(near, SIZES.map(([n]) => [n, n]), (n) => set({ font: SIZES.find((x) => x[0] === n)![1] }))) : null,
      l.scene === "video" ? null : swatches(),
    ];

    /* the details */
    const spots = h("div", { class: "ob-cs-spots", role: "radiogroup", "aria-label": t("cine.art") }, ...CINE_ENUMS.art.map((a) => h("button", { type: "button", role: "radio", "aria-checked": String(l.art === a), "aria-label": t(`cine.art.${a}`), title: t(`cine.art.${a}`), onClick: () => set({ art: a }) }, h("i", { "data-at": a }))));
    const picture = l.bg === "blurred" || l.bg === "cover", big = l.art === "left" || l.art === "center" || l.art === "right", lyrics = l.lyrics !== "hidden";
    const pages: Record<Section, () => (HTMLElement | null)[]> = {
      layout: () => [field(t("cine.art"), spots), l.art === "hidden" ? null : pick("shape"), big ? slide("artSize", 100, 720, 10, "px") : null, pick("meta"), ...(l.meta === "hidden" ? [] : [flag("artist"), flag("album"), flag("next")]), pick("aspect", ["fill", "21:9", "16:9"])],
      lyrics: () => [pick("lyrics"), ...(lyrics ? [pick("align"), pick("face"), slide("font", 20, 110, 2, "px"), slide("weight", 300, 800, 100, ""), field(t("cine.lineHeight"), Slider(l.lineHeight, 1.1, 1.9, 0.05, "", t("cine.lineHeight"), (x) => drag({ lineHeight: x }))), ...(l.lyrics === "line" ? [] : [part("inactive", 5, 80), flag("soft")]), flag("tint")] : [])],
      background: () => l.scene === "video" ? [flag("grain")] : [l.bg === "static" ? field(t("cine.color"), ColorControl(l.color, "#09090b", (x) => drag({ color: x || "#09090b" }))) : null, l.bg === "amoled" || l.bg === "static" ? null : part("saturation", 0, 200), ...(picture ? [part("brightness", 15, 100), l.bg === "blurred" ? slide("blur", 0, 120, 4, "px") : null, part("contrast", 0, 90)] : []), l.bg === "amoled" || l.bg === "static" ? null : row(t("cine.motion.drift"), l.motion === "drift", (x) => set({ motion: x ? "drift" : "none" })), flag("grain")],
      controls: () => [pick("controls"), ...(l.controls === "hidden" ? [] : [pick("surface"), l.surface === "transparent" ? null : part("surfaceOpacity", 5, 95)]), pick("progress")],
      clock: () => [flag("clock"), ...(l.clock ? [flag("clockDate"), flag("clockSeconds"), flag("clock12"), slide("clockSize", 40, 280, 4, "")] : [])],
      behave: () => [slide("idleSec", 0, 30, 1, "s"), flag("hideCursor"),
        ...(d.player ? [row(t("vid.auto"), c.video.auto, (x) => save({ video: { ...get().video, auto: x } })), row(t("s_cineFullscreen"), c.cinematicFullscreen, (x) => save({ cinematicFullscreen: x })), field(t("s_cineOffset"), Slider(c.cinematicOffsetMs, -3000, 3000, 100, "ms", t("s_cineOffset"), (x) => save({ cinematicOffsetMs: x })))] : [])],
    };
    const brief: Record<Section, () => string> = {
      layout: () => t(`cine.art.${l.art}`), lyrics: () => (lyrics ? `${t(`cine.lyrics.${l.lyrics}`)} · ${l.font}px` : t("cine.lyrics.hidden")), background: () => (l.scene === "video" ? t("cine.video") : t(`cine.bg.${l.bg}`)),
      controls: () => t(`cine.controls.${l.controls}`), clock: () => (l.clock ? String(l.clockSize) : t("cine.controls.hidden")), behave: () => (l.idleSec ? `${l.idleSec}s` : ""),
    };
    const name = h("input", { type: "text", class: "ob-input", placeholder: t("dock.preset.name"), "aria-label": t("dock.preset.name"), maxlength: "32" });
    const keep = () => { const n = sanitizePresetName(name.value); if (!n || CINE_PRESETS[n]) { name.focus(); return; } save({ cineCustomPresets: { ...get().cineCustomPresets, [n]: { ...get().cine } } }); draw(); };
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); keep(); } });

    return [
      preview,
      h("div", { class: "ob-cs-scenes", role: "radiogroup", "aria-label": t("cine.scenes") }, ...CINE_SCENES.map((s) => h("button", { type: "button", role: "radio", "aria-checked": String(l.scene === s), "data-scene-pick": s, onClick: () => { if (get().cine.scene !== s) save(switchScene(get(), s)); draw(); } }, cineThumb(s === l.scene ? l : c.cineScenes[s] ?? CINE_PRESETS[s], d.now), h("span", null, icon(SCENE_ICON[s], { size: 16 }), sceneLabel(s))))),
      own.length ? h("div", { class: "ob-cs-own" }, h("h3", null, t("cine.mine")), ...own.map(([n, look]) => h("div", { class: `ob-cs-mine${active === n ? " is-on" : ""}` }, h("button", { type: "button", "aria-pressed": String(active === n), onClick: () => { const now = get(); save({ cine: { ...look }, cineScenes: { ...now.cineScenes, [now.cine.scene]: now.cine } }); draw(); } }, icon(SCENE_ICON[look.scene], { size: 16 }), h("span", null, n)),
        IconButton("delete", `${t("delete")}: ${n}`, () => { const next = { ...get().cineCustomPresets }; delete next[n]; save({ cineCustomPresets: next }); draw(); }, { size: 16 })))) : null,
      h("div", { class: "ob-cs-quick" }, ...quick),
      h("div", { class: "ob-cs-more" }, h("h3", null, t("cine.fine")), ...SECTIONS.map((s) => h("section", { class: open === s ? "is-open" : "" },
        h("button", { type: "button", class: "ob-cs-head", "data-section": s, "aria-expanded": String(open === s), onClick: () => { open = open === s ? "" : s; draw(); self.el.querySelector(".ob-cs-more .is-open")?.scrollIntoView?.({ block: "nearest" }); } }, icon(SECTION[s][0], { size: 20 }), h("span", null, t(SECTION[s][1])), h("em", null, brief[s]()), icon("chevronRight", { size: 16 })),
        open === s ? h("div", { class: "ob-cs-page" }, ...pages[s]()) : null))),
      h("footer", { class: "ob-cs-foot" },
        active ? null : h("div", { class: "ob-dock-save" }, name, Button(t("cine.keep"), keep, { variant: "primary" })),
        sameCine(l, CINE_PRESETS[l.scene]) ? null : Button(t("cine.restore"), () => set({ ...CINE_PRESETS[l.scene] }), { variant: "ghost", iconName: "reset" })),
    ];
  }, "is-cine");
  function draw(): void { self.draw(); }
  return self;
}
