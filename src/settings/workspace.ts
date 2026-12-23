/**
 * Obsidian Settings Workspace.
 * Includes Layout & Sidebars controls (swap, collapse, widths, reset),
 * custom Obsidian Dropdowns, no Music Statistics clutter.
 */
import { clear, h } from "../core/dom.ts";
import { findConflicts } from "../core/keys.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { LOCALE_LABELS, SUPPORTED_LOCALES, t } from "../i18n/index.ts";
import { BUILTIN_PRESETS, CATEGORY_KEYS, DEFAULT_CONFIG, ENUMS, RELEASE_NAME, VERSION, resetCategory, resolvePreset, sanitizePresetName, validateConfig, validatePreset, type Config, type Shortcuts } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";
import type { ThemeEngine } from "../design-system/theme.ts";
import type { Profiler } from "../performance/profiler.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import type { LayoutEngine } from "../layout/engine.ts";
import { downloadText } from "../history/utils.ts";
import { renderDiagnosticsPanel } from "../diagnostics/view.ts";
import { formatClock } from "../core/format.ts";
import { FONT_SYSTEM, GOOGLE_FONTS, INSTALLED_FONTS, googleCssUrl, loadGooglePreviews, parseFontInput, type FontDef } from "../design-system/fonts.ts";
import { PERIODS, VariantPicker, buildGreeting, type PersonalizationPrefs } from "../home/context.ts";
import { Button, ColorControl, FontSelect, confirmDialog, IconButton, PresetThumb, Segmented, Select, Slider, Switch, TextField } from "../components/ui.ts";

export interface SettingsDeps {
  store: ConfigStore;
  platform: SpotifyPlatform;
  history: HistoryService;
  theme: ThemeEngine;
  profiler: Profiler;
  timer: SleepTimer;
  layout: LayoutEngine;
  initialCategory?: string;
  onClose: () => void;
  openHistory: () => void;
  openShufflePreview: () => void;
}

const CATEGORIES: [string, IconName][] = [
  ["layout", "homePage"],
  ["appearance", "appearance"],
  ["presets", "presets"],
  ["colors", "colors"],
  ["typography", "typography"],
  ["general", "general"],
  ["library", "library"],
  ["home", "grid"],
  ["artists", "artist"],
  ["albums", "album"],
  ["playlists", "playlist"],
  ["dock", "dock"],
  ["center", "center"],
  ["cinematic", "cinematic"],
  ["shuffle", "smartShuffle"],
  ["history", "history"],
  ["audio", "audio"],
  ["sleep", "timer"],
  ["accessibility", "accessibility"],
  ["shortcuts", "keyboard"],
  ["performance", "performance"],
  ["privacy", "privacy"],
  ["storage", "storage"],
  ["io", "export"],
  ["language", "language"],
  ["diagnostics", "diagnostics"],
  ["about", "info"],
];

/** Categories shown in Basic mode; Advanced reveals everything. Search always covers all categories. */
const BASIC_CATS = new Set(["home", "layout", "appearance", "presets", "colors", "dock", "center", "cinematic", "shuffle", "sleep", "history", "language", "about"]);
const MODE_KEY = "obsidian:settings-mode";
const loadMode = (): "basic" | "advanced" => {
  try {
    return localStorage.getItem(MODE_KEY) === "advanced" ? "advanced" : "basic";
  } catch {
    return "basic";
  }
};

const GROUPS: [string, string[]][] = [
  ["personalization", ["appearance", "presets", "colors", "typography", "layout"]],
  ["spotify", ["home", "library", "artists", "albums", "playlists"]],
  ["playback", ["dock", "center", "cinematic", "shuffle", "audio", "sleep"]],
  ["application", ["general", "accessibility", "shortcuts", "performance", "privacy", "history", "storage", "io", "language", "diagnostics", "about"]],
];

interface SettingRow {
  cat: string;
  label: string;
  desc?: string;
  icon?: IconName;
  render: () => HTMLElement;
}

/** Ordered, switchable list of the Obsidian sections in the Now Playing panel. */
function npSectionsEditor(list: Config["nowPlayingSections"], save: (v: Config["nowPlayingSections"]) => void): HTMLElement {
  const move = (i: number, d: -1 | 1) => { const a = list.map((x) => ({ ...x })); const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save(a); };
  const patch = (i: number, p: Partial<Config["nowPlayingSections"][number]>) => save(list.map((x, k) => (k === i ? { ...x, ...p } : { ...x })));
  return h("div", { class: "ob-np-editor" }, h("div", { class: "ob-np-editor-row ob-np-editor-head", "aria-hidden": "true" }, h("span", { class: "ob-np-editor-name" }, ""), h("span", { class: "ob-np-col" }, t("set.np.show")), h("span", { class: "ob-np-col" }, t("set.np.collapsed")), h("span", { class: "ob-np-col2" }, ""), h("span", { class: "ob-np-col2" }, "")), ...list.map((s, i) => h("div", { class: "ob-np-editor-row" },
    h("span", { class: "ob-np-editor-name" }, t(`np.s.${s.id}`)),
    Switch(s.enabled, `${t("set.np.show")}: ${t(`np.s.${s.id}`)}`, (v) => patch(i, { enabled: v })),
    Switch(s.collapsed, `${t("set.np.collapsed")}: ${t(`np.s.${s.id}`)}`, (v) => patch(i, { collapsed: v })),
    IconButton("chevronRight", `${t("set.np.moveUp")}: ${t(`np.s.${s.id}`)}`, () => move(i, -1), { size: 20, disabled: i === 0, className: "is-up" }),
    IconButton("chevronRight", `${t("set.np.moveDown")}: ${t(`np.s.${s.id}`)}`, () => move(i, 1), { size: 20, disabled: i === list.length - 1, className: "is-down" }))));
}

/** Shows the greeting of every time-of-day state with the current options (deterministic: first variant of the chosen style). */
function greetingPreview(prefs: PersonalizationPrefs): HTMLElement {
  const picker = new VariantPicker("preview");
  const hours: Record<string, number> = { lateNight: 2, morning: 7, lateMorning: 10, midday: 13, afternoon: 15, evening: 19, night: 22 };
  return h("div", { className: "oh-pers-preview" }, ...PERIODS.map((p) => {
    const now = new Date(2026, 0, 14, hours[p], 0, 0);
    return h("div", { className: "oh-pers-row" }, h("span", { className: "oh-pers-when" }, t(`home.period.${p}`)), h("span", { className: "oh-pers-text" }, buildGreeting({ now, prefs, spotifyName: prefs.displayName.trim(), picker })));
  }));
}

export function mountSettingsWorkspace(host: HTMLElement, deps: SettingsDeps): HTMLElement {
  let activeCat = deps.initialCategory && CATEGORIES.some(([c]) => c === deps.initialCategory) ? deps.initialCategory : "layout";
  let searchQuery = "";
  let mode = loadMode();
  if (mode === "basic" && !BASIC_CATS.has(activeCat)) mode = "advanced";

  const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("settings_search"), "aria-label": t("settings_search") });
  const navEl = h("nav", { class: "ob-ws-nav", "aria-label": t("settings_title") });
  const titleEl = h("h1", null, "");
  const resetCatBtn = Button(t("settings_reset_cat"), () => {
    deps.store.replace(resetCategory(deps.store.get(), activeCat));
    renderBody();
  }, { iconName: "reset" });
  const contentEl = h("div", { class: "ob-ws-container" });

  const modeBtns = new Map<"basic" | "advanced", HTMLButtonElement>();
  const modeBar = h("div", { class: "ob-ws-mode", role: "group", "aria-label": t("settings_mode") });
  for (const m of ["basic", "advanced"] as const) {
    const b = h("button", { type: "button", class: "ob-ws-mode-btn", onClick: () => {
      mode = m;
      try { localStorage.setItem(MODE_KEY, m); } catch { /* storage unavailable */ }
      if (mode === "basic" && !BASIC_CATS.has(activeCat)) { activeCat = "layout"; renderBody(); }
      syncNav();
    } }, t(`settings_mode_${m}`));
    modeBtns.set(m, b);
    modeBar.append(b);
  }

  const navBtns = new Map<string, HTMLButtonElement>();
  const groupEls: { head: HTMLElement; ids: string[] }[] = [];
  const iconOf = new Map(CATEGORIES);
  for (const [gid, ids] of GROUPS) {
    const head = h("div", { class: "ob-ws-group" }, t(`group_${gid}`));
    navEl.append(head);
    groupEls.push({ head, ids });
    for (const id of ids) {
      const ic = iconOf.get(id);
      if (!ic) continue;
      const b = h("button", { type: "button", class: "ob-ws-nav-btn", onClick: () => {
        activeCat = id;
        searchQuery = "";
        searchInp.value = "";
        syncNav();
        renderBody();
      } }, icon(ic, { size: 20 }), t(`cat_${id}`));
      navBtns.set(id, b);
      navEl.append(b);
    }
  }

  searchInp.addEventListener("input", () => {
    searchQuery = searchInp.value.trim().toLowerCase();
    renderBody();
  });

  const syncNav = () => {
    for (const [id, b] of navBtns) {
      b.classList.toggle("is-active", id === activeCat && !searchQuery);
      b.hidden = mode === "basic" && !BASIC_CATS.has(id) && id !== activeCat;
    }
    for (const g of groupEls) g.head.hidden = g.ids.every((id) => navBtns.get(id)?.hidden);
    for (const [m, b] of modeBtns) {
      b.classList.toggle("is-active", m === mode);
      b.setAttribute("aria-pressed", String(m === mode));
    }
  };

  const u = (patch: Partial<Config>) => {
    deps.store.update(patch);
    // These settings decide which other rows exist.
    if (["focusTimer", "cinematicMode", "cinematicIslandStyle"].some((k) => k in patch)) {
      const label = document.activeElement?.closest?.(".ob-setting-row")?.querySelector(".ob-setting-label")?.textContent;
      renderBody();
      const row = [...contentEl.querySelectorAll(".ob-setting-row")].find((r) => r.querySelector(".ob-setting-label")?.textContent === label);
      row?.querySelector<HTMLElement>("[aria-checked=true], [aria-pressed=true], button, select")?.focus();
    }
  };
  const us = (patch: Partial<Config["sidebarSection"]>) => deps.store.update({ sidebarSection: { ...deps.store.get().sidebarSection, ...patch } });
  const up = (patch: Partial<Config["homePersonalization"]>) => deps.store.update({ homePersonalization: { ...deps.store.get().homePersonalization, ...patch } });

  const buildRows = (): SettingRow[] => {
    const c = deps.store.get();
    const allPresets = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)].map((k) => [k, BUILTIN_PRESETS[k] ? t(`preset_${k}`) : k] as [string, string]);
    const hdrOpts = ENUMS.headerStyle.map((x) => [x, t(`opt_hdr_${x}`)] as [Config["artistHeader"], string]);
    return [
      // Obsidian sections of the Now Playing panel: enable, collapse by default, reorder
      { cat: "center", label: t("set.np.title"), desc: t("set.np.desc"), render: () => npSectionsEditor(c.nowPlayingSections, (v) => u({ nowPlayingSections: v })) },
      { cat: "center", label: t("s_centerShowArtist"), render: () => Switch(c.centerShowArtist, t("s_centerShowArtist"), (v) => u({ centerShowArtist: v })) },
      { cat: "center", label: t("s_centerShowAlbum"), render: () => Switch(c.centerShowAlbum, t("s_centerShowAlbum"), (v) => u({ centerShowAlbum: v })) },
      { cat: "center", label: t("s_centerShowNext"), render: () => Switch(c.centerShowNext, t("s_centerShowNext"), (v) => u({ centerShowNext: v })) },
      { cat: "center", label: t("s_centerArtMax"), desc: t("s_centerArtMax_desc"), render: () => Slider(c.centerArtMax, 200, 480, 10, "px", t("s_centerArtMax"), (v) => u({ centerArtMax: v })) },
      // Focus mode
      { cat: "general", label: t("s_focusHide"), desc: t("s_focusHide_desc"), render: () => Segmented(c.focusHide, [["dim", t("opt_focus_dim")], ["sidebars", t("opt_focus_sidebars")], ["all", t("opt_focus_all")]], (v) => u({ focusHide: v })) },
      { cat: "general", label: t("s_focusTimer"), desc: t("s_focusTimer_desc"), render: () => Segmented(c.focusTimer, [["free", t("opt_focus_free")], ["pomodoro", "Pomodoro"], ["custom", t("opt_focus_custom")]], (v) => u({ focusTimer: v })) },
      ...(c.focusTimer === "free" ? [] : [
        { cat: "general", label: t("s_focusLength"), render: () => Slider(c.focusLength, 5, 180, 5, " min", t("s_focusLength"), (v) => u({ focusLength: v })) },
        ...(c.focusTimer === "pomodoro" ? [{ cat: "general", label: t("s_focusBreak"), render: () => Slider(c.focusBreak, 1, 30, 1, " min", t("s_focusBreak"), (v) => u({ focusBreak: v })) }] : []),
      ]),
      { cat: "general", label: t("s_focusDim"), render: () => Slider(c.focusDim, 0.02, 0.6, 0.02, "", t("s_focusDim"), (v) => u({ focusDim: v })) },
      // Layout & Sidebars
      // Obsidian section in the library sidebar
      { cat: "layout", label: t("set.sb.enabled"), desc: t("set.sb.enabled_desc"), render: () => Switch(c.sidebarSection.enabled, t("set.sb.enabled"), (v) => us({ enabled: v })) },
      ...(([["home", "homePage", "sb.home"], ["insights", "insights", "sb.insights"], ["history", "history", "sb.history"], ["shuffle", "smartShuffle", "sb.shuffle"], ["settings", "settings", "sb.settings"], ["customize", "edit", "sb.customize"]]) as [keyof Config["sidebarSection"], IconName, string][]).map(([k, ic, lk]): SettingRow => ({ cat: "layout", label: t(lk), icon: ic, render: () => Switch(c.sidebarSection[k] as boolean, t(lk), (v) => us({ [k]: v } as Partial<Config["sidebarSection"]>)) })),
      { cat: "layout", label: t("set.sb.stats"), desc: t("set.sb.stats_desc"), render: () => Switch(c.sidebarSection.stats, t("set.sb.stats"), (v) => us({ stats: v })) },
      { cat: "layout", label: t("set.sb.streak"), render: () => Switch(c.sidebarSection.streak, t("set.sb.streak"), (v) => us({ streak: v })) },
      { cat: "layout", label: t("layout_swap"), desc: t("layout_swap_desc"), render: () => Switch(c.sidebarSwap, t("layout_swap"), (v) => u({ sidebarSwap: v })) },
      { cat: "layout", label: t("layout_left_collapse"), render: () => Switch(c.leftCollapsed, t("layout_left_collapse"), (v) => u({ leftCollapsed: v })) },
      { cat: "layout", label: t("layout_right_collapse"), render: () => Switch(c.rightCollapsed, t("layout_right_collapse"), (v) => u({ rightCollapsed: v })) },
      { cat: "layout", label: t("layout_left_width"), render: () => Slider(c.leftWidth, 220, 460, 10, "px", t("layout_left_width"), (v) => u({ leftWidth: v })) },
      { cat: "layout", label: t("layout_right_width"), render: () => Slider(c.rightWidth, 280, 480, 10, "px", t("layout_right_width"), (v) => u({ rightWidth: v })) },
      { cat: "layout", label: t("layout_fullh"), desc: t("layout_fullh_desc"), render: () => Select(c.sidebarFullHeight, [["none", t("opt_fullh_none")], ["left", t("opt_fullh_left")], ["right", t("opt_fullh_right")], ["both", t("opt_fullh_both")]], t("layout_fullh"), (v) => u({ sidebarFullHeight: v })) },
      // General
      { cat: "general", label: t("s_artworkClick"), desc: t("s_artworkClick_desc"), render: () => Select(c.artworkClickAction, [["navigate", t("opt_navigate")], ["cinematic", t("opt_cinematic")], ["center", t("opt_center")]], t("s_artworkClick"), (v) => u({ artworkClickAction: v })) },
      // Appearance
      { cat: "appearance", label: t("s_appearanceMode"), desc: t("s_appearanceMode_desc"), render: () => Select(c.appearanceMode, [["manual", t("opt_manual")], ["daynight", t("opt_daynight")], ["system", t("opt_system")]], t("s_appearanceMode"), (v) => u({ appearanceMode: v })) },
      { cat: "appearance", label: t("s_dayPreset"), render: () => Select(c.dayPreset, allPresets, t("s_dayPreset"), (v) => u({ dayPreset: v })) },
      { cat: "appearance", label: t("s_nightPreset"), render: () => Select(c.nightPreset, allPresets, t("s_nightPreset"), (v) => u({ nightPreset: v })) },
      { cat: "appearance", label: t("s_dayStart"), render: () => Slider(c.dayStartHour, 0, 23, 1, ":00", t("s_dayStart"), (v) => u({ dayStartHour: v })) },
      { cat: "appearance", label: t("s_nightStart"), render: () => Slider(c.nightStartHour, 0, 23, 1, ":00", t("s_nightStart"), (v) => u({ nightStartHour: v })) },
      { cat: "appearance", label: t("s_radius"), desc: t("s_radius_desc"), render: () => Slider(c.radius, 0, 20, 1, "px", t("s_radius"), (v) => u({ radius: v })) },
      { cat: "appearance", label: t("s_borders"), desc: t("s_borders_desc"), render: () => Switch(c.borders, t("s_borders"), (v) => u({ borders: v })) },
      { cat: "appearance", label: t("s_ambientArtwork"), desc: t("s_ambientArtwork_desc"), render: () => Switch(c.ambientArtwork, t("s_ambientArtwork"), (v) => u({ ambientArtwork: v })) },
      // Colors
      { cat: "colors", label: t("s_accentOverride"), desc: t("s_accentOverride_desc"), render: () => ColorControl(c.accentOverride, "#8ab4ff", (v) => u({ accentOverride: v })) },
      { cat: "colors", label: t("s_dynamicAccent"), desc: t("s_dynamicAccent_desc"), render: () => Switch(c.dynamicAccent, t("s_dynamicAccent"), (v) => u({ dynamicAccent: v })) },
      // Typography
      { cat: "typography", label: t("s_typography"), desc: t("s_typography_desc"), render: () => {
        const cur = c.fontFamily || ({ system: "", inter: "Inter", geometric: "SF Pro Display", mono: "Cascadia Code", custom: c.customFont } as Record<string, string>)[c.typography] || "";
        const pick = (f: FontDef | null) => () => (f
          ? u({ fontFamily: f.family, fontCssUrl: f.google ? googleCssUrl([f.family]) : "", typography: "custom" })
          : u({ fontFamily: "", fontCssUrl: "", typography: "system" }));
        const item = (f: FontDef) => ({ label: f.family === "Cascadia Code" ? `${f.label} · ${t("fonts_default")}` : f.label, family: `"${f.family}", sans-serif`, active: f.family === cur, onSelect: pick(f) });
        return FontSelect(
          cur === "Cascadia Code" ? `Cascadia Code · ${t("fonts_default")}` : cur || t("opt_system_font"),
          cur ? `"${cur}", sans-serif` : "",
          [
            { title: t("fonts_group_system"), items: [{ label: t("opt_system_font"), family: FONT_SYSTEM, active: cur === "", onSelect: pick(null) }, ...INSTALLED_FONTS.map(item)] },
            { title: t("fonts_group_google"), items: [{ label: t("fonts_load_previews"), family: "", active: false, keepOpen: true, onSelect: () => { loadGooglePreviews(); } }, ...GOOGLE_FONTS.map(item)] },
          ],
          t("s_typography"),
        );
      } },
      { cat: "typography", label: t("s_customFont"), desc: t("s_customFont_desc"), render: () => TextField(c.fontCssUrl ? c.fontFamily : c.customFont, "https://fonts.google.com/specimen/Poppins", (v) => {
        if (!v) { u({ customFont: "", fontFamily: "", fontCssUrl: "", typography: "system" }); renderBody(); return; }
        const parsed = parseFontInput(v);
        if (!parsed) { deps.platform.notify(t("fonts_invalid"), true); return; }
        u({ customFont: parsed.family, fontFamily: parsed.family, fontCssUrl: parsed.cssUrl, typography: "custom" });
        renderBody();
      }) },
      { cat: "typography", label: t("s_fontGlobal"), desc: t("s_fontGlobal_desc"), render: () => Switch(c.fontEverywhere, t("s_fontGlobal"), (v) => u({ fontEverywhere: v })) },
      { cat: "typography", label: t("s_fontScale"), render: () => Slider(c.fontScale, 85, 125, 5, "%", t("s_fontScale"), (v) => u({ fontScale: v })) },
      // Library
      { cat: "library", label: t("s_density"), render: () => Segmented(c.density, [["compact", t("opt_compact")], ["comfortable", t("opt_comfortable")], ["spacious", t("opt_spacious")]], (v) => u({ density: v })) },
      { cat: "library", label: t("s_libraryMode"), render: () => Segmented(c.libraryMode, [["expanded", t("opt_expanded")], ["compact", t("opt_compact")], ["artwork", t("opt_artwork")]], (v) => u({ libraryMode: v })) },
      { cat: "library", label: t("s_libraryArtwork"), render: () => Slider(c.libraryArtwork, 32, 64, 4, "px", t("s_libraryArtwork"), (v) => u({ libraryArtwork: v })) },
      { cat: "library", label: t("s_hidePodcasts"), render: () => Switch(c.hidePodcasts, t("s_hidePodcasts"), (v) => u({ hidePodcasts: v })) },
      // Home
      {
        cat: "home",
        label: t("home.mode"),
        render: () =>
          Select(
            c.homeMode,
            [
              ["obsidian", t("home.mode.obsidian")],
              ["hybrid", t("home.mode.hybrid")],
              ["native", t("home.mode.native")],
            ],
            t("home.mode"),
            (v) => u({ homeMode: v }),
          ),
      },
      {
        cat: "home",
        label: t("home.layout"),
        render: () =>
          Select(
            c.activeLayoutId,
            [
              ["preset-minimal", t("home.preset.minimal")],
              ["preset-productivity", t("home.preset.productivity")],
              ["preset-discovery", t("home.preset.discovery")],
              ["preset-analytics", t("home.preset.analytics")],
              ["preset-classic", t("home.preset.classic")],
              ["preset-custom", t("home.preset.custom")],
              ...Object.values(c.dashboardLayouts).filter((l) => !/^preset-(minimal|productivity|discovery|analytics|classic|custom)$/.test(l.id)).map((l) => [l.id, l.name] as [string, string]),
            ],
            t("home.layout"),
            (v) => u({ activeLayoutId: v }),
          ),
      },
      { cat: "home", label: t("s_gridGap"), desc: t("s_gridGap_desc"), render: () => Slider(c.gridGap, 12, 24, 2, "px", t("s_gridGap"), (v) => u({ gridGap: v })) },
      { cat: "home", label: t("s_density"), render: () => Segmented(c.dashboardDensity, [["compact", t("opt_compact")], ["comfortable", t("opt_comfortable")], ["spacious", t("opt_spacious")]], (v) => u({ dashboardDensity: v })) },
      { cat: "home", label: t("home.set.font"), desc: t("home.set.font_desc"), render: () => Segmented(c.dashboardFont, [["sans", t("home.font.sans")], ["theme", t("home.font.theme")], ["mono", t("home.font.mono")]], (v) => u({ dashboardFont: v })) },
      // Home -> Personalization (every option is independent)
      { cat: "home", label: t("home.pers.title"), desc: "", render: () => h("span", { className: "ob-muted" }, "") },
      { cat: "home", label: t("home.pers.dynamicGreetings"), desc: t("home.pers.dynamicGreetings_desc"), render: () => Switch(c.homePersonalization.dynamicGreetings, t("home.pers.dynamicGreetings"), (v) => up({ dynamicGreetings: v })) },
      { cat: "home", label: t("home.pers.greetingStyle"), render: () => Segmented(c.homePersonalization.greetingStyle, [["minimal", t("home.pers.style.minimal")], ["friendly", t("home.pers.style.friendly")], ["expressive", t("home.pers.style.expressive")], ["custom", t("home.pers.style.custom")]], (v) => up({ greetingStyle: v })) },
      { cat: "home", label: t("home.pers.customGreeting"), desc: t("home.pers.customGreeting_desc"), render: () => TextField(c.homePersonalization.customGreeting, "{greeting}, {name}", (v) => up({ customGreeting: v })) },
      { cat: "home", label: t("home.pers.displayName"), desc: t("home.pers.displayName_desc"), render: () => TextField(c.homePersonalization.displayName, "", (v) => up({ displayName: v })) },
      { cat: "home", label: t("home.pers.contextMessages"), desc: t("home.pers.contextMessages_desc"), render: () => Switch(c.homePersonalization.contextMessages, t("home.pers.contextMessages"), (v) => up({ contextMessages: v })) },
      { cat: "home", label: t("home.pers.statsInGreeting"), desc: t("home.pers.statsInGreeting_desc"), render: () => Switch(c.homePersonalization.statsInGreeting, t("home.pers.statsInGreeting"), (v) => up({ statsInGreeting: v })) },
      { cat: "home", label: t("home.pers.seasonal"), desc: t("home.pers.seasonal_desc"), render: () => Switch(c.homePersonalization.seasonal, t("home.pers.seasonal"), (v) => up({ seasonal: v })) },
      { cat: "home", label: t("home.pers.holidays"), desc: t("home.pers.holidays_desc"), render: () => Switch(c.homePersonalization.holidays, t("home.pers.holidays"), (v) => up({ holidays: v })) },
      { cat: "home", label: t("home.pers.atmosphere"), desc: t("home.pers.atmosphere_desc"), render: () => Switch(c.homePersonalization.atmosphere, t("home.pers.atmosphere"), (v) => up({ atmosphere: v })) },
      { cat: "home", label: t("home.pers.contextRecs"), desc: t("home.pers.contextRecs_desc"), render: () => Switch(c.homePersonalization.contextRecs, t("home.pers.contextRecs"), (v) => up({ contextRecs: v })) },
      { cat: "home", label: t("home.pers.preview"), render: () => greetingPreview(c.homePersonalization) },
      { cat: "home", label: t("s_borders"), render: () => Segmented(c.dashboardBorders, [["subtle", t("home.border.subtle")], ["none", t("home.border.none")], ["prominent", t("home.border.prominent")]], (v) => u({ dashboardBorders: v })) },
      { cat: "home", label: t("home.set.greeting"), render: () => Switch(c.dashboardHeader.showGreeting, t("home.set.greeting"), (v) => u({ dashboardHeader: { ...c.dashboardHeader, showGreeting: v } })) },
      // Artists / Albums / Playlists
      { cat: "artists", label: t("s_artistHeader"), render: () => Select(c.artistHeader, hdrOpts, t("s_artistHeader"), (v) => u({ artistHeader: v })) },
      { cat: "albums", label: t("s_albumHeader"), render: () => Select(c.albumHeader, hdrOpts, t("s_albumHeader"), (v) => u({ albumHeader: v })) },
      { cat: "playlists", label: t("s_playlistHeader"), render: () => Select(c.playlistHeader, hdrOpts, t("s_playlistHeader"), (v) => u({ playlistHeader: v })) },
      { cat: "playlists", label: t("s_playlistLayout"), render: () => Select(c.playlistLayout, [["compact", t("opt_compact")], ["standard", t("opt_standard")], ["expanded", t("opt_expanded")], ["grid", t("opt_grid")]], t("s_playlistLayout"), (v) => u({ playlistLayout: v })) },
      { cat: "playlists", label: t("s_showAlbumCol"), render: () => Switch(c.showAlbumColumn, t("s_showAlbumCol"), (v) => u({ showAlbumColumn: v })) },
      { cat: "playlists", label: t("s_showDateCol"), render: () => Switch(c.showDateAddedColumn, t("s_showDateCol"), (v) => u({ showDateAddedColumn: v })) },
      // Playback Dock
      { cat: "dock", label: t("s_dockEnabled"), desc: t("s_dockEnabled_desc"), render: () => Switch(c.dockEnabled, t("s_dockEnabled"), (v) => u({ dockEnabled: v })) },
      { cat: "dock", label: t("s_dockLayout"), render: () => Segmented(c.dockLayout, [["standard", t("dock_layout_standard")], ["compact", t("dock_layout_compact")]], (v) => u({ dockLayout: v })) },
      { cat: "dock", label: t("s_dockHeight"), render: () => Slider(c.dockHeight, 64, 92, 2, "px", t("s_dockHeight"), (v) => u({ dockHeight: v })) },
      { cat: "dock", label: t("s_dockArtwork"), render: () => Slider(c.dockArtwork, 40, 64, 2, "px", t("s_dockArtwork"), (v) => u({ dockArtwork: v })) },
      { cat: "dock", label: t("s_progressStyle"), render: () => Segmented(c.progressStyle, [["line", t("opt_line")], ["thick", t("opt_thick")], ["pill", t("opt_pill")]], (v) => u({ progressStyle: v })) },
      { cat: "dock", label: t("s_timeDisplay"), render: () => Segmented(c.timeDisplay, [["total", t("opt_total")], ["remaining", t("opt_remaining")]], (v) => u({ timeDisplay: v })) },
      // Playback Center
      { cat: "center", label: t("s_centerEnabled"), desc: t("s_centerEnabled_desc"), render: () => Switch(c.centerEnabled, t("s_centerEnabled"), (v) => u({ centerEnabled: v })) },
      { cat: "center", label: t("s_centerDefaultTab"), render: () => Segmented(c.centerDefaultTab, [["now", t("center_tab_now")], ["lyrics", t("center_tab_lyrics")], ["queue", t("center_tab_queue")]], (v) => u({ centerDefaultTab: v })) },
      { cat: "center", label: t("s_centerLyricsSize"), render: () => Slider(c.centerLyricsSize, 14, 30, 1, "px", t("s_centerLyricsSize"), (v) => u({ centerLyricsSize: v })) },
      // Cinematic
      { cat: "cinematic", label: t("s_cineMode"), render: () => Select(c.cinematicMode, ENUMS.cinematicMode.map((m) => [m, t(`cine_mode_${m}`)] as [Config["cinematicMode"], string]), t("s_cineMode"), (v) => u({ cinematicMode: v })) },
      { cat: "cinematic", label: t("s_cineBg"), render: () => Select(c.cinematicBg, ENUMS.cinematicBg.map((b) => [b, t(`cine_bg_${b}`)] as [Config["cinematicBg"], string]), t("s_cineBg"), (v) => u({ cinematicBg: v })) },
      { cat: "cinematic", label: t("s_cineStaticColor"), render: () => ColorControl(c.cinematicStaticColor, "#09090b", (v) => u({ cinematicStaticColor: v || "#09090b" })) },
      { cat: "cinematic", label: t("s_cineAlign"), render: () => Segmented(c.cinematicAlign, [["left", t("opt_left")], ["center", t("opt_align_center")]], (v) => u({ cinematicAlign: v })) },
      { cat: "cinematic", label: t("s_cineFontSize"), render: () => Slider(c.cinematicFontSize, 28, 96, 2, "px", t("s_cineFontSize"), (v) => u({ cinematicFontSize: v })) },
      { cat: "cinematic", label: t("s_cineLineHeight"), render: () => Slider(c.cinematicLineHeight, 1.1, 1.9, 0.05, "", t("s_cineLineHeight"), (v) => u({ cinematicLineHeight: v })) },
      { cat: "cinematic", label: t("s_cineInactiveOpacity"), render: () => Slider(c.cinematicInactiveOpacity, 0.1, 0.7, 0.05, "", t("s_cineInactiveOpacity"), (v) => u({ cinematicInactiveOpacity: v })) },
      { cat: "cinematic", label: t("s_cineOffset"), render: () => Slider(c.cinematicOffsetMs, -3000, 3000, 100, "ms", t("s_cineOffset"), (v) => u({ cinematicOffsetMs: v })) },
      { cat: "cinematic", label: t("s_cineIdle"), render: () => Slider(c.cinematicIdleSec, 0, 30, 1, "s", t("s_cineIdle"), (v) => u({ cinematicIdleSec: v })) },
      { cat: "cinematic", label: t("s_cineBrightness"), render: () => Slider(c.cinematicBrightness, 0.15, 1, 0.05, "", t("s_cineBrightness"), (v) => u({ cinematicBrightness: v })) },
      { cat: "cinematic", label: t("s_cineBlur"), render: () => Slider(c.cinematicBlur, 0, 120, 4, "px", t("s_cineBlur"), (v) => u({ cinematicBlur: v })) },
      { cat: "cinematic", label: t("s_cineIslandStyle"), desc: t("s_cineIslandStyle_desc"), render: () => Segmented(c.cinematicIslandStyle, [["transparent", t("opt_island_transparent")], ["glass", t("opt_island_glass")], ["solid", t("opt_island_solid")]], (v) => u({ cinematicIslandStyle: v })) },
      ...(c.cinematicIslandStyle === "transparent" ? [] : [{ cat: "cinematic", label: t("s_cineIslandOpacity"), render: () => Slider(c.cinematicIslandOpacity, 0.05, 0.95, 0.05, "", t("s_cineIslandOpacity"), (v) => u({ cinematicIslandOpacity: v })) }]),
      ...(c.cinematicMode === "clock" ? [] : [
        { cat: "cinematic", label: t("s_cineArtSize"), desc: t("s_cineArtSize_desc"), render: () => Slider(c.cinematicArtSize, 160, 560, 10, "px", t("s_cineArtSize"), (v) => u({ cinematicArtSize: v })) },
      ]),
      { cat: "cinematic", label: t("s_cineShowArtist"), render: () => Switch(c.cinematicShowArtist, t("s_cineShowArtist"), (v) => u({ cinematicShowArtist: v })) },
      ...(c.cinematicMode === "clock" ? [
        { cat: "cinematic", label: t("s_clockFormat"), desc: t("s_clock_group"), render: () => Segmented(c.cinematicClockFormat, [["24h", "24h"], ["12h", "12h"]], (v) => u({ cinematicClockFormat: v })) },
        { cat: "cinematic", label: t("s_clockSeconds"), render: () => Switch(c.cinematicClockSeconds, t("s_clockSeconds"), (v) => u({ cinematicClockSeconds: v })) },
        { cat: "cinematic", label: t("s_clockDate"), render: () => Switch(c.cinematicClockDate, t("s_clockDate"), (v) => u({ cinematicClockDate: v })) },
        { cat: "cinematic", label: t("s_clockSize"), render: () => Slider(c.cinematicClockSize, 56, 280, 4, "px", t("s_clockSize"), (v) => u({ cinematicClockSize: v })) },
      ] : []),
      { cat: "cinematic", label: t("s_cineFullscreen"), render: () => Switch(c.cinematicFullscreen, t("s_cineFullscreen"), (v) => u({ cinematicFullscreen: v })) },
      // Intelligent Shuffle
      { cat: "shuffle", label: t("s_shuffleMode"), desc: t(`shuffle_explain_${c.shuffleMode}`), render: () => Select(c.shuffleMode, ENUMS.shuffleMode.map((m) => [m, t(`shuffle_mode_${m}`)] as [Config["shuffleMode"], string]), t("s_shuffleMode"), (v) => { u({ shuffleMode: v }); renderBody(); }) },
      { cat: "shuffle", label: t("s_shuffleRandom"), render: () => Slider(c.shuffleWeights.randomness, 0, 1, 0.05, "", t("s_shuffleRandom"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, randomness: v } })) },
      { cat: "shuffle", label: t("s_shuffleDiversity"), render: () => Slider(c.shuffleWeights.diversity, 0, 1, 0.05, "", t("s_shuffleDiversity"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, diversity: v } })) },
      { cat: "shuffle", label: t("s_shuffleArtistSep"), render: () => Slider(c.shuffleWeights.artistSeparation, 0, 10, 1, "", t("s_shuffleArtistSep"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, artistSeparation: v } })) },
      { cat: "shuffle", label: t("s_shuffleRecentHrs"), render: () => Slider(c.shuffleWeights.recentExclusionHours, 0, 72, 1, "h", t("s_shuffleRecentHrs"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, recentExclusionHours: v } })) },
      { cat: "shuffle", label: t("s_shuffleSkipPen"), render: () => Slider(c.shuffleWeights.skipPenalty, 0, 1, 0.05, "", t("s_shuffleSkipPen"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, skipPenalty: v } })) },
      { cat: "shuffle", label: t("s_shuffleFavPref"), render: () => Slider(c.shuffleWeights.favoritePreference, 0, 1, 0.05, "", t("s_shuffleFavPref"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, favoritePreference: v } })) },
      { cat: "shuffle", label: t("s_shuffleRediscPref"), render: () => Slider(c.shuffleWeights.rediscoveryPreference, 0, 1, 0.05, "", t("s_shuffleRediscPref"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, rediscoveryPreference: v } })) },
      { cat: "shuffle", label: t("s_shuffleQueueLen"), render: () => Slider(c.shuffleWeights.queueLength, 5, 100, 5, "", t("s_shuffleQueueLen"), (v) => u({ shuffleWeights: { ...deps.store.get().shuffleWeights, queueLength: v } })) },
      // History
      { cat: "history", label: t("s_historyEnabled"), desc: t("s_historyEnabled_desc"), render: () => Switch(c.historyEnabled, t("s_historyEnabled"), (v) => u({ historyEnabled: v })) },
      { cat: "history", label: t("s_historyRetention"), render: () => Slider(c.historyRetentionDays, 0, 365, 15, "d", t("s_historyRetention"), (v) => u({ historyRetentionDays: v })) },
      // Accessibility
      { cat: "accessibility", label: t("s_textContrast"), render: () => Segmented(c.textContrast, [["soft", t("opt_soft")], ["standard", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ textContrast: v })) },
      { cat: "accessibility", label: t("s_focusRing"), render: () => Segmented(c.focusRing, [["normal", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ focusRing: v })) },
      { cat: "accessibility", label: t("s_scrollbar"), render: () => Segmented(c.scrollbarStyle, [["thin", t("opt_thin")], ["minimal", t("opt_minimal")], ["native", t("opt_native")]], (v) => u({ scrollbarStyle: v })) },
      // Performance
      { cat: "performance", label: t("s_perfMode"), desc: t("s_perfMode_desc"), render: () => Select(c.performanceMode, ENUMS.performanceMode.map((m) => [m, t(`opt_perf_${m}`)] as [Config["performanceMode"], string]), t("s_perfMode"), (v) => u({ performanceMode: v })) },
      { cat: "performance", label: t("s_profiling"), desc: t("s_profiling_desc"), render: () => Switch(c.profiling, t("s_profiling"), (v) => u({ profiling: v })) },
      // Language
      {
        cat: "language",
        label: t("s_language"),
        render: () =>
          Select(
            c.language,
            [["auto", t("opt_lang_auto")], ...SUPPORTED_LOCALES.map((loc) => [loc, LOCALE_LABELS[loc]] as [Config["language"], string])],
            t("s_language"),
            (v) => u({ language: v }),
          ),
      },
    ];
  };

  const renderRow = (r: SettingRow) =>
    h("div", { class: "ob-setting-row" },
      h("div", { class: "ob-setting-info" }, h("span", { class: "ob-setting-label" }, r.icon ? icon(r.icon, { size: 16 }) : null, r.label), r.desc ? h("span", { class: "ob-setting-desc" }, r.desc) : null),
      r.render(),
    );

  const renderBody = () => {
    clear(contentEl);
    syncNav();
    const cfg = deps.store.get();

    if (searchQuery) {
      titleEl.textContent = `${t("search")}: "${searchQuery}"`;
      resetCatBtn.style.display = "none";
      const matches = buildRows().filter((r) => `${r.label} ${r.desc || ""}`.toLowerCase().includes(searchQuery));
      const cats = CATEGORIES.filter(([id]) => t(`cat_${id}`).toLowerCase().includes(searchQuery));
      if (cats.length) contentEl.append(h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, ...cats.map(([id, ic]) => Button(t(`cat_${id}`), () => navBtns.get(id)?.click(), { iconName: ic }))));
      if (!matches.length && !cats.length) contentEl.append(h("div", { class: "ob-empty" }, t("settings_no_results")));
      else if (matches.length) contentEl.append(h("div", { class: "ob-section" }, ...matches.map(renderRow)));
      return;
    }

    titleEl.textContent = t(`cat_${activeCat}`);
    resetCatBtn.style.display = CATEGORY_KEYS[activeCat] ? "" : "none";

    if (activeCat === "presets") {
      const grid = h("div", { class: "ob-preset-grid" });
      const all = { ...BUILTIN_PRESETS, ...cfg.customPresets };
      for (const [name, preset] of Object.entries(all)) {
        const isCustom = !BUILTIN_PRESETS[name];
        const card = h("div", { class: `ob-preset-card${cfg.preset === name ? " is-active" : ""}`, onClick: () => { u({ preset: name, appearanceMode: "manual" }); renderBody(); } },
          PresetThumb(preset),
          h("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:6px" },
            h("strong", { style: "font-size:13.5px" }, isCustom ? name : t(`preset_${name}`)),
            h("div", { style: "display:flex;gap:2px" },
              IconButton("copy", t("duplicate"), () => {
                const rawName = window.prompt?.(t("preset_name_prompt"), `${name} Copy`) ?? `${name} Copy`;
                const safe = sanitizePresetName(rawName);
                if (!safe || BUILTIN_PRESETS[safe]) return;
                u({ customPresets: { ...deps.store.get().customPresets, [safe]: { ...preset } }, preset: safe });
                deps.platform.notify(t("preset_saved"));
                renderBody();
              }, { size: 16 }),
              isCustom ? IconButton("delete", t("delete"), () => {
                const next = { ...deps.store.get().customPresets };
                delete next[name];
                u({ customPresets: next, preset: cfg.preset === name ? "Obsidian" : cfg.preset });
                deps.platform.notify(t("preset_deleted"));
                renderBody();
              }, { size: 16 }) : null,
            ),
          ),
        );
        grid.append(card);
      }
      const ioBar = h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
        Button(t("export"), () => downloadText(`obsidian-preset-${cfg.preset}.json`, JSON.stringify({ name: cfg.preset, preset: resolvePreset(cfg) }, null, 2), "application/json"), { iconName: "export" }),
        Button(t("import"), () => {
          const f = h("input", { type: "file", accept: ".json" });
          f.onchange = async () => {
            try {
              const j = JSON.parse(await (f.files?.[0]?.text() ?? ""));
              const p = validatePreset(j.preset ?? j);
              const name = sanitizePresetName(j.name || "Imported");
              if (!p || !name || BUILTIN_PRESETS[name]) throw new Error("invalid");
              u({ customPresets: { ...deps.store.get().customPresets, [name]: p }, preset: name });
              deps.platform.notify(t("preset_imported"));
              renderBody();
            } catch {
              deps.platform.notify(t("preset_invalid"), true);
            }
          };
          f.click();
        }, { iconName: "import" }),
      );
      contentEl.append(ioBar, grid);
      return;
    }

    if (activeCat === "audio") {
      const nameInp = h("input", { type: "text", class: "ob-input", placeholder: t("audio_name_placeholder"), style: "flex:1" });
      const saveBtn = Button(t("audio_save_current"), () => {
        const name = nameInp.value.trim().slice(0, 40);
        if (!name) return;
        const vol = deps.platform.snapshot().volume;
        const list = [...deps.store.get().audioProfiles.filter((x) => x.name !== name), { name, volume: Math.round(vol * 100) / 100 }];
        u({ audioProfiles: list });
        renderBody();
      }, { variant: "primary", iconName: "add" });
      contentEl.append(
        h("p", { style: "margin:0;color:var(--ob-subtext);font-size:13px" }, t("audio_desc")),
        h("div", { style: "display:flex;gap:8px" }, nameInp, saveBtn),
        h("div", { class: "ob-section" },
          ...(cfg.audioProfiles.length === 0
            ? [h("div", { class: "ob-setting-row" }, t("audio_empty"))]
            : cfg.audioProfiles.map((p) =>
                h("div", { class: "ob-setting-row" },
                  h("span", { class: "ob-setting-label" }, `${p.name} (${Math.round(p.volume * 100)}%)`),
                  h("div", { style: "display:flex;gap:6px" },
                    Button(t("apply"), () => { deps.platform.setVolume(p.volume); deps.platform.notify(t("audio_applied", { name: p.name })); }, { variant: "primary" }),
                    IconButton("delete", t("delete"), () => { u({ audioProfiles: deps.store.get().audioProfiles.filter((x) => x.name !== p.name) }); renderBody(); }, { size: 16 }),
                  ),
                ),
              )),
        ),
      );
      return;
    }

    if (activeCat === "sleep") {
      const st = deps.timer.get();
      const active = st.mode !== "off";
      const clockEl = h("div", { class: "ob-sleep-clock" }, "");
      const subEl = h("div", { class: "ob-sleep-sub" }, "");
      const ring = h("div", { class: "ob-sleep-ring" }, h("div", { class: "ob-sleep-ring-in" }, clockEl, subEl));
      const paint = () => {
        const cur = deps.timer.get();
        const rem = deps.timer.remainingMs();
        clockEl.textContent = cur.mode === "duration" ? formatClock(rem) : cur.mode === "off" ? "—" : "∞";
        subEl.textContent = cur.mode === "off" ? t("sleep_off") : cur.mode === "end_track" ? t("sleep_end_track_active") : cur.mode === "end_queue" ? t("sleep_end_queue_active") : t("sleep_title");
        ring.style.setProperty("--p", cur.mode === "duration" && deps.timer.totalMs() > 0 ? `${Math.min(100, (rem / deps.timer.totalMs()) * 100)}%` : cur.mode === "off" ? "0%" : "100%");
      };
      paint();
      const off = deps.timer.events.on("change", () => { if (!ring.isConnected) { off(); return; } paint(); });

      let custom = 30;
      const customVal = h("span", { class: "ob-sleep-custom-val" }, `${custom} min`);
      const step = (d: number) => { custom = Math.max(1, Math.min(360, custom + d)); customVal.textContent = `${custom} min`; };
      const tile = (label: string, ic: Parameters<typeof icon>[0], fn: () => void, on = false) =>
        h("button", { type: "button", class: `ob-sleep-tile${on ? " is-on" : ""}`, onClick: () => { fn(); renderBody(); } }, icon(ic, { size: 20 }), h("span", null, label));

      contentEl.append(
        h("div", { class: "ob-sleep" },
          h("div", { class: "ob-sleep-hero" }, ring,
            h("div", { class: "ob-sleep-actions" },
              active ? Button(t("cancel"), () => { deps.timer.cancel(); renderBody(); }, { variant: "danger", iconName: "close" }) : h("p", { class: "ob-sleep-hint" }, t("sleep_hint")),
            ),
          ),
          h("div", { class: "ob-sleep-grid" },
            ...[15, 30, 45, 60, 90].map((m) => tile(`${m} min`, "timer", () => deps.timer.startMinutes(m))),
            tile(t("sleep_end_track"), "album", () => deps.timer.startEndOfTrack(), st.mode === "end_track"),
            tile(t("sleep_end_queue"), "queue", () => deps.timer.startEndOfQueue(), st.mode === "end_queue"),
          ),
          h("div", { class: "ob-sleep-custom" },
            h("span", { class: "ob-sleep-custom-lbl" }, t("sleep_custom")),
            h("div", { class: "ob-sleep-stepper" },
              IconButton("minus", "−5", () => step(-5), { size: 16 }),
              customVal,
              IconButton("add", "+5", () => step(5), { size: 16 }),
            ),
            Button(t("apply"), () => { deps.timer.startMinutes(custom); renderBody(); }, { variant: "primary" }),
          ),
        ),
      );
      return;
    }

    if (activeCat === "shortcuts") {
      const conflicts = findConflicts(cfg.shortcuts as unknown as Record<string, string>);
      const section = h("div", { class: "ob-section" });
      for (const k of Object.keys(cfg.shortcuts) as (keyof Shortcuts)[]) {
        const inp = h("input", { type: "text", class: "ob-input", value: cfg.shortcuts[k], style: "width:150px" });
        const save = (v: string) => { u({ shortcuts: { ...deps.store.get().shortcuts, [k]: v } }); renderBody(); };
        inp.addEventListener("change", () => save(inp.value.trim()));
        // Pressing a combination records it; typing the name by hand still works.
        inp.addEventListener("keydown", (e) => {
          if (!(e.ctrlKey || e.altKey || e.metaKey) || ["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return;
          if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^[acvxz]$/i.test(e.key)) return; // editing keys stay editing keys
          const key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key.length === 1 ? e.key.toUpperCase() : e.key;
          e.preventDefault();
          e.stopPropagation();
          save([e.ctrlKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : "", e.metaKey ? "Meta" : "", key].filter(Boolean).join("+"));
        });
        const conf = conflicts.find((x) => x.action === k);
        section.append(h("div", { class: "ob-setting-row" },
          h("div", { class: "ob-setting-info" },
            h("span", { class: "ob-setting-label" }, t(`s_sc_${k}`)),
            conf ? h("span", { style: "font-size:12px;color:var(--ob-warning)" }, conf.with === "spotify" ? t("sc_conflict_spotify") : t("sc_conflict_action", { other: t(`s_sc_${conf.with}`) })) : null,
          ),
          inp,
        ));
      }
      contentEl.append(section);
      return;
    }

    if (activeCat === "privacy" || activeCat === "storage") {
      const recEl = h("span", null, t("loading"));
      contentEl.append(
        h("div", { class: "ob-card", style: "font-size:13px;line-height:1.5" }, t("priv_summary")),
        h("div", { class: "ob-section" },
          renderRow({ cat: "history", label: t("s_historyEnabled"), desc: t("s_historyEnabled_desc"), render: () => Switch(cfg.historyEnabled, t("s_historyEnabled"), (v) => u({ historyEnabled: v })) }),
          h("div", { class: "ob-setting-row" }, h("span", { class: "ob-setting-label" }, t("storage_records")), recEl),
        ),
        h("div", { style: "display:flex;flex-wrap:wrap;gap:8px" },
          Button(t("priv_clear_caches"), () => { deps.platform.clearCaches(); deps.theme.clearCache(); deps.platform.notify(t("priv_caches_cleared")); }, { iconName: "refresh" }),
          Button(t("priv_export_all"), async () => {
            const hist = deps.history.db.supported ? await deps.history.db.query() : [];
            downloadText("obsidian-local-data.json", JSON.stringify({ config: deps.store.get(), history: hist }, null, 2), "application/json");
          }, { iconName: "export" }),
          Button(t("priv_delete_observed"), async () => {
            if (await confirmDialog(t("priv_delete_observed"), t("hist_delete_confirm"), true)) {
              await deps.history.deleteHistory("observed");
              deps.platform.notify(t("hist_deleted"));
              renderBody();
            }
          }, { variant: "danger", iconName: "delete" }),
          Button(t("priv_delete_imported"), async () => {
            if (await confirmDialog(t("priv_delete_imported"), t("hist_delete_confirm"), true)) {
              await deps.history.deleteHistory("imported");
              deps.platform.notify(t("hist_deleted"));
              renderBody();
            }
          }, { variant: "danger", iconName: "delete" }),
        ),
      );
      if (deps.history.db.supported) deps.history.db.count().then((n) => { recEl.textContent = String(n); }).catch(() => { recEl.textContent = t("unavailable"); });
      else recEl.textContent = t("unavailable");
      return;
    }

    if (activeCat === "io") {
      contentEl.append(
        h("div", { style: "display:flex;flex-wrap:wrap;gap:10px" },
          Button(t("io_export_cfg"), () => downloadText("obsidian-config-v7.json", JSON.stringify(deps.store.get(), null, 2), "application/json"), { variant: "primary", iconName: "export" }),
          Button(t("io_import_cfg"), () => {
            const f = h("input", { type: "file", accept: ".json" });
            f.onchange = async () => {
              try {
                const raw = JSON.parse(await (f.files?.[0]?.text() ?? ""));
                deps.store.backup();
                deps.store.replace(validateConfig(raw));
                deps.platform.notify(t("io_imported"));
                renderBody();
              } catch {
                deps.platform.notify(t("io_invalid"), true);
              }
            };
            f.click();
          }, { iconName: "import" }),
          Button(t("settings_reset_all"), async () => {
            if (await confirmDialog(t("settings_reset_all"), t("settings_reset_all_confirm"), true)) {
              deps.store.backup();
              deps.store.replace(validateConfig(DEFAULT_CONFIG));
              deps.platform.notify(t("settings_reset_done"));
              renderBody();
            }
          }, { variant: "danger", iconName: "reset" }),
        ),
      );
      return;
    }

    if (activeCat === "diagnostics") {
      contentEl.append(renderDiagnosticsPanel({ cfg, platform: deps.platform, history: deps.history, theme: deps.theme, profiler: deps.profiler }));
      return;
    }

    if (activeCat === "about") {
      contentEl.append(
        h("div", { class: "ob-card", style: "display:flex;flex-direction:column;gap:8px" },
          h("h2", { style: "margin:0;font-size:22px" }, `${t("app_name")} ${VERSION}`),
          h("span", { class: "ob-badge is-accent", style: "align-self:flex-start" }, RELEASE_NAME),
          h("p", { style: "margin:0;font-weight:600" }, t("about_tagline")),
          h("p", { style: "margin:4px 0;color:var(--ob-subtext);line-height:1.5" }, t("about_desc")),
          h("p", { style: "margin:4px 0;color:var(--ob-subtext);line-height:1.5;font-size:12.5px" }, t("about_disclaimer")),
          h("div", { style: "font-size:12px;color:var(--ob-muted)" }, t("about_licenses")),
        ),
      );
      return;
    }

    const rows = buildRows().filter((r) => r.cat === activeCat);
    if (rows.length) contentEl.append(h("div", { class: "ob-section" }, ...rows.map(renderRow)));
    if (activeCat === "layout") contentEl.append(Button(t("layout_reset"), () => { deps.layout.resetLayout(); deps.platform.notify(t("layout_reset_done")); renderBody(); }, { iconName: "reset" }));
    if (activeCat === "history") contentEl.append(Button(t("nav_history"), deps.openHistory, { variant: "primary", iconName: "history" }));
    if (activeCat === "shuffle") contentEl.append(Button(t("shuffle_preview_title"), deps.openShufflePreview, { variant: "primary", iconName: "smartShuffle" }));
  };

  const ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("settings_title") },
    h("aside", { class: "ob-ws-sidebar" },
      h("div", { class: "ob-ws-brand" }, h("h2", null, t("app_name")), h("span", null, `v${VERSION}`)),
      searchInp,
      modeBar,
      navEl,
    ),
    h("div", { class: "ob-ws-main" },
      h("header", { class: "ob-ws-header" },
        titleEl,
        h("div", { style: "display:flex;align-items:center;gap:8px" }, resetCatBtn, Button(t("close"), deps.onClose, { iconName: "close" })),
      ),
      h("div", { class: "ob-ws-scroll" }, contentEl),
    ),
  );

  host.append(ws);
  renderBody();
  return ws;
}
