/**
 * Theme Studio: every colour of the interface by meaning, with where it comes from, a palette generator, checks and rules.
 * Edits go to a draft that the whole interface shows; nothing is stored in the configuration until "Save".
 */
import { h, replace } from "../core/dom.ts";
import { alphaOf, hexToHsv, over, paletteOf } from "../core/color.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { colorPicker } from "../components/colorPicker.ts";
import { Button, IconButton, PresetThumb, Segmented, Select, Slider, Switch, confirmDialog, menuLine, openModal, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { BLINDNESS, SCHEMES, computeTokens, diagnose, fxVars, groupOf, makePalette, parentOf, tokenState, tokenVars, type Scheme } from "../design-system/tokens.ts";
import type { ThemeDraft, ThemeEngine } from "../design-system/theme.ts";
import { BUILTIN_PRESETS, resolvePreset, sanitizePresetName, validatePreset, type Config, type Preset } from "../state/config.ts";
import { DEFAULT_FX, GRADIENT_TOKENS, RULE_VIEWS, RULE_WHEN, TOKEN_GROUPS, isGradient, validateThemeExtra, type ThemeExtra, type ThemeRule, type TokenGroup } from "../state/studio.ts";
import { downloadText } from "../history/utils.ts";
import { field, live } from "./editors.ts";

export interface ThemeStudioDeps { get: () => Config; save: (p: Partial<Config>) => void; theme: ThemeEngine; notify: (m: string, bad?: boolean) => void; cover: () => string }
interface Draft extends ThemeDraft { name: string; desc: string; parent: string }
const KEY = "obsidian:theme-draft", BASE: [keyof Preset, string][] = [["bg", "bg"], ["surface1", "raised"], ["surface2", "card"], ["surface3", "cardHover"], ["text", "text"], ["subtext", "textSecondary"], ["muted", "textMuted"], ["accent", "accent"], ["border", "border"]];
const BASE_OF = new Map(BASE.map(([b, k]) => [k, b]));
const GROUPS = Object.keys(TOKEN_GROUPS) as TokenGroup[];
const copy = (d: Draft): Draft => JSON.parse(JSON.stringify(d));

export function themeLabel(name: string): string { return BUILTIN_PRESETS[name] ? t(`preset_${name}`) : name; }
function draftOf(cfg: Config, name: string): Draft { const x = cfg.themeExtras[name]; return { name, base: { ...resolvePreset(cfg, name) }, tokens: { ...x?.tokens }, fx: { ...DEFAULT_FX, ...x?.fx }, desc: x?.desc ?? "", parent: x?.parent ?? "" }; }
function freeName(cfg: Config, base: string): string { const b = sanitizePresetName(base) || "Theme"; let n = 2, s = b; while (BUILTIN_PRESETS[s] || cfg.customPresets[s]) s = sanitizePresetName(`${b.slice(0, 26)} ${n++}`); return s; }

/** Reads an exported theme. Only validated colours, numbers and plain text get through. */
export function readTheme(raw: unknown): { name: string; base: Preset; extra: ThemeExtra } | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>, base = validatePreset(o.preset ?? o.base ?? o), name = sanitizePresetName(o.name || "Imported");
  if (!base || !name || (o.version !== undefined && !(Number(o.version) >= 1 && Number(o.version) <= 2))) return null;
  return { name, base, extra: { ...validateThemeExtra(o.extra), prev: null } };
}

/** A theme in six colours. */
const strip = (p: Preset, extra?: string) => h("span", { class: "ob-ts-strip" }, ...[p.bg, p.surface2, p.surface3, p.accent, extra ?? p.subtext, p.text].map((c) => h("i", { style: `background:${c}` })));
type Scene = "home" | "playlist" | "controls";
/**
 * The interface drawn with the draft's own values, so it also shows what is not on screen now. Every part names the colour it stands
 * for (data-t): a click on it opens that colour. Rows, buttons and the player react like the real ones.
 */
function sample(): { el: HTMLElement; scene: (s: Scene) => void } {
  const T = (k: string) => t(`ts.demo.${k}`), art = (cls = "") => h("i", { class: `art ${cls}` }), txt = (k: string, tok = "text", tag: "b" | "strong" = "b") => h(tag, { "data-t": tok }, T(k)), sub = (k = "artist") => h("small", { "data-t": "textSecondary" }, T(k));
  const card = (i: number) => h("div", { class: "tp-card", "data-t": "card" }, art(`a${i}`), h("span", { class: "tp-play is-float", "data-t": "play" }, icon("play", { size: 16, fill: true })), txt("title"), sub());
  const track = (i: number) => h("div", { class: `tp-track${i === 2 ? " on" : ""}`, "data-t": i === 2 ? "selected" : "hover" }, h("span", { class: "n", "data-t": "textMuted" }, String(i)), art(`a${i % 4}`), h("div", null, h("b", { "data-t": i === 2 ? "selectedText" : "text" }, T(i === 2 ? "playing" : "title")), h("small", null, i === 3 ? h("em", { class: "tp-e", "data-t": "explicit" }, "E") : null, T("artist"))),
    i % 2 ? h("span", { class: "tp-dl", "data-t": "downloaded" }, icon("offlineDone", { size: 16 })) : h("span"), h("span", { class: `tp-like${i < 3 ? " on" : ""}`, "data-t": i < 3 ? "like" : "icon" }, icon("favorite", { size: 16, fill: i < 3 })), h("span", { class: "n", "data-t": "textMuted" }, `3:${10 + i * 4}`));
  const scenes: Record<Scene, HTMLElement> = {
    home: h("div", { class: "tp-scene" }, h("header", null, h("div", null, txt("head", "text", "strong"), sub("sub")), h("span", { class: "tp-btn", "data-t": "accent" }, T("button"))),
      h("div", { class: "tp-chips" }, h("span", { class: "tp-chip on", "data-t": "selected" }, T("selected")), h("span", { class: "tp-chip", "data-t": "card" }, t("rule.v.album")), h("span", { class: "tp-chip", "data-t": "card" }, t("rule.v.artist"))),
      h("div", { class: "tp-cards" }, ...[0, 1, 2, 3].map(card)),
      h("div", { class: "tp-two" }, h("div", { class: "tp-box", "data-t": "card" }, txt("playing"), h("div", { class: "tp-chart" }, ...[60, 85, 40, 70, 55, 90].map((v, i) => h("i", { "data-t": `chart${i + 1}`, style: `height:${v}%;background:var(--ob-chart-${i + 1})` })))),
        h("div", { class: "tp-box", "data-t": "card" }, ...[1, 2].map((i) => h("div", { class: "tp-row", "data-t": "hover" }, art(`a${i}`), h("div", null, txt("title"), sub()))))),
      h("div", { class: "tp-cards is-more" }, ...[3, 2, 1, 0].map(card))),
    playlist: h("div", { class: "tp-scene" }, h("header", { class: "is-hero" }, art("a1 big"), h("div", null, h("small", { "data-t": "textSecondary" }, t("rule.v.playlist")), txt("title", "text", "strong"), h("a", { "data-t": "link" }, T("link"))), h("span", { class: "tp-play is-big", "data-t": "play" }, icon("play", { size: 24, fill: true }))),
      h("div", { class: "tp-list" }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(track))),
    controls: h("div", { class: "tp-scene is-controls" },
      h("div", { class: "tp-col" },
        h("div", { class: "tp-btns" }, h("span", { class: "tp-btn", "data-t": "accent" }, T("button")), h("span", { class: "tp-btn is-line", "data-t": "borderStrong" }, T("button")), h("span", { class: "tp-btn is-off", "data-t": "disabled" }, T("disabled"))),
        h("span", { class: "tp-in", "data-t": "input" }, icon("search", { size: 16 }), t("search")), h("span", { class: "tp-in is-focus", "data-t": "focus" }, T("title")),
        h("div", { class: "tp-btns" }, h("span", { class: "tp-switch on", "data-t": "accent" }), h("span", { class: "tp-switch", "data-t": "cardHover" }), h("span", { class: "tp-tip", "data-t": "tooltip" }, T("sub"))),
        ...(["success", "warning", "danger", "info"] as const).map((k) => h("div", { class: "tp-mark", "data-t": k, style: `--m:var(--ob-${k})` }, icon(k === "success" ? "check" : k === "danger" ? "error" : k, { size: 16 }), t(`tok.${k}`)))),
      h("div", { class: "tp-col" },
        h("div", { class: "tp-menu", "data-t": "menu" }, h("span", { "data-t": "hover" }, icon("queue", { size: 16 }), t("menu.queue")), h("span", { class: "sel", "data-t": "selected" }, icon("pin", { size: 16 }), t("menu.pin")), h("hr", { "data-t": "divider" }), h("span", { "data-t": "hover" }, icon("openNew", { size: 16 }), t("menu.open"))),
        h("div", { class: "tp-dialog", "data-t": "dialog" }, txt("title", "text", "strong"), sub("sub"), h("div", { class: "tp-btns" }, h("span", { class: "tp-btn is-line", "data-t": "borderStrong" }, t("cancel")), h("span", { class: "tp-btn", "data-t": "accent" }, t("save"))))))
  };
  const face = () => h("span", { class: "tp-play", "data-t": "play" }, icon("play", { size: 20, fill: true }));
  const el = h("div", { class: "ob-tp" },
    h("div", { class: "tp-top", "data-t": "topbar" }, icon("back", { size: 16 }), h("span", { class: "tp-in", "data-t": "input" }, icon("search", { size: 16 }), h("span", null, t("search"))), h("span", { class: "tp-bell", "data-t": "badge" }, icon("bell", { size: 16 })), icon("settings", { size: 16 })),
    h("div", { class: "tp-side", "data-t": "sidebar" }, ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((i) => h("div", { class: `tp-row${i === 1 ? " on" : ""}`, "data-t": i === 1 ? "selected" : "hover" }, art(`a${i % 4}`), h("div", null, h("b", { "data-t": i === 1 ? "selectedText" : "text" }, T(i === 1 ? "playing" : "title")), sub())))),
    h("div", { class: "tp-main", "data-t": "main" }, ...Object.values(scenes)),
    h("div", { class: "tp-panel", "data-t": "panel" }, art("a1 big"), txt("playing"), sub(), h("hr", { "data-t": "divider" }), h("small", { "data-t": "textMuted" }, t("menu.queue")), ...[2, 3].map((i) => h("div", { class: "tp-row", "data-t": "hover" }, art(`a${i}`), h("div", null, txt("title"), sub())))),
    h("div", { class: "tp-dock", "data-t": "dock" }, h("div", { class: "tp-row" }, art("a1"), h("div", null, txt("playing"), sub())), h("div", { class: "tp-mid" }, h("div", null, h("span", { "data-t": "iconActive", class: "act" }, icon("shuffle", { size: 16 })), h("span", { "data-t": "icon" }, icon("prev", { size: 20 })), face(), h("span", { "data-t": "icon" }, icon("next", { size: 20 })), h("span", { "data-t": "icon" }, icon("repeat", { size: 16 }))), h("span", { class: "tp-bar", "data-t": "progress" }, h("i"))), h("div", { class: "tp-tools" }, h("span", { class: "tp-like on", "data-t": "like" }, icon("favorite", { size: 16, fill: true })), h("span", { "data-t": "icon" }, icon("volume", { size: 16 })))));
  // the parts answer like the real ones; which colour they stand for is handled by the studio
  el.addEventListener("click", (e) => {
    const n = e.target as Element, play = n.closest(".tp-dock .tp-play"), row = n.closest(".tp-track"), sw = n.closest(".tp-switch");
    if (play) { const on = play.classList.toggle("is-on"); replace(play as HTMLElement, icon(on ? "pause" : "play", { size: 20, fill: true })); }
    if (row) { el.querySelector(".tp-track.on")?.classList.remove("on"); row.classList.add("on"); }
    sw?.classList.toggle("on");
  });
  const scene = (s: Scene) => { for (const k of Object.keys(scenes) as Scene[]) scenes[k].hidden = k !== s; };
  scene("home");
  return { el, scene };
}

export function themeStudio(d: ThemeStudioDeps): HTMLElement {
  let draft = draftOf(d.get(), d.get().preset), token = "accent", mode: "basic" | "advanced" = "basic", tab: "color" | "palette" | "effects" | "check" = "color", dirty = false, query = "", scene: Scene = "home", blind = "", seed = "", scheme: Scheme = "mono", light = false, comparing = false;
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"), e = x && readTheme({ name: x.name, preset: x.base, extra: x }); if (e && d.get().customPresets[e.name]) { draft = { name: e.name, base: e.base, tokens: e.extra.tokens, fx: e.extra.fx, desc: e.extra.desc, parent: e.extra.parent }; dirty = true; } } catch { /* no draft */ }
  let undo: Draft[] = [], redo: Draft[] = [], mark = 0;
  const builtin = () => !!BUILTIN_PRESETS[draft.name];
  const root = h("div", { class: "ob-ts" }), bar = h("div", { class: "ob-ts-bar" }), left = h("div", { class: "ob-ts-left" }), right = h("div", { class: "ob-ts-right" }), demo = sample(), stage = demo.el, list = h("div", { class: "ob-ts-list" }), stageBar = h("div", { class: "ob-ts-stagebar" }), mid = h("div", { class: "ob-ts-mid" }, stageBar, stage);
  const closed = new Set<TokenGroup>();
  root.append(bar, left, mid, right);
  const tokens = (x: Draft = draft) => computeTokens(x.base, x.tokens);
  const paintStage = () => {
    const x = comparing ? draftOf(d.get(), draft.name) : draft, tk = tokens(x);
    const cover = d.cover();
    stage.style.setProperty("--tp-cover", cover ? `url(${JSON.stringify(cover)})` : "none");
    for (const [k, v] of Object.entries({ ...tokenVars(tk), ...fxVars(x.fx, tk, false) })) stage.style.setProperty(k, v);
    stage.style.filter = blind ? `url(#ob-cb-${blind})` : "";
    stage.querySelectorAll<HTMLElement>("[data-t]").forEach((n) => n.classList.toggle("is-target", n.dataset.t === token));
  };
  const show = () => { paintStage(); d.theme.preview(dirty && !comparing ? { ...draft, ownAccent: ownAccent() } : null, d.get()); };
  /** The accent was changed here, so it counts more than the separate "custom accent" setting. */
  const ownAccent = () => draft.base.accent !== resolvePreset(d.get(), draft.name).accent;
  const store = () => { try { if (dirty) localStorage.setItem(KEY, JSON.stringify(draft)); else localStorage.removeItem(KEY); } catch { /* full */ } };
  /** One step for undo; steps of the same drag are joined. A built-in theme is never changed: the first edit makes a copy. */
  const edit = (fn: (x: Draft) => void, join = false) => {
    const now = Date.now();
    if (!(join && now - mark < 900)) undo = [...undo, copy(draft)].slice(-60);
    mark = now; redo = [];
    if (builtin()) {
      const parent = draft.name, name = freeName(d.get(), `${themeLabel(parent)} ${t("ts.copy")}`);
      draft = { ...copy(draft), name, parent };
      const c = d.get();
      d.save({ customPresets: { ...c.customPresets, [name]: { ...draft.base } }, themeExtras: { ...c.themeExtras, [name]: { tokens: {}, fx: { ...DEFAULT_FX }, desc: "", parent, prev: null } }, preset: name, appearanceMode: "manual" });
      d.notify(t("ts.copied", { name }));
    }
    fn(draft);
    dirty = true;
    store(); show(); paintBar(); paintLeft();
  };
  const load = (name: string) => { draft = draftOf(d.get(), name); undo = []; redo = []; dirty = false; store(); d.theme.preview(null, d.get()); d.save({ preset: name, appearanceMode: "manual" }); paint(); };
  const choose = (name: string) => { if (dirty) void confirmDialog(t("ts.discard"), t("ts.discardAsk"), true).then((ok) => { if (ok) load(name); }); else load(name); };
  const save = () => {
    const c = d.get(), prev = { base: { ...c.customPresets[draft.name] } as Record<string, unknown>, tokens: { ...c.themeExtras[draft.name]?.tokens } };
    const own = ownAccent();
    d.theme.preview(null, c);
    d.save({ ...(own ? { accentOverride: "", dynamicAccent: false } : {}), customPresets: { ...c.customPresets, [draft.name]: { ...draft.base } }, themeExtras: { ...c.themeExtras, [draft.name]: { tokens: { ...draft.tokens }, fx: { ...draft.fx }, desc: draft.desc, parent: draft.parent, prev } }, preset: draft.name });
    dirty = false; undo = []; redo = []; store(); paint(); d.notify(t("preset_saved"));
  };
  const create = (base: Draft, name: string) => { const c = d.get(), n = freeName(c, name); d.save({ customPresets: { ...c.customPresets, [n]: { ...base.base } }, themeExtras: { ...c.themeExtras, [n]: { tokens: { ...base.tokens }, fx: { ...base.fx }, desc: base.desc, parent: base.name, prev: null } }, preset: n, appearanceMode: "manual" }); load(n); };
  const rename = () => {
    const name = h("input", { type: "text", class: "ob-input", maxlength: "32", value: draft.name, "aria-label": t("page.name") }), desc = h("textarea", { class: "ob-input", rows: "3", maxlength: "200", "aria-label": t("page.description") }, draft.desc);
    const close = openModal({ title: t("ts.rename"), body: h("div", { class: "ob-form" }, h("label", null, t("page.name"), name), h("label", null, t("page.description"), desc)), actions: [Button(t("save"), () => {
      const c = d.get(), n = sanitizePresetName(name.value), old = draft.name;
      if (!n || (n !== old && (BUILTIN_PRESETS[n] || c.customPresets[n]))) { d.notify(t("ts.nameTaken"), true); return; }
      const presets = { ...c.customPresets }, extras = { ...c.themeExtras }, swap = (x: string) => (x === old ? n : x);
      presets[n] = presets[old]; extras[n] = { ...(extras[old] ?? validateThemeExtra({})), desc: desc.value.trim() };
      if (n !== old) { delete presets[old]; delete extras[old]; }
      d.save({ customPresets: presets, themeExtras: extras, preset: n, dayPreset: swap(c.dayPreset), nightPreset: swap(c.nightPreset), themeFavourites: c.themeFavourites.map(swap), themeRules: c.themeRules.map((r) => ({ ...r, preset: swap(r.preset) })) });
      draft.name = n; draft.desc = desc.value.trim(); store(); close(); paint();
    }, { variant: "primary" })] });
    name.focus();
  };
  const manage = (a: HTMLElement) => {
    const c = d.get(), own = !builtin(), extra = c.themeExtras[draft.name], n = draft.name;
    openPopoverMenu(a, [
      { label: t("duplicate"), iconName: "copy", onSelect: () => create(copy(draft), `${themeLabel(n)} ${t("ts.copy")}`) },
      ...(own ? [{ label: t("ts.rename"), iconName: "edit", onSelect: rename } as MenuItem] : []),
      ...(extra?.prev && validatePreset(extra.prev.base) ? [{ label: t("ts.previous"), iconName: "history", onSelect: () => edit((x) => { x.base = validatePreset(extra.prev!.base)!; x.tokens = { ...extra.prev!.tokens }; }) } as MenuItem] : []),
      ...(own && draft.parent && (BUILTIN_PRESETS[draft.parent] || c.customPresets[draft.parent]) ? [{ label: t("ts.toParent", { name: themeLabel(draft.parent) }), iconName: "reset", onSelect: () => edit((x) => { const p = draftOf(d.get(), x.parent); x.base = p.base; x.tokens = p.tokens; x.fx = p.fx; }) } as MenuItem] : []),
      ...(own ? [{ label: t("ts.clear"), iconName: "reset", onSelect: () => edit((x) => { x.tokens = {}; x.fx = { ...DEFAULT_FX }; }) } as MenuItem] : []),
      menuLine,
      { label: t("export"), iconName: "export", onSelect: () => downloadText(`obsidian-theme-${n}.json`, JSON.stringify({ type: "obsidian-theme", version: 2, name: themeLabel(n), preset: draft.base, extra: { tokens: draft.tokens, fx: draft.fx, desc: draft.desc } }, null, 2), "application/json") },
      { label: t("import"), iconName: "import", onSelect: () => { const f = h("input", { type: "file", accept: ".json" }); f.onchange = async () => { try { const x = readTheme(JSON.parse(await (f.files?.[0]?.text() ?? ""))); if (!x) throw new Error("theme"); create({ name: "", base: x.base, tokens: x.extra.tokens, fx: x.extra.fx, desc: x.extra.desc, parent: "" }, x.name); d.notify(t("preset_imported")); } catch { d.notify(t("preset_invalid"), true); } }; f.click(); } },
      ...(own ? [menuLine, { label: t("delete"), iconName: "delete", onSelect: () => void confirmDialog(t("delete"), n, true).then((ok) => { if (!ok) return; const x = d.get(), presets = { ...x.customPresets }, extras = { ...x.themeExtras }; delete presets[n]; delete extras[n]; dirty = false; d.save({ customPresets: presets, themeExtras: extras, preset: "Obsidian" }); load("Obsidian"); }) } as MenuItem] : []),
    ], "right");
  };
  const pickTheme = (a: HTMLElement) => {
    const c = d.get(), names = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)], fav = (n: string) => c.themeFavourites.includes(n);
    const grid = h("div", { class: "ob-preset-grid" }, ...names.sort((x, y) => Number(fav(y)) - Number(fav(x))).map((n) => h("button", { type: "button", class: `ob-preset-card${n === draft.name ? " is-active" : ""}`, onClick: () => { close(); choose(n); } }, PresetThumb(resolvePreset(c, n)), h("strong", null, fav(n) ? icon("favorite", { size: 16, fill: true }) : null, themeLabel(n)), c.themeExtras[n]?.desc ? h("small", null, c.themeExtras[n].desc) : null)));
    const close = openModal({ title: t("ts.themes"), body: grid, wide: true });
    void a;
  };
  const step = (from: Draft[], to: Draft[]) => { const x = from.pop(); if (!x) return; to.push(copy(draft)); draft = x; dirty = true; mark = 0; store(); show(); paint(); };

  function paintBar(): void {
    const c = d.get(), fav = c.themeFavourites.includes(draft.name);
    const cmp = Button(t("ts.compare"), () => { comparing = !comparing; show(); paintBar(); }, { iconName: "swap", disabled: !dirty, variant: comparing ? "primary" : "default" });
    cmp.setAttribute("aria-pressed", String(comparing));
    replace(stageBar, Segmented<Scene>(scene, [["home", t("rule.v.home")], ["playlist", t("rule.v.playlist")], ["controls", t("ts.controls")]], (v) => { scene = v; demo.scene(v); paintStage(); }), h("small", { class: "ob-muted" }, t("ts.clickHint")), cmp);
    const themes = h("button", { type: "button", class: "ob-ts-name", onClick: () => pickTheme(themes) }, strip(draft.base, draft.tokens.like), h("span", null, h("strong", null, themeLabel(draft.name)), h("small", null, builtin() ? t("ts.builtin") : dirty ? t("ts.draft") : t("ts.saved"))), icon("chevronRight", { size: 20 }));
    const more = IconButton("more", t("home.menu.more"), () => manage(more), { size: 20 });
    replace(bar, themes, IconButton("favorite", t(fav ? "cp.unfav" : "cp.fav"), () => { d.save({ themeFavourites: fav ? c.themeFavourites.filter((x) => x !== draft.name) : [...c.themeFavourites, draft.name] }); paintBar(); }, { size: 20, active: fav, fill: fav }),
      IconButton("undo", t("home.edit.undo"), () => step(undo, redo), { size: 20, disabled: !undo.length }), IconButton("undo", t("home.edit.redo"), () => step(redo, undo), { size: 20, disabled: !redo.length, className: "oh-flip" }),
      h("span", { class: "ob-grow" }), Button(t("ts.discard"), () => { draft = draftOf(d.get(), draft.name); dirty = false; undo = []; redo = []; comparing = false; store(); show(); paint(); }, { disabled: !dirty }), Button(t("save"), save, { variant: "primary", disabled: !dirty || builtin() }), more);
  }
  const find = h("input", { type: "search", class: "ob-input", placeholder: t("search"), "aria-label": t("search") });
  find.addEventListener("input", () => { query = find.value.trim().toLowerCase(); paintLeft(); });
  replace(left, h("div", { class: "ob-ts-tools" }, find, Segmented<"basic" | "advanced">(mode, [["basic", t("ts.basic")], ["advanced", t("ts.advanced")]], (m) => { mode = m; paintLeft(); })), list);
  /** Colours in their groups; a search looks through all of them, whatever the mode. */
  function paintLeft(): void {
    const tk = tokens(), at = list.scrollTop, focus = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(".ob-ts-list [data-k]")?.dataset.k, basic = new Set(BASE.map(([, k]) => k));
    left.querySelectorAll<HTMLElement>(".ob-segmented button").forEach((b, i) => { const on = (i === 1) === (mode === "advanced"); b.classList.toggle("is-active", on); b.setAttribute("aria-checked", String(on)); });
    const pick = (k: string) => { token = k; tab = "color"; paintLeft(); paintRight(); paintStage(); };
    const row = (k: string) => { const st = tokenState(k, draft.tokens), v = tk[k]; return h("button", { type: "button", "data-k": k, class: `ob-ts-tok${k === token ? " is-on" : ""}${st === "own" ? " is-own" : ""}`, "aria-pressed": String(k === token), title: `${t(`tok.${k}`)} · ${t(`ts.st.${st}`)}`, onClick: () => pick(k) }, h("i", { style: `--c:${v}` }), h("span", null, t(`tok.${k}`)), h("small", null, isGradient(v) ? t("ts.gradient") : String(v).slice(0, 7))); };
    const groups = GROUPS.map((g) => [g, TOKEN_GROUPS[g].filter((k) => (query ? t(`tok.${k}`).toLowerCase().includes(query) || tk[k].includes(query) : mode === "advanced" || basic.has(k)))] as const).filter(([, l]) => l.length);
    replace(list, ...groups.flatMap(([g, l]) => {
      const open = !!query || !closed.has(g);
      return [h("button", { type: "button", class: "ob-ts-group", "data-k": `g:${g}`, "aria-expanded": String(open), onClick: () => { if (closed.has(g)) closed.delete(g); else closed.add(g); paintLeft(); } }, icon("chevronRight", { size: 16 }), h("span", null, t(`ts.g.${g}`)), h("small", null, String(l.length))), ...(open ? l.map(row) : [])];
    }), groups.length ? null : h("p", { class: "ob-muted" }, t("settings_no_results")));
    list.scrollTop = at;
    if (focus) list.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  const setToken = (v: string, join = true) => edit((x) => { const b = BASE_OF.get(token); if (b && !isGradient(v) && alphaOf(v) === 1) { x.base[b] = v; delete x.tokens[token]; } else x.tokens[token] = v; }, join);

  function colorTab(): (HTMLElement | null)[] {
    const tk = tokens(), v = tk[token], st = tokenState(token, draft.tokens), parent = parentOf(token), grad = GRADIENT_TOKENS.includes(token), isG = isGradient(v), saved = tokens(draftOf(d.get(), draft.name))[token];
    const info = h("small", null, t(`ts.g.${groupOf(token)}`), " · ", t(`ts.st.${st}`), parent && st === "inherited" ? `: ${t(`tok.${parent}`)}` : "");
    const first = isG ? /#[0-9a-f]{6}(?:[0-9a-f]{2})?/i.exec(v)![0] : v;
    return [h("header", { class: "ob-ts-head" }, h("i", { style: `--c:${v}` }), h("div", null, h("h3", null, t(`tok.${token}`)), info), st === "own" ? Button(t("reset"), () => { edit((x) => { delete x.tokens[token]; }); paintRight(); }, { iconName: "reset" }) : null),
      grad ? Segmented(isG ? "gradient" : "solid", [["solid", t("ts.solid")], ["gradient", t("ts.gradient")]], (m) => { setToken(m === "solid" ? first : `linear-gradient(180deg, ${first} 0%, ${tk.accent.slice(0, 7)}33 100%)`, false); paintRight(); }) : null,
      isG ? gradientEditor(v, (g) => setToken(g)) : colorPicker({ value: v, before: isGradient(saved) ? undefined : saved, alpha: !BASE_OF.has(token) || token === "border", suggestions: [...new Set(BASE.map(([b]) => draft.base[b]))], onInput: (c) => setToken(c) }).el];
  }
  function gradientEditor(v: string, on: (g: string) => void): HTMLElement {
    const radial = v.startsWith("radial"), deg = Number(/linear-gradient\((\d+)deg/.exec(v)?.[1] ?? 180), at = / at ([a-z ]+),/.exec(v)?.[1] ?? "center";
    const stops = [...v.matchAll(/(#[0-9a-f]{6}(?:[0-9a-f]{2})?) (\d+)%/gi)].map((m) => ({ c: m[1], p: Number(m[2]) }));
    const st = { radial, deg, at, stops, sel: 0 };
    const text = () => `${st.radial ? `radial-gradient(circle at ${st.at}` : `linear-gradient(${st.deg}deg`}, ${[...st.stops].sort((a, b) => a.p - b.p).map((x) => `${x.c} ${x.p}%`).join(", ")})`;
    const { el, draw } = live(() => {
      const strip = h("div", { class: "ob-gr-strip", style: `--g:linear-gradient(90deg, ${[...st.stops].sort((a, b) => a.p - b.p).map((x) => `${x.c} ${x.p}%`).join(", ")})` }, ...st.stops.map((x, i) => {
        const n = h("button", { type: "button", class: i === st.sel ? "is-on" : "", style: `left:${x.p}%;--c:${x.c}`, "aria-label": `${t("ts.stop")} ${i + 1}: ${x.p}%` });
        n.addEventListener("pointerdown", (e) => { st.sel = i; n.setPointerCapture(e.pointerId); });
        n.addEventListener("pointermove", (e) => { if (!n.hasPointerCapture(e.pointerId)) return; const r = strip.getBoundingClientRect(); x.p = Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))); n.style.left = `${x.p}%`; on(text()); });
        n.addEventListener("pointerup", () => draw());
        n.addEventListener("keydown", (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); x.p = Math.min(100, Math.max(0, x.p + k)); st.sel = i; on(text()); draw(); } else if (e.key === "Delete" && st.stops.length > 2) { st.stops.splice(i, 1); st.sel = 0; on(text()); draw(); } });
        return n;
      }));
      return [strip, h("div", { class: "ob-inline" }, Button(t("ts.addStop"), () => { st.stops.push({ c: st.stops[st.sel].c, p: 50 }); st.sel = st.stops.length - 1; on(text()); draw(); }, { iconName: "add", disabled: st.stops.length >= 8 }), Button(t("remove"), () => { st.stops.splice(st.sel, 1); st.sel = 0; on(text()); draw(); }, { iconName: "remove", disabled: st.stops.length <= 2 })),
        Segmented(st.radial ? "radial" : "linear", [["linear", t("ts.linear")], ["radial", t("ts.radial")]], (m) => { st.radial = m === "radial"; on(text()); draw(); }),
        st.radial ? Select(st.at, ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"].map((x) => [x, t(`ts.at.${x.replace(" ", "")}`)]), t("ts.where"), (x) => { st.at = x; on(text()); }) : Slider(st.deg, 0, 360, 5, "°", t("ts.angle"), (x) => { st.deg = x; on(text()); }),
        colorPicker({ value: st.stops[st.sel].c, onInput: (c) => { st.stops[st.sel].c = c; const n = el.querySelectorAll<HTMLElement>(".ob-gr-strip button")[st.sel]; n?.style.setProperty("--c", c); (el.querySelector(".ob-gr-strip") as HTMLElement | null)?.style.setProperty("--g", `linear-gradient(90deg, ${[...st.stops].sort((a, b) => a.p - b.p).map((x) => `${x.c} ${x.p}%`).join(", ")})`); on(text()); } }).el];
    }, "is-gradient");
    return el;
  }
  const fromImage = (src: string, cross: boolean) => new Promise<string[]>((ok, no) => { const im = new Image(); if (cross) im.crossOrigin = "anonymous"; im.onload = () => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d", { willReadFrequently: true }); if (!x) { no(new Error("canvas")); return; } x.drawImage(im, 0, 0, 64, 64); ok(paletteOf(x.getImageData(0, 0, 64, 64).data)); }; im.onerror = () => no(new Error("image")); im.src = src; });
  let found: string[] = [];
  function paletteTab(): (HTMLElement | null)[] {
    const s = seed || draft.base.accent, cover = d.cover();
    const got = (p: Promise<string[]>) => void p.then((l) => { found = l; if (l[0]) seed = [...l].sort((a, b) => hexToHsv(b).s - hexToHsv(a).s)[0]; paintRight(); }, () => d.notify(t("ts.noImage"), true));
    return [h("h3", null, t("ts.palette")), h("p", { class: "ob-muted" }, t("ts.palette_desc")),
      field(t("ts.light"), Switch(light, t("ts.light"), (v) => { light = v; paintRight(); })),
      h("div", { class: "ob-ts-schemes" }, ...SCHEMES.map((k) => { const p = makePalette(s, k, light); return h("button", { type: "button", class: `ob-ts-scheme${k === scheme ? " is-active" : ""}`, "aria-pressed": String(k === scheme), onClick: () => { scheme = k; edit((x) => { x.base = p.base; x.tokens = p.tokens; }); paintRight(); } }, strip(p.base, p.tokens.like), h("strong", null, t(`ts.sc.${k}`))); })),
      h("div", { class: "ob-inline" }, Button(t("ts.fromCover"), () => got(fromImage(cover, true)), { iconName: "album", disabled: !cover }), Button(t("ts.fromImage"), () => { const f = h("input", { type: "file", accept: "image/*" }); f.onchange = () => { const file = f.files?.[0]; if (!file) return; const u = URL.createObjectURL(file); got(fromImage(u, false).finally(() => URL.revokeObjectURL(u))); }; f.click(); }, { iconName: "image" })),
      found.length ? h("div", { class: "ob-cp-line" }, h("small", null, t("ts.found")), h("div", null, ...found.map((c) => h("button", { type: "button", class: "ob-cp-sw", style: `--c:${c}`, "aria-label": c, onClick: () => { seed = c; paintRight(); } })))) : null,
      h("h4", null, t("ts.seed")), colorPicker({ value: s.slice(0, 7), alpha: false, onInput: (c) => { seed = c; }, onDone: () => { if (tab === "palette" && right.isConnected) paintRight(); } }).el];
  }
  function effectsTab(): (HTMLElement | null)[] {
    const max = d.get().performanceMode === "maximum", num = (k: keyof Draft["fx"], min: number, hi: number, st: number, unit: string, mul = 1) => field(t(`ts.fx.${k}`), Slider(Math.round(draft.fx[k] * mul), min, hi, st, unit, t(`ts.fx.${k}`), (v) => edit((x) => { x.fx[k] = v / mul; }, true)), t(`ts.fx.${k}_desc`));
    return [h("h3", null, t("ts.effects")), max ? h("p", { class: "ob-muted" }, t("ts.fxMax")) : null, num("shadow", 0, 200, 10, "%", 100), num("glass", 30, 100, 5, "%", 100), num("blur", 0, 40, 2, "px"), num("cover", 0, 100, 5, "%", 100), num("fade", 0, 300, 25, "%", 100)];
  }
  function checkTab(): (HTMLElement | null)[] {
    const tk = tokens(), all = diagnose(tk), name = (k: string) => t(`tok.${k}`), set = (x: Draft, k: string, c: string) => { const b = BASE_OF.get(k); if (b) { x.base[b] = c; delete x.tokens[k]; } else x.tokens[k] = c; };
    return [h("h3", null, t("ts.check")), h("p", { class: "ob-muted" }, t(all.length ? "ts.checkBad" : "ts.checkOk", { n: all.length })),
      all.length ? Button(t("ts.fixAll"), () => { edit((x) => { for (let i = 0; i < 4; i++) { const l = diagnose(tokens(x)); if (!l.length) break; for (const f of l) set(x, f.token, f.fix); } }); paintRight(); }, { iconName: "check", variant: "primary" }) : null,
      ...all.map((f) => { const on = over(tk[f.on].startsWith("#") ? tk[f.on] : draft.base.surface1, draft.base.surface1), fg = tk[f.token].startsWith("#") ? tk[f.token] : draft.base.accent; return h("div", { class: "ob-ts-find" }, h("i", { style: `background:${on};color:${fg}` }, "Aa"), h("span", null, h("b", null, `${name(f.token)} / ${name(f.on)}`), h("small", null, `${f.ratio.toFixed(1)}:1 · ${t("ts.need", { n: f.need })}`)), Button(t("ts.fix"), () => { edit((x) => set(x, f.token, f.fix)); paintRight(); })); }),
      h("h4", null, t("ts.blind")), Segmented(blind, [["", t("ts.b.none")], ...Object.keys(BLINDNESS).map((k) => [k, t(`ts.b.${k}`)] as [string, string])], (v) => { blind = v; paintStage(); })];
  }
  function paintRight(): void {
    const at = right.scrollTop;
    const tabs = h("div", { class: "ob-ts-tabs", role: "tablist" }, ...(["color", "palette", "effects", "check"] as const).map((k) => { const n = k === "check" ? diagnose(tokens()).length : 0; return h("button", { type: "button", role: "tab", "aria-selected": String(tab === k), class: tab === k ? "is-active" : "", onClick: () => { tab = k; paintRight(); right.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(); } }, t(`ts.tab.${k}`), n ? h("em", null, String(n)) : null); }));
    replace(right, tabs, ...(tab === "color" ? colorTab() : tab === "palette" ? paletteTab() : tab === "effects" ? effectsTab() : checkTab()));
    right.scrollTop = at;
  }
  function paint(): void { paintBar(); paintLeft(); paintRight(); show(); }
  stage.addEventListener("click", (e) => { const k = (e.target as Element).closest<HTMLElement>("[data-t]")?.dataset.t; if (k) { token = k; tab = "color"; if (!BASE_OF.has(k)) mode = "advanced"; closed.delete(groupOf(k)); query = find.value = ""; paintLeft(); paintRight(); paintStage(); list.querySelector(".is-on")?.scrollIntoView({ block: "nearest" }); } });
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ob-ts-filters");
  for (const [k, m] of Object.entries(BLINDNESS)) { const f = document.createElementNS(NS, "filter"), x = document.createElementNS(NS, "feColorMatrix"); f.id = `ob-cb-${k}`; f.setAttribute("color-interpolation-filters", "linearRGB"); x.setAttribute("type", "matrix"); x.setAttribute("values", [0, 1, 2].map((r) => `${m.slice(r * 3, r * 3 + 3).join(" ")} 0 0`).join(" ") + " 0 0 0 1 0"); f.append(x); svg.append(f); }
  root.append(svg);
  paint();
  if (dirty) show();
  return root;
}

/** Rules that change the theme, or some groups of its colours, by time, system, page, cover or playback. */
export function rulesEditor(d: { get: () => Config; save: (p: Partial<Config>) => void }): HTMLElement {
  const { el, draw } = live(() => {
    const c = d.get(), names = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)], hours = Array.from({ length: 24 }, (_, i) => [String(i), `${String(i).padStart(2, "0")}:00`] as [string, string]);
    const set = (id: string, p: Partial<ThemeRule>, again = true) => { d.save({ themeRules: d.get().themeRules.map((r) => (r.id === id ? { ...r, ...p } : r)) }); if (again) draw(); };
    const move = (i: number, by: number) => { const l = [...d.get().themeRules]; const [x] = l.splice(i, 1); l.splice(i + by, 0, x); d.save({ themeRules: l }); draw(); };
    return [h("p", { class: "ob-muted" }, t("rule.desc")),
      ...c.themeRules.map((r, i) => h("div", { class: "ob-rule" },
        h("div", { class: "ob-inline" }, Switch(r.on, t("rule.on"), (v) => set(r.id, { on: v }, false)), Select(r.when, RULE_WHEN.map((w) => [w, t(`rule.w.${w}`)]), t("rule.when"), (w) => set(r.id, { when: w })),
          r.when === "hours" ? h("span", { class: "ob-inline" }, Select(String(r.from), hours, t("rule.from"), (v) => set(r.id, { from: Number(v) }, false)), "–", Select(String(r.to), hours, t("rule.to"), (v) => set(r.id, { to: Number(v) }, false))) : null,
          r.when === "system" ? Segmented(r.light ? "light" : "dark", [["light", t("rule.light")], ["dark", t("rule.dark")]], (v) => set(r.id, { light: v === "light" }, false)) : null,
          r.when === "view" ? Select(r.view, RULE_VIEWS.map((v) => [v, t(`rule.v.${v}`)]), t("rule.w.view"), (v) => set(r.id, { view: v }, false)) : null,
          h("span", { class: "ob-grow" }), IconButton("expand", t("home.edit.moveUp"), () => move(i, -1), { size: 20, disabled: i === 0, className: "ob-flip" }), IconButton("expand", t("home.edit.moveDown"), () => move(i, 1), { size: 20, disabled: i === c.themeRules.length - 1 }), IconButton("delete", t("delete"), () => { d.save({ themeRules: d.get().themeRules.filter((x) => x.id !== r.id) }); draw(); }, { size: 20 })),
        r.when === "cover" ? h("p", { class: "ob-muted" }, t("rule.cover")) : field(t("rule.theme"), Select(r.preset || c.preset, names.map((n) => [n, themeLabel(n)]), t("rule.theme"), (v) => set(r.id, { preset: v }, false))),
        field(t("rule.groups"), h("div", { class: "ob-checks" }, ...GROUPS.map((g) => { const on = !r.groups.length || r.groups.includes(g); return h("button", { type: "button", class: `ob-check${on ? " is-on" : ""}`, "aria-pressed": String(on), onClick: () => { const all = r.groups.length ? r.groups : GROUPS, next = all.includes(g) ? all.filter((x) => x !== g) : [...all, g]; set(r.id, { groups: next.length === GROUPS.length || !next.length ? [] : next }); } }, on ? icon("check", { size: 16 }) : null, t(`ts.g.${g}`)); }))))),
      Button(t("rule.add"), () => { d.save({ themeRules: [...d.get().themeRules, { id: `r${Date.now().toString(36)}`, on: true, when: "hours", from: 19, to: 7, light: true, view: "home", preset: "AMOLED", groups: [] }] }); draw(); }, { iconName: "add", disabled: c.themeRules.length >= 20 })];
  }, "is-rules");
  return el;
}
