/** Settings: two scopes (Obsidian and Spotify), pages made of titled groups, one search over all of them, reset per section, import and export. Every row writes to the store at once. */
import { clear, h, safeImageUrl } from "../core/dom.ts";
import { artistLine } from "../platform/track.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import { shortcutsEditor } from "./shortcuts.ts";
import { icon } from "../icons/index.ts";
import { Scope } from "../core/lifecycle.ts";
import { fold } from "../pages/model.ts";
import { deviceList } from "../playback/devices.ts";
import type { IconName } from "../icons/map.ts";
import { LOCALE_LABELS, SUPPORTED_LOCALES, t } from "../i18n/index.ts";
import { BUILTIN_PRESETS, CATEGORY_KEYS, LIST_KINDS, PAGE_VIEWS, RADAR_TTLS, SEARCH_SECTIONS, TRACK_COLUMNS, DEFAULT_CONFIG, ENUMS, RELEASE_NAME, VERSION, resetCategory, resolvePreset, sanitizePresetName, validateConfig, validatePreset, type Config } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import { RadarStore } from "../radar/store.ts";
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
import { dockModules, headerEditor, islandsEditor, libraryEditor, profilesEditor, topbarEditor, type StudioDeps } from "./studio.ts";
import { rulesEditor, themeStudio } from "./themeStudio.ts";
import { spotifyExtras, spotifyRows } from "./spotify.ts";
import type { ClientServices } from "../platform/client.ts";
import { cineStudio } from "./cineStudio.ts";
import { cornersEditor, dockEditor, sectionsEditor } from "./editors.ts";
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
  registry: ActionRegistry;
  keys: KeyService;
  client: ClientServices;
  openDownloads: () => void;
  initialCategory?: string;
  onClose: () => void;
  openHistory: () => void;
  openShufflePreview: () => void;
}

/** Pages of the settings and the groups each of them shows, in order. A group is a titled block with its own rows. */
const SECTIONS: [string, string[]][] = [
  ["appearance", ["presets", "colors", "shape", "typography", "daynight", "rules"]],
  ["studio", ["studio"]],
  ["profiles", ["profiles"]],
  ["layout", ["islands", "panels", "sidebar"]],
  ["topbar", ["topbar"]],
  ["library", ["library"]],
  ["lists", ["pages", "lists", "headers"]],
  ["search", ["search"]],
  ["player", ["dock", "sleep", "shuffle", "audio"]],
  ["panel", ["center"]],
  ["video", ["video"]],
  ["radar", ["radar"]],
  ["cinematic", ["cinematic"]],
  ["widgets", ["header", "home", "greeting"]],
  ["insights", ["history", "privacy"]],
  ["connect", ["connect"]],
  ["performance", ["performance", "diagnostics"]],
  ["accessibility", ["accessibility", "language"]],
  ["shortcuts", ["shortcuts"]],
  ["advanced", ["palette", "focus", "io", "about"]],
  ["spAudio", ["spAudio"]],
  ["spPlayback", ["spPlayback"]],
  ["spStorage", ["spStorage"]],
  ["spSocial", ["spSocial"]],
  ["spApp", ["spApp"]],
  ["spAccount", ["spAccount"]],
];
/** The navigation: two scopes, few entries each. An entry with several pages shows them as tabs under its title. */
type SettingsScope = "obsidian" | "spotify";
const NAV: { id: string; icon: IconName; scope: SettingsScope; pages: string[] }[] = [
  { id: "look", icon: "appearance", scope: "obsidian", pages: ["appearance", "studio"] },
  { id: "profiles", icon: "profiles", scope: "obsidian", pages: ["profiles"] },
  { id: "layout", icon: "swap", scope: "obsidian", pages: ["layout", "topbar"] },
  { id: "library", icon: "library", scope: "obsidian", pages: ["library", "lists", "search"] },
  { id: "player", icon: "dock", scope: "obsidian", pages: ["player", "panel", "connect"] },
  { id: "media", icon: "video", scope: "obsidian", pages: ["video", "cinematic"] },
  { id: "radar", icon: "radar", scope: "obsidian", pages: ["radar"] },
  { id: "widgets", icon: "homePage", scope: "obsidian", pages: ["widgets"] },
  { id: "insights", icon: "insights", scope: "obsidian", pages: ["insights"] },
  { id: "shortcuts", icon: "keyboard", scope: "obsidian", pages: ["shortcuts"] },
  { id: "performance", icon: "performance", scope: "obsidian", pages: ["performance"] },
  { id: "advanced", icon: "settings", scope: "obsidian", pages: ["accessibility", "advanced"] },
  { id: "spAudio", icon: "audio", scope: "spotify", pages: ["spAudio"] },
  { id: "spPlayback", icon: "play", scope: "spotify", pages: ["spPlayback"] },
  { id: "spStorage", icon: "offline", scope: "spotify", pages: ["spStorage"] },
  { id: "spSocial", icon: "friends", scope: "spotify", pages: ["spSocial"] },
  { id: "spApp", icon: "settings", scope: "spotify", pages: ["spApp"] },
  { id: "spAccount", icon: "account", scope: "spotify", pages: ["spAccount"] },
];
const SCOPES: [SettingsScope, string][] = [["obsidian", "Obsidian"], ["spotify", "Spotify"]]; // product names, the same in every language
export const SETTINGS_NAV: readonly { scope: string; pages: readonly string[] }[] = NAV;
export const SETTINGS_PAGES: readonly string[] = SECTIONS.map(([id]) => id);
const navOf = (page: string) => NAV.find((n) => n.pages.includes(page))!;
const navLabel = (n: { id: string; pages: string[] }): string => t(n.pages.length > 1 ? `set.nav.${n.id}` : `set.sec.${n.pages[0]}`);
const sectionOf = (id = ""): string => (SECTIONS.find(([s]) => s === id) ?? SECTIONS.find(([, g]) => g.includes(ALIAS[id] ?? id)))?.[0] ?? "appearance";
/** Older names other parts of Obsidian still open the settings with. */
const ALIAS: Record<string, string> = { general: "focus", storage: "privacy", artists: "headers", albums: "headers", playlists: "lists" };

interface SettingRow {
  cat: string;
  label: string;
  desc?: string;
  icon?: IconName;
  /** The control needs the full width below its label. */
  wide?: boolean;
  render: () => HTMLElement;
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

function radarRows(c: Config, store: ConfigStore, save: (p: Partial<Config>) => void): SettingRow[] {
  const r = c.radar;
  const set = (patch: Partial<Config["radar"]>) => save({ radar: { ...store.get().radar, ...patch } });
  const toggle = (k: "enabled" | "entry" | "cache" | "lazy" | "refresh" | "external" | "notifications", desc?: string): SettingRow => ({
    cat: "radar", label: t(`radar.set.${k}`), desc, render: () => Switch(r[k], t(`radar.set.${k}`), (v) => { set({ [k]: v }); if (k === "cache" && !v) new RadarStore(store.storage).clearCache(); }),
  });
  return [
    toggle("enabled", t("radar.set.enabled_desc")), toggle("entry"), toggle("cache", t("radar.set.cache_desc")),
    { cat: "radar", label: t("radar.set.ttl"), render: () => Select(String(r.ttlMin), [...new Set([...RADAR_TTLS, r.ttlMin])].sort((a, b) => a - b).map((n) => [String(n), t("radar.set.minutes", { n })] as [string, string]), t("radar.set.ttl"), (v) => set({ ttlMin: Number(v) })) },
    toggle("lazy", t("radar.set.lazy_desc")), toggle("refresh"), toggle("external", t("radar.set.external_desc")), toggle("notifications", t("radar.set.notifications_desc")),
    { cat: "radar", label: t("radar.set.region"), desc: t("radar.set.region_desc"), render: () => Select(r.region, [["worldwide", t("radar.worldwide")], ["nearby", t("radar.set.nearby")]], t("radar.set.region"), (v) => set({ region: v })) },
  ];
}

/** Ids of the groups, for actions that open one of them. */
export const SETTINGS_GROUPS: readonly string[] = SECTIONS.flatMap(([, g]) => g);

export function mountSettingsWorkspace(host: HTMLElement, deps: SettingsDeps): { el: HTMLElement; dispose(): void } {
  let active = sectionOf(deps.initialCategory);
  let searchQuery = "";
  let views = new Scope("settings");
  let ws: HTMLElement | null = null;

  const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("settings_search"), "aria-label": t("settings_search") });
  const navEl = h("nav", { class: "ob-ws-nav", "aria-label": t("settings_title") });
  const titleEl = h("h1", null, "");
  const resetCatBtn = Button(t("settings_reset_cat"), async () => {
    if (!(await confirmDialog(t("settings_reset_cat"), t("set.resetAsk", { name: t(`set.sec.${active}`) })))) return;
    deps.store.backup();
    deps.store.replace(groupsOf(active).reduce(resetCategory, deps.store.get()));
    renderBody();
  }, { iconName: "reset" });
  const contentEl = h("div", { class: "ob-ws-container" });
  const groupsOf = (id: string): string[] => SECTIONS.find(([s]) => s === id)![1];

  const navBtns = new Map<string, HTMLButtonElement>();
  const open = (id: string, group = "") => {
    active = id;
    searchQuery = searchInp.value = "";
    renderBody();
    const at = group && contentEl.querySelector(`[data-group="${group}"]`);
    if (at) at.scrollIntoView({ block: "start" }); else contentEl.parentElement!.scrollTop = 0;
  };
  /** The page last open in each scope, so switching back does not lose the place. */
  const last: Record<SettingsScope, string> = { obsidian: "appearance", spotify: "spAudio" };
  const scopeEl = h("div", { class: "ob-ws-scopes", role: "tablist", "aria-label": t("settings_title") }, ...SCOPES.map(([id, name]) => h("button", { type: "button", role: "tab", "data-scope": id, onClick: () => open(last[id]) }, name)));
  scopeEl.addEventListener("keydown", (e) => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); open(last[navOf(active).scope === "obsidian" ? "spotify" : "obsidian"]); scopeEl.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(); });
  const tabsEl = h("div", { class: "ob-ws-tabs", role: "tablist" });
  for (const n of NAV) {
    const b = h("button", { type: "button", class: "ob-ws-nav-btn", title: navLabel(n), onClick: () => open(n.pages.includes(active) ? active : n.pages[0]) }, icon(n.icon, { size: 20 }), h("span", null, navLabel(n)));
    navBtns.set(n.id, b);
    navEl.append(b);
  }
  searchInp.addEventListener("input", () => { searchQuery = searchInp.value.trim(); renderBody(); });
  searchInp.addEventListener("keydown", (e) => { if (e.key === "Escape" && searchInp.value) { e.stopPropagation(); open(active); } });
  const syncNav = () => {
    const at = navOf(active);
    last[at.scope] = active;
    for (const n of NAV) {
      const b = navBtns.get(n.id)!, on = n === at && !searchQuery;
      b.hidden = n.scope !== at.scope;
      b.classList.toggle("is-active", on);
      if (on) { b.setAttribute("aria-current", "true"); b.scrollIntoView?.({ block: "nearest" }); } else b.removeAttribute("aria-current");
    }
    for (const b of scopeEl.children as unknown as HTMLElement[]) { const on = b.getAttribute("data-scope") === at.scope && !searchQuery; b.setAttribute("aria-selected", String(on)); b.classList.toggle("is-active", on); }
    tabsEl.hidden = !!searchQuery || at.pages.length < 2;
    const focused = tabsEl.contains(document.activeElement);
    clear(tabsEl);
    if (!tabsEl.hidden) tabsEl.append(...at.pages.map((p) => h("button", { type: "button", role: "tab", class: p === active ? "is-active" : "", "aria-selected": String(p === active), onClick: () => open(p) }, t(`set.sec.${p}`))));
    if (focused) tabsEl.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const studio = active === "studio" && !searchQuery;
    ws?.classList.toggle("is-studio", studio);
    deps.layout.setWide(studio); // the editor also takes the room of the right panel
  };

  const u = (patch: Partial<Config>) => {
    deps.store.update(patch);
    // These settings decide which other rows exist.
    if (["focusTimer", "appearanceMode", "homePersonalization"].some((k) => k in patch)) {
      const label = document.activeElement?.closest?.(".ob-setting-row")?.querySelector(".ob-setting-label")?.textContent;
      renderBody();
      const row = [...contentEl.querySelectorAll(".ob-setting-row")].find((r) => r.querySelector(".ob-setting-label")?.textContent === label);
      row?.querySelector<HTMLElement>("[aria-checked=true], [aria-pressed=true], button, select")?.focus();
    }
  };
  const studio: StudioDeps = { get: () => deps.store.get(), save: u, registry: deps.registry, notify: (m, bad) => deps.platform.notify(m, bad) };
  const us = (patch: Partial<Config["sidebarSection"]>) => deps.store.update({ sidebarSection: { ...deps.store.get().sidebarSection, ...patch } });
  const up = (patch: Partial<Config["homePersonalization"]>) => deps.store.update({ homePersonalization: { ...deps.store.get().homePersonalization, ...patch } });

  const buildRows = (): SettingRow[] => {
    const c = deps.store.get();
    const allPresets = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)].map((k) => [k, BUILTIN_PRESETS[k] ? t(`preset_${k}`) : k] as [string, string]);
    const hdrOpts = ENUMS.headerStyle.map((x) => [x, t(`opt_hdr_${x}`)] as [Config["artistHeader"], string]);
    return [
      { cat: "center", wide: true, label: t("panel.sections"), desc: t("panel.sections_desc"), render: () => sectionsEditor(() => deps.store.get().centerSections, (v) => u({ centerSections: v }), (id) => t(`panel.s.${id}`)) },
      { cat: "center", label: t("panel.nextCount"), render: () => Slider(c.centerNextCount, 1, 10, 1, "", t("panel.nextCount"), (v) => u({ centerNextCount: v })) },
      { cat: "center", label: t("s_centerArtMax"), desc: t("s_centerArtMax_desc"), render: () => Slider(c.centerArtMax, 200, 480, 10, "px", t("s_centerArtMax"), (v) => u({ centerArtMax: v })) },
      // Focus mode
      { cat: "focus", label: t("s_focusHide"), desc: t("s_focusHide_desc"), render: () => Segmented(c.focusHide, [["dim", t("opt_focus_dim")], ["sidebars", t("opt_focus_sidebars")], ["all", t("opt_focus_all")]], (v) => u({ focusHide: v })) },
      { cat: "focus", label: t("s_focusTimer"), desc: t("s_focusTimer_desc"), render: () => Segmented(c.focusTimer, [["free", t("opt_focus_free")], ["pomodoro", "Pomodoro"], ["custom", t("opt_focus_custom")]], (v) => u({ focusTimer: v })) },
      ...(c.focusTimer === "free" ? [] : [
        { cat: "focus", label: t("s_focusLength"), render: () => Slider(c.focusLength, 5, 180, 5, " min", t("s_focusLength"), (v) => u({ focusLength: v })) },
        ...(c.focusTimer === "pomodoro" ? [{ cat: "focus", label: t("s_focusBreak"), render: () => Slider(c.focusBreak, 1, 30, 1, " min", t("s_focusBreak"), (v) => u({ focusBreak: v })) }] : []),
      ]),
      { cat: "focus", label: t("s_focusDim"), render: () => Slider(c.focusDim, 0.02, 0.6, 0.02, "", t("s_focusDim"), (v) => u({ focusDim: v })) },
      // Layout & Sidebars
      // Obsidian section in the library sidebar
      { cat: "sidebar", label: t("set.sb.enabled"), desc: t("set.sb.enabled_desc"), render: () => Switch(c.sidebarSection.enabled, t("set.sb.enabled"), (v) => us({ enabled: v })) },
      ...(([["home", "homePage", "sb.home"], ["insights", "insights", "sb.insights"], ["history", "history", "sb.history"], ["shuffle", "smartShuffle", "sb.shuffle"], ["settings", "settings", "sb.settings"], ["customize", "edit", "sb.customize"]]) as [keyof Config["sidebarSection"], IconName, string][]).map(([k, ic, lk]): SettingRow => ({ cat: "sidebar", label: t(lk), icon: ic, render: () => Switch(c.sidebarSection[k] as boolean, t(lk), (v) => us({ [k]: v } as Partial<Config["sidebarSection"]>)) })),
      { cat: "sidebar", label: t("set.sb.stats"), desc: t("set.sb.stats_desc"), render: () => Switch(c.sidebarSection.stats, t("set.sb.stats"), (v) => us({ stats: v })) },
      { cat: "sidebar", label: t("set.sb.streak"), render: () => Switch(c.sidebarSection.streak, t("set.sb.streak"), (v) => us({ streak: v })) },
      ...spotifyRows({ client: deps.client, platform: deps.platform, openDownloads: deps.openDownloads }),
      { cat: "studio", label: t("set.sec.studio"), desc: t("ts.desc"), render: () => Button(t("menu.open"), () => open("studio"), { iconName: "colors" }) },
      { cat: "rules", wide: true, label: t("set.grp.rules"), render: () => rulesEditor({ get: () => deps.store.get(), save: u }) },
      { cat: "profiles", wide: true, label: t("set.sec.profiles"), render: () => profilesEditor(studio) },
      { cat: "islands", wide: true, label: t("set.grp.islands"), desc: t("isl.desc"), render: () => islandsEditor(studio) },
      { cat: "topbar", wide: true, label: t("set.sec.topbar"), render: () => topbarEditor(studio) },
      { cat: "header", wide: true, label: t("set.grp.header"), render: () => headerEditor(studio) },
      { cat: "library", wide: true, label: t("libc.title"), render: () => libraryEditor(studio) },
      { cat: "palette", label: t("pal.preview"), desc: t("pal.preview_desc"), render: () => Switch(c.palettePreview, t("pal.preview"), (v) => u({ palettePreview: v })) },
      ...(["panel", "auto", "openCinematic"] as const).map((k) => ({ cat: "video", label: t(`vid.${k}`), desc: t(`vid.${k}_desc`), render: () => Switch(c.video[k], t(`vid.${k}`), (v: boolean) => u({ video: { ...deps.store.get().video, [k]: v } })) })),
      { cat: "video", label: t("vid.fit"), render: () => Segmented(c.video.fit, [["contain", t("vid.contain")], ["cover", t("vid.cover")]], (v) => u({ video: { ...deps.store.get().video, fit: v } })) },
      { cat: "dock", wide: true, label: t("dock.modules"), desc: t("dock.modules_desc"), render: () => dockModules(studio) },
      { cat: "panels", label: t("layout_swap"), desc: t("layout_swap_desc"), render: () => Switch(c.sidebarSwap, t("layout_swap"), (v) => u({ sidebarSwap: v })) },
      { cat: "panels", label: t("set.hideLeft"), render: () => Switch(c.leftCollapsed, t("set.hideLeft"), (v) => u({ leftCollapsed: v })) },
      { cat: "panels", label: t("set.hideRight"), render: () => Switch(c.rightCollapsed, t("set.hideRight"), (v) => u({ rightCollapsed: v })) },
      { cat: "panels", label: t("layout_left_width"), render: () => Slider(c.leftWidth, c.lib.min, c.lib.max, 10, "px", t("layout_left_width"), (v) => u({ leftWidth: v })) },
      { cat: "panels", label: t("layout_right_width"), render: () => Slider(c.rightWidth, 280, 640, 10, "px", t("layout_right_width"), (v) => u({ rightWidth: v })) },
      { cat: "panels", label: t("layout_fullh"), desc: t("layout_fullh_desc"), render: () => Select(c.sidebarFullHeight, [["none", t("opt_fullh_none")], ["left", t("opt_fullh_left")], ["right", t("opt_fullh_right")], ["both", t("opt_fullh_both")]], t("layout_fullh"), (v) => u({ sidebarFullHeight: v })) },
      // General
      { cat: "dock", label: t("s_artworkClick"), desc: t("s_artworkClick_desc"), render: () => Select(c.artworkClickAction, [["navigate", t("opt_navigate")], ["cinematic", t("opt_cinematic")], ["center", t("opt_center")]], t("s_artworkClick"), (v) => u({ artworkClickAction: v })) },
      // Appearance
      { cat: "daynight", label: t("s_appearanceMode"), desc: t("s_appearanceMode_desc"), render: () => Select(c.appearanceMode, [["manual", t("opt_manual")], ["daynight", t("opt_daynight")], ["system", t("opt_system")]], t("s_appearanceMode"), (v) => u({ appearanceMode: v })) },
      { cat: "daynight", label: t("s_dayPreset"), render: () => Select(c.dayPreset, allPresets, t("s_dayPreset"), (v) => u({ dayPreset: v })) },
      { cat: "daynight", label: t("s_nightPreset"), render: () => Select(c.nightPreset, allPresets, t("s_nightPreset"), (v) => u({ nightPreset: v })) },
      { cat: "daynight", label: t("s_dayStart"), render: () => Slider(c.dayStartHour, 0, 23, 1, ":00", t("s_dayStart"), (v) => u({ dayStartHour: v })) },
      { cat: "daynight", label: t("s_nightStart"), render: () => Slider(c.nightStartHour, 0, 23, 1, ":00", t("s_nightStart"), (v) => u({ nightStartHour: v })) },
      { cat: "shape", wide: true, label: t("s_radius"), desc: t("s_radius_desc"), render: () => cornersEditor({ get: () => deps.store.get(), save: u }) },
      { cat: "shape", label: t("s_panelGap"), desc: t("s_panelGap_desc"), render: () => Slider(c.panelGap, 0, 16, 1, "px", t("s_panelGap"), (v) => u({ panelGap: v })) },
      { cat: "shape", label: t("s_borders"), desc: t("s_borders_desc"), render: () => Switch(c.borders, t("s_borders"), (v) => u({ borders: v })) },
      { cat: "colors", label: t("s_ambientArtwork"), desc: t("s_ambientArtwork_desc"), render: () => Switch(c.ambientArtwork, t("s_ambientArtwork"), (v) => u({ ambientArtwork: v })) },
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
      { cat: "library", label: t("set.lib.own"), desc: t("set.lib.own_desc"), render: () => Switch(c.libraryOwn, t("set.lib.own"), (v) => u({ libraryOwn: v })) },
      { cat: "library", label: t("set.lib.rail"), render: () => Switch(c.libraryRail, t("set.lib.rail"), (v) => u({ libraryRail: v })) },
      { cat: "library", label: t("cfg.sort"), render: () => Select(c.librarySort, ENUMS.librarySort.map((x) => [x, t(`lib.sort.${x}`)] as [Config["librarySort"], string]), t("cfg.sort"), (v) => u({ librarySort: v })) },
      // Pages and track lists
      ...PAGE_VIEWS.map((k): SettingRow => ({ cat: "pages", label: t(`set.page.${k}`), desc: k === "playlist" ? t("set.page.desc") : undefined, render: () => Switch(c.pageViews[k], t(`set.page.${k}`), (v) => u({ pageViews: { ...deps.store.get().pageViews, [k]: v } })) })),
      ...LIST_KINDS.map((k): SettingRow => ({ cat: "lists", label: t(`set.list.${k}`), render: () => Select(c.listLayouts[k], ENUMS.listLayout.map((x) => [x, t(`layout.${x}`)] as [Config["listLayouts"]["playlist"], string]), t(`set.list.${k}`), (v) => u({ listLayouts: { ...deps.store.get().listLayouts, [k]: v } })) })),
      { cat: "lists", label: t("page.density"), render: () => Segmented(c.listDensity, [["dense", t("page.dense")], ["normal", t("page.normal")], ["roomy", t("page.roomy")]], (v) => u({ listDensity: v })) },
      { cat: "lists", wide: true, label: t("page.columns"), desc: t("page.columnsHint"), render: () => h("div", { class: "ob-checks" }, ...TRACK_COLUMNS.map((k) => {
        const b = h("button", { type: "button", class: `ob-check${c.listColumns[k] ? " is-on" : ""}`, "aria-pressed": String(c.listColumns[k]), onClick: () => {
          const on = !deps.store.get().listColumns[k];
          u({ listColumns: { ...deps.store.get().listColumns, [k]: on } });
          b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on));
        } }, t(k === "plays" || k === "lastPlayed" ? `set.col.${k}` : `col.${k}`));
        return b;
      })) },
      // Search
      { cat: "search", label: t("set.search.own"), desc: t("set.search.own_desc"), render: () => Switch(c.searchOwn, t("set.search.own"), (v) => u({ searchOwn: v })) },
      { cat: "search", label: t("set.search.layout"), render: () => Segmented(c.searchLayout, [["cards", t("cfg.view.covers")], ["list", t("cfg.view.list")]], (v) => u({ searchLayout: v })) },
      { cat: "search", wide: true, label: t("find.sections"), desc: t("set.search.sections_desc"), render: () => {
        const on = () => deps.store.get().searchSections;
        return sectionsEditor(() => [...on(), ...SEARCH_SECTIONS.filter((k) => !on().includes(k))].map((id) => ({ id, on: on().includes(id) })), (v) => u({ searchSections: v.filter((x) => x.on).map((x) => x.id) }), (id) => t(`find.kind.${id}`));
      } },
      { cat: "library", label: t("s_density"), render: () => Segmented(c.density, [["compact", t("opt_compact")], ["comfortable", t("opt_comfortable")], ["spacious", t("opt_spacious")]], (v) => u({ density: v })) },
      { cat: "library", label: t("s_libraryMode"), render: () => Segmented(c.libraryMode, [["expanded", t("opt_expanded")], ["compact", t("opt_compact")], ["artwork", t("opt_artwork")]], (v) => u({ libraryMode: v })) },
      { cat: "library", label: t("s_libraryArtwork"), render: () => Slider(c.libraryArtwork, 28, 96, 4, "px", t("s_libraryArtwork"), (v) => u({ libraryArtwork: v })) },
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
            { cat: "greeting", label: t("home.pers.dynamicGreetings"), desc: t("home.pers.dynamicGreetings_desc"), render: () => Switch(c.homePersonalization.dynamicGreetings, t("home.pers.dynamicGreetings"), (v) => up({ dynamicGreetings: v })) },
      { cat: "greeting", label: t("home.pers.greetingStyle"), render: () => Segmented(c.homePersonalization.greetingStyle, [["minimal", t("home.pers.style.minimal")], ["friendly", t("home.pers.style.friendly")], ["expressive", t("home.pers.style.expressive")], ["custom", t("home.pers.style.custom")]], (v) => up({ greetingStyle: v })) },
      { cat: "greeting", label: t("home.pers.customGreeting"), desc: t("home.pers.customGreeting_desc"), render: () => TextField(c.homePersonalization.customGreeting, "{greeting}, {name}", (v) => up({ customGreeting: v })) },
      { cat: "greeting", label: t("home.pers.displayName"), desc: t("home.pers.displayName_desc"), render: () => TextField(c.homePersonalization.displayName, "", (v) => up({ displayName: v })) },
      { cat: "greeting", label: t("home.pers.contextMessages"), desc: t("home.pers.contextMessages_desc"), render: () => Switch(c.homePersonalization.contextMessages, t("home.pers.contextMessages"), (v) => up({ contextMessages: v })) },
      { cat: "greeting", label: t("home.pers.statsInGreeting"), desc: t("home.pers.statsInGreeting_desc"), render: () => Switch(c.homePersonalization.statsInGreeting, t("home.pers.statsInGreeting"), (v) => up({ statsInGreeting: v })) },
      { cat: "greeting", label: t("home.pers.seasonal"), desc: t("home.pers.seasonal_desc"), render: () => Switch(c.homePersonalization.seasonal, t("home.pers.seasonal"), (v) => up({ seasonal: v })) },
      { cat: "greeting", label: t("home.pers.holidays"), desc: t("home.pers.holidays_desc"), render: () => Switch(c.homePersonalization.holidays, t("home.pers.holidays"), (v) => up({ holidays: v })) },
      { cat: "greeting", label: t("home.pers.atmosphere"), desc: t("home.pers.atmosphere_desc"), render: () => Switch(c.homePersonalization.atmosphere, t("home.pers.atmosphere"), (v) => up({ atmosphere: v })) },
      { cat: "greeting", label: t("home.pers.contextRecs"), desc: t("home.pers.contextRecs_desc"), render: () => Switch(c.homePersonalization.contextRecs, t("home.pers.contextRecs"), (v) => up({ contextRecs: v })) },
      { cat: "greeting", label: t("home.pers.preview"), render: () => greetingPreview(c.homePersonalization) },
      { cat: "home", label: t("s_borders"), render: () => Segmented(c.dashboardBorders, [["subtle", t("home.border.subtle")], ["none", t("home.border.none")], ["prominent", t("home.border.prominent")]], (v) => u({ dashboardBorders: v })) },
      { cat: "greeting", label: t("home.set.greeting"), render: () => Switch(c.dashboardHeader.showGreeting, t("home.set.greeting"), (v) => u({ dashboardHeader: { ...c.dashboardHeader, showGreeting: v } })) },
      // Artists / Albums / Playlists
      { cat: "headers", label: t("s_artistHeader"), render: () => Select(c.artistHeader, hdrOpts, t("s_artistHeader"), (v) => u({ artistHeader: v })) },
      { cat: "headers", label: t("s_albumHeader"), render: () => Select(c.albumHeader, hdrOpts, t("s_albumHeader"), (v) => u({ albumHeader: v })) },
      { cat: "headers", label: t("s_playlistHeader"), render: () => Select(c.playlistHeader, hdrOpts, t("s_playlistHeader"), (v) => u({ playlistHeader: v })) },
      // Playback Dock
      { cat: "dock", label: t("s_dockEnabled"), desc: t("s_dockEnabled_desc"), render: () => Switch(c.dockEnabled, t("s_dockEnabled"), (v) => u({ dockEnabled: v })) },
      { cat: "dock", wide: true, label: t("dock.editor"), desc: t("dock.editor_desc"), render: () => dockEditor({ get: () => deps.store.get(), save: u }) },
      { cat: "dock", label: t("s_timeDisplay"), render: () => Segmented(c.timeDisplay, [["total", t("opt_total")], ["remaining", t("opt_remaining")]], (v) => u({ timeDisplay: v })) },
      // Playback Center
      { cat: "center", label: t("s_centerEnabled"), desc: t("s_centerEnabled_desc"), render: () => Switch(c.centerEnabled, t("s_centerEnabled"), (v) => u({ centerEnabled: v })) },
      { cat: "center", label: t("s_centerDefaultTab"), render: () => Segmented(c.centerDefaultTab, [["now", t("center_tab_now")], ["lyrics", t("center_tab_lyrics")], ["queue", t("center_tab_queue")]], (v) => u({ centerDefaultTab: v })) },
      { cat: "center", label: t("s_centerLyricsSize"), render: () => Slider(c.centerLyricsSize, 14, 30, 1, "px", t("s_centerLyricsSize"), (v) => u({ centerLyricsSize: v })) },
      // Cinematic
      { cat: "cinematic", label: t("cine.scenes"), wide: true, render: () => cineStudio({ get: () => deps.store.get(), save: u, now: () => { const x = deps.platform.snapshot().track; return { image: safeImageUrl(x?.image), title: x?.title ?? "", artist: x ? artistLine(x) : "" }; } }).el },
      { cat: "cinematic", label: t("s_cineOffset"), render: () => Slider(c.cinematicOffsetMs, -3000, 3000, 100, "ms", t("s_cineOffset"), (v) => u({ cinematicOffsetMs: v })) },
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
      { cat: "history", label: t("set.ins.period"), render: () => Select(c.insightsDefaultPeriod, (["today", "7d", "30d", "90d", "thisMonth", "thisYear", "all"] as const).map((x) => [x, t(`ins.r.${x}`)] as [Config["insightsDefaultPeriod"], string]), t("set.ins.period"), (v) => u({ insightsDefaultPeriod: v })) },
      { cat: "history", label: t("s_historyRetention"), render: () => Slider(c.historyRetentionDays, 0, 365, 15, "d", t("s_historyRetention"), (v) => u({ historyRetentionDays: v })) },
      // Accessibility
      { cat: "accessibility", label: t("s_textContrast"), render: () => Segmented(c.textContrast, [["soft", t("opt_soft")], ["standard", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ textContrast: v })) },
      { cat: "accessibility", label: t("s_focusRing"), render: () => Segmented(c.focusRing, [["normal", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ focusRing: v })) },
      { cat: "accessibility", label: t("s_scrollbar"), render: () => Segmented(c.scrollbarStyle, [["thin", t("opt_thin")], ["minimal", t("opt_minimal")], ["native", t("opt_native")]], (v) => u({ scrollbarStyle: v })) },
      // Performance
      ...radarRows(c, deps.store, u),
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
    h("div", { class: `ob-setting-row${r.wide ? " is-wide" : ""}` },
      // the heading above already says it
      r.wide && !searchQuery && !r.desc && r.label === groupTitle(r.cat) ? null : h("div", { class: "ob-setting-info" }, r.wide && !searchQuery && r.label === groupTitle(r.cat) ? null : h("span", { class: "ob-setting-label" }, r.icon ? icon(r.icon, { size: 16 }) : null, r.label), r.desc ? h("span", { class: "ob-setting-desc" }, r.desc) : null),
      r.render(),
    );

  const groupTitle = (g: string) => t(`set.grp.${g}`);

  const renderBody = () => {
    clear(contentEl);
    views.dispose();
    views = new Scope("settings");
    syncNav();
    if (searchQuery) {
      titleEl.textContent = `${t("search")}: “${searchQuery}”`;
      resetCatBtn.hidden = true;
      const words = fold(searchQuery).split(/\s+/).filter(Boolean), all = buildRows();
      let hits = 0;
      for (const nav of NAV) for (const id of nav.pages) for (const g of groupsOf(id)) {
        const scope = SCOPES.find(([x]) => x === nav.scope)![1], place = `${scope} ${navLabel(nav)} ${t(`set.sec.${id}`)} ${groupTitle(g)}`, named = words.every((w) => fold(place).includes(w));
        const rows = all.filter((r) => r.cat === g && words.every((w) => fold(`${r.label} ${r.desc ?? ""} ${place}`).includes(w)));
        if (!rows.length && !named) continue;
        hits += Math.max(1, rows.length);
        contentEl.append(h("section", { class: "ob-set-group" }, h("button", { type: "button", class: "ob-set-place", onClick: () => open(id, g) }, icon(nav.icon, { size: 16 }), h("small", null, scope), t(`set.sec.${id}`), groupsOf(id).length > 1 ? ` · ${groupTitle(g)}` : "", icon("chevronRight", { size: 16 })), h("div", { class: "ob-section" }, ...rows.map(renderRow))));
      }
      if (!hits) contentEl.append(h("div", { class: "ob-empty" }, t("settings_no_results")));
      return;
    }
    const groups = groupsOf(active);
    titleEl.textContent = navLabel(navOf(active));
    resetCatBtn.hidden = !groups.some((g) => CATEGORY_KEYS[g]);
    for (const g of groups) {
      const box = h("section", { class: "ob-set-group", "data-group": g }, groups.length > 1 ? h("h2", null, groupTitle(g)) : null);
      contentEl.append(box);
      renderGroup(g, box);
    }
  };

  const renderGroup = (g: string, out: HTMLElement) => {
    const cfg = deps.store.get();
    if (g === "studio") {
      // not u(): that draws the page again under the pointer
      out.append(themeStudio({ get: () => deps.store.get(), save: (p) => deps.store.update(p), theme: deps.theme, notify: (m, bad) => deps.platform.notify(m, bad), cover: () => deps.platform.snapshot().track?.image ?? "" }));
      return;
    }

    if (g === "presets") {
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
                let n = 2;
                const base = sanitizePresetName(isCustom ? name : t(`preset_${name}`)) || "Preset", taken = (x: string) => !!(BUILTIN_PRESETS[x] || deps.store.get().customPresets[x]);
                let safe = isCustom ? `${base} ${n}` : base;
                while (taken(safe)) safe = `${base} ${n++}`;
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
      out.append(ioBar, grid);
      return;
    }

    if (g.startsWith("sp")) spotifyExtras({ client: deps.client, platform: deps.platform, openDownloads: deps.openDownloads }, g, out);
    if (g === "audio") {
      const nameInp = h("input", { type: "text", class: "ob-input", placeholder: t("audio_name_placeholder"), style: "flex:1" });
      const saveBtn = Button(t("audio_save_current"), () => {
        const name = nameInp.value.trim().slice(0, 40);
        if (!name) return;
        const vol = deps.platform.snapshot().volume;
        const list = [...deps.store.get().audioProfiles.filter((x) => x.name !== name), { name, volume: Math.round(vol * 100) / 100 }];
        u({ audioProfiles: list });
        renderBody();
      }, { variant: "primary", iconName: "add" });
      out.append(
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

    if (g === "sleep") {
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

      out.append(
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

    if (g === "shortcuts") {
      out.append(shortcutsEditor({ registry: deps.registry, keys: deps.keys, get: () => deps.store.get(), save: (p) => { deps.store.update(p); }, notify: (m, bad) => deps.platform.notify(m, bad) }));
      return;
    }

    if (g === "privacy") {
      const recEl = h("span", null, t("loading"));
      out.append(
        h("div", { class: "ob-card", style: "font-size:13px;line-height:1.5" }, t("priv_summary")),
        h("div", { class: "ob-section" },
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

    if (g === "connect") {
      const devices = deps.platform.devices;
      out.append(h("p", { class: "ob-set-note" }, t("set.connect.note")), deviceList(devices, views));
      return;
    }

    if (g === "io") {
      out.append(
        h("div", { style: "display:flex;flex-wrap:wrap;gap:10px" },
          Button(t("io_export_cfg"), () => downloadText("obsidian-settings.json", JSON.stringify(deps.store.get(), null, 2), "application/json"), { variant: "primary", iconName: "export" }),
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

    if (g === "diagnostics") {
      out.append(renderDiagnosticsPanel({ cfg, platform: deps.platform, history: deps.history, theme: deps.theme, profiler: deps.profiler }));
      return;
    }

    if (g === "about") {
      out.append(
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

    const rows = buildRows().filter((r) => r.cat === g);
    if (rows.length) out.append(h("div", { class: "ob-section" }, ...rows.map(renderRow)));
    if (g === "panels") out.append(Button(t("layout_reset"), () => { deps.layout.resetLayout(); deps.platform.notify(t("layout_reset_done")); renderBody(); }, { iconName: "reset" }));
    if (g === "history") out.append(Button(t("nav_history"), deps.openHistory, { variant: "primary", iconName: "history" }));
    if (g === "shuffle") out.append(Button(t("shuffle_preview_title"), deps.openShufflePreview, { variant: "primary", iconName: "smartShuffle" }));
  };

  ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("settings_title") },
    h("aside", { class: "ob-ws-sidebar" },
      h("div", { class: "ob-ws-brand" }, h("h2", null, t("app_name")), h("span", null, `v${VERSION}`)),
      searchInp,
      scopeEl,
      navEl,
    ),
    h("div", { class: "ob-ws-main" },
      h("header", { class: "ob-ws-header" },
        titleEl,
        h("div", { style: "display:flex;align-items:center;gap:8px" }, resetCatBtn, Button(t("close"), deps.onClose, { iconName: "close" })),
        tabsEl,
      ),
      h("div", { class: "ob-ws-scroll" }, contentEl),
    ),
  );

  host.append(ws);
  renderBody();
  return { el: ws!, dispose: () => { views.dispose(); deps.layout.setWide(false); } };
}
