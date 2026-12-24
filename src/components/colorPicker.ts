/** Obsidian's colour picker: area, hue, opacity, text formats, history, favourites, shades and quick corrections. */
import { h, replace } from "../core/dom.ts";
import { COLOR_FORMATS, alphaOf, formatColor, hexToHsv, hexToOklch, hsvToHex, oklchToHex, parseColor, shiftLch, withAlpha, type ColorFormat } from "../core/color.ts";
import { t } from "../i18n/index.ts";
import { IconButton, Segmented } from "./ui.ts";

const KEY = "obsidian:colors", MAX = 18;
interface Kept { recent: string[]; fav: string[]; format: ColorFormat }
function kept(): Kept {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "{}"), ok = (l: unknown) => (Array.isArray(l) ? l.filter((c): c is string => typeof c === "string" && parseColor(c) === c).slice(0, MAX) : []); return { recent: ok(v.recent), fav: ok(v.fav), format: COLOR_FORMATS.includes(v.format) ? v.format : "hex" }; } catch { return { recent: [], fav: [], format: "hex" }; }
}
const keep = (p: Partial<Kept>): void => { try { localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...p })); } catch { /* full */ } };
export const rememberColor = (c: string): void => keep({ recent: [c, ...kept().recent.filter((x) => x !== c)].slice(0, MAX) });

export function colorPicker(o: { value: string; before?: string; alpha?: boolean; suggestions?: string[]; onInput: (c: string) => void; onDone?: (c: string) => void }): { el: HTMLElement; set: (c: string) => void } {
  let color = o.value, { h: hue, s, v } = hexToHsv(color), a = alphaOf(color), format = kept().format, timer: ReturnType<typeof setTimeout> | null = null;
  const area = h("div", { class: "ob-cp-area", tabindex: "0", role: "slider", "aria-label": t("cp.area") }, h("i"));
  const hueIn = h("input", { type: "range", class: "ob-cp-hue", min: "0", max: "359", step: "1", "aria-label": t("cp.hue") });
  const alphaIn = h("input", { type: "range", class: "ob-cp-alpha", min: "0", max: "100", step: "1", "aria-label": t("cp.alpha") });
  const text = h("input", { type: "text", class: "ob-input", spellcheck: "false", "aria-label": t("cp.value") });
  const now = h("button", { type: "button", class: "is-now", title: t("cp.now"), "aria-label": t("cp.now") }), was = h("button", { type: "button", class: "is-was", title: t("cp.before"), "aria-label": t("cp.before"), onClick: () => set(o.before ?? o.value, true) });
  const rows = h("div", { class: "ob-cp-rows" });
  const show = (full = true) => {
    area.style.setProperty("--h", hsvToHex(hue, 1, 1));
    const dot = area.firstElementChild as HTMLElement;
    dot.style.left = `${s * 100}%`; dot.style.top = `${(1 - v) * 100}%`; dot.style.background = color.slice(0, 7);
    area.setAttribute("aria-valuetext", formatColor(color, "hex"));
    area.setAttribute("aria-valuenow", String(Math.round(v * 100)));
    hueIn.value = String(Math.round(hue)); alphaIn.value = String(Math.round(a * 100));
    alphaIn.style.setProperty("--c", color.slice(0, 7));
    now.style.setProperty("--c", color); was.style.setProperty("--c", o.before ?? o.value);
    if (document.activeElement !== text) text.value = formatColor(color, format);
    text.classList.remove("is-bad");
    if (full) paintRows();
  };
  const done = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { rememberColor(color); o.onDone?.(color); paintRows(); }, 700); };
  const apply = (full = false) => { color = withAlpha(hsvToHex(hue, s, v), a); show(full); o.onInput(color); done(); };
  const set = (c: string, tell = false) => { const x = hexToHsv(c); if (x.s && x.v) hue = x.h; s = x.s; v = x.v; a = o.alpha === false ? 1 : alphaOf(c); color = withAlpha(c.slice(0, 7), a); show(); if (tell) { o.onInput(color); done(); } };
  const drag = (e: PointerEvent) => { const r = area.getBoundingClientRect(); s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); apply(); };
  area.addEventListener("pointerdown", (e) => { area.setPointerCapture(e.pointerId); drag(e); });
  area.addEventListener("pointermove", (e) => { if (area.hasPointerCapture(e.pointerId)) drag(e); });
  area.addEventListener("keydown", (e) => {
    const st = e.shiftKey ? 0.1 : 0.01, d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); s = Math.min(1, Math.max(0, s + d[0])); v = Math.min(1, Math.max(0, v + d[1])); apply();
  });
  hueIn.addEventListener("input", () => { hue = Number(hueIn.value); apply(); });
  alphaIn.addEventListener("input", () => { a = Number(alphaIn.value) / 100; apply(); });
  text.addEventListener("input", () => { const c = parseColor(text.value); text.classList.toggle("is-bad", !c && !!text.value); if (c) { const x = hexToHsv(c); if (x.s && x.v) hue = x.h; s = x.s; v = x.v; a = o.alpha === false ? 1 : alphaOf(c); color = withAlpha(c.slice(0, 7), a); show(false); o.onInput(color); done(); } });
  text.addEventListener("blur", () => show(false));
  const swatch = (c: string, label = formatColor(c, format)) => h("button", { type: "button", class: "ob-cp-sw", style: `--c:${c}`, title: label, "aria-label": label, onClick: () => set(c, true) });
  const line = (label: string, list: string[], extra: HTMLElement | null = null, cls = "") => (list.length || extra ? h("div", { class: `ob-cp-line ${cls}` }, h("small", null, label), h("div", null, ...list.map((c) => swatch(c)), extra)) : null);
  const paintRows = () => {
    const k = kept(), x = hexToOklch(color), fav = k.fav.includes(color);
    const fix = (label: string, d: Parameters<typeof shiftLch>[1]) => h("button", { type: "button", class: "ob-chip", onClick: () => set(withAlpha(shiftLch(color, d), a), true) }, label);
    const warm = (dir: 1 | -1) => { const target = dir > 0 ? 60 : 250, gap = ((target - x.h + 540) % 360) - 180; return { h: Math.sign(gap) * Math.min(12, Math.abs(gap)), c: x.c < 0.02 ? 0.02 : 0 }; };
    replace(rows,
      line(t("cp.shades"), [0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.78, 0.88, 0.96].map((l) => oklchToHex({ l, c: x.c * (l > 0.9 || l < 0.25 ? 0.5 : 1), h: x.h })), null, "is-ramp"),
      h("div", { class: "ob-cp-fix" }, fix(t("cp.lighter"), { l: 0.04 }), fix(t("cp.darker"), { l: -0.04 }), fix(t("cp.vivid"), { c: 0.02 }), fix(t("cp.muted"), { c: -0.02 }), fix(t("cp.warmer"), warm(1)), fix(t("cp.cooler"), warm(-1)), fix(t("cp.opposite"), { h: 180 })),
      line(t("cp.fromTheme"), o.suggestions ?? []),
      line(t("cp.favourites"), k.fav, IconButton(fav ? "remove" : "add", t(fav ? "cp.unfav" : "cp.fav"), () => { keep({ fav: fav ? k.fav.filter((c) => c !== color) : [color, ...k.fav].slice(0, MAX) }); paintRows(); }, { size: 16 })),
      line(t("cp.recent"), k.recent));
  };
  const Dropper = (globalThis as any).EyeDropper;
  const el = h("div", { class: "ob-cp" }, area,
    h("div", { class: "ob-cp-bars" }, h("div", { class: "ob-cp-cmp" }, was, now), h("div", null, hueIn, o.alpha === false ? null : alphaIn)),
    Segmented<ColorFormat>(format, COLOR_FORMATS.map((f) => [f, f.toUpperCase()]), (f) => { format = f; keep({ format: f }); show(); }),
    h("div", { class: "ob-cp-text" }, text,
      IconButton("copy", t("cp.copy"), () => void navigator.clipboard.writeText(formatColor(color, format)).catch(() => undefined), { size: 20 }),
      IconButton("paste", t("cp.paste"), () => void navigator.clipboard.readText().then((x) => { const c = parseColor(x); if (c) set(c, true); else text.focus(); }, () => text.focus()), { size: 20 }),
      Dropper ? IconButton("eyedropper", t("cp.pick"), () => void new Dropper().open().then((r: { sRGBHex: string }) => { const c = parseColor(r.sRGBHex); if (c) set(c, true); }, () => undefined), { size: 20 }) : null), rows);
  show();
  return { el, set };
}
