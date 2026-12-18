/**
 * Obsidian 5.0.0 Settings Workspace.
 * Full categorized workspace with live search, Material Symbols, custom
 * controls, authentic preset previews, Audio Profiles, Sleep Timer, Privacy
 * Center, Storage, Diagnostics, per-category reset and confirmed global reset.
 */
import { clear, h } from "../core/dom.ts";
import { findConflicts } from "../core/keys.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { BUILTIN_PRESETS, CATEGORY_KEYS, DEFAULT_CONFIG, ENUMS, RELEASE_NAME, VERSION, resetCategory, resolvePreset, sanitizePresetName, validateConfig, validatePreset, type Config, type Shortcuts } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";
import type { ThemeEngine } from "../design-system/theme.ts";
import type { Profiler } from "../performance/profiler.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import { downloadText } from "../analytics/workspace.ts";
import { renderDiagnosticsPanel } from "../diagnostics/view.ts";
import { Button, ColorControl, confirmDialog, IconButton, PresetThumb, Segmented, Select, Slider, Switch } from "../components/ui.ts";

export interface SettingsDeps {
  store: ConfigStore;
  platform: SpotifyPlatform;
  history: HistoryService;
  theme: ThemeEngine;
  profiler: Profiler;
  timer: SleepTimer;
  initialCategory?: string;
  onClose: () => void;
  openAnalytics: () => void;
  openHistory: () => void;
  openShufflePreview: () => void;
}

const CATEGORIES: [string, IconName][] = [
  ["general", "general"],
  ["appearance", "appearance"],
  ["presets", "presets"],
  ["colors", "colors"],
  ["typography", "typography"],
  ["navigation", "navigation"],
  ["library", "library"],
  ["home", "homePage"],
  ["artists", "artist"],
  ["albums", "album"],
  ["playlists", "playlist"],
  ["dock", "dock"],
  ["center", "center"],
  ["cinematic", "cinematic"],
  ["shuffle", "smartShuffle"],
  ["queue", "queue"],
  ["analytics", "stats"],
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

interface SettingRow {
  cat: string;
  label: string;
  desc?: string;
  render: () => HTMLElement;
}

export function mountSettingsWorkspace(host: HTMLElement, deps: SettingsDeps): HTMLElement {
  let activeCat = deps.initialCategory && CATEGORIES.some(([c]) => c === deps.initialCategory) ? deps.initialCategory : "appearance";
  let searchQuery = "";

  const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("settings_search"), "aria-label": t("settings_search") });
  const navEl = h("nav", { class: "ob-ws-nav", "aria-label": t("settings_title") });
  const titleEl = h("h1", null, "");
  const resetCatBtn = Button(t("settings_reset_cat"), () => {
    deps.store.replace(resetCategory(deps.store.get(), activeCat));
    renderBody();
  }, { iconName: "reset" });
  const contentEl = h("div", { class: "ob-ws-container" });

  const navBtns = new Map<string, HTMLButtonElement>();
  for (const [id, ic] of CATEGORIES) {
    const b = h("button", { type: "button", class: "ob-ws-nav-btn", onClick: () => {
      activeCat = id;
      searchQuery = "";
      searchInp.value = "";
      syncNav();
      renderBody();
    } }, icon(ic, { size: 16 }), t(`cat_${id}`));
    navBtns.set(id, b);
    navEl.append(b);
  }

  searchInp.addEventListener("input", () => {
    searchQuery = searchInp.value.trim().toLowerCase();
    renderBody();
  });

  const syncNav = () => {
    for (const [id, b] of navBtns) b.classList.toggle("is-active", id === activeCat && !searchQuery);
  };

  const u = (patch: Partial<Config>) => deps.store.update(patch);

  const buildRows = (): SettingRow[] => {
    const c = deps.store.get();
    const allPresets = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)].map((k) => [k, BUILTIN_PRESETS[k] ? t(`preset_${k}`) : k] as [string, string]);
    const hdrOpts = ENUMS.headerStyle.map((x) => [x, t(`opt_hdr_${x}`)] as [Config["artistHeader"], string]);
    return [
      // General
      { cat: "general", label: t("s_artworkClick"), desc: t("s_artworkClick_desc"), render: () => Select(c.artworkClickAction, [["navigate", t("opt_navigate")], ["cinematic", t("opt_cinematic")], ["center", t("opt_center")]], t("s_artworkClick"), (v) => u({ artworkClickAction: v })) },
      // Appearance
      { cat: "appearance", label: t("s_appearanceMode"), desc: t("s_appearanceMode_desc"), render: () => Select(c.appearanceMode, [["manual", t("opt_manual")], ["daynight", t("opt_daynight")], ["system", t("opt_system")]], t("s_appearanceMode"), (v) => u({ appearanceMode: v })) },
      { cat: "appearance", label: t("s_dayPreset"), render: () => Select(c.dayPreset, allPresets, t("s_dayPreset"), (v) => u({ dayPreset: v })) },
      { cat: "appearance", label: t("s_nightPreset"), render: () => Select(c.nightPreset, allPresets, t("s_nightPreset"), (v) => u({ nightPreset: v })) },
      { cat: "appearance", label: t("s_dayStart"), render: () => Slider(c.dayStartHour, 0, 23, 1, ":00", t("s_dayStart"), (v) => u({ dayStartHour: v })) },
      { cat: "appearance", label: t("s_nightStart"), render: () => Slider(c.nightStartHour, 0, 23, 1, ":00", t("s_nightStart"), (v) => u({ nightStartHour: v })) },
      { cat: "appearance", label: t("s_radius"), desc: t("s_radius_desc"), render: () => Slider(c.radius, 0, 24, 1, "px", t("s_radius"), (v) => u({ radius: v })) },
      { cat: "appearance", label: t("s_borders"), desc: t("s_borders_desc"), render: () => Switch(c.borders, t("s_borders"), (v) => u({ borders: v })) },
      { cat: "appearance", label: t("s_ambientArtwork"), desc: t("s_ambientArtwork_desc"), render: () => Switch(c.ambientArtwork, t("s_ambientArtwork"), (v) => u({ ambientArtwork: v })) },
      // Colors
      { cat: "colors", label: t("s_accentOverride"), desc: t("s_accentOverride_desc"), render: () => ColorControl(c.accentOverride, "#8ab4ff", (v) => u({ accentOverride: v })) },
      { cat: "colors", label: t("s_dynamicAccent"), desc: t("s_dynamicAccent_desc"), render: () => Switch(c.dynamicAccent, t("s_dynamicAccent"), (v) => u({ dynamicAccent: v })) },
      // Typography
      { cat: "typography", label: t("s_typography"), render: () => Select(c.typography, [["system", t("opt_system_font")], ["inter", t("opt_inter")], ["geometric", t("opt_geometric")], ["mono", t("opt_mono")]], t("s_typography"), (v) => u({ typography: v })) },
      { cat: "typography", label: t("s_fontScale"), render: () => Slider(c.fontScale, 85, 125, 5, "%", t("s_fontScale"), (v) => u({ fontScale: v })) },
      // Library
      { cat: "library", label: t("s_density"), render: () => Segmented(c.density, [["compact", t("opt_compact")], ["comfortable", t("opt_comfortable")], ["spacious", t("opt_spacious")]], (v) => u({ density: v })) },
      { cat: "library", label: t("s_libraryMode"), render: () => Segmented(c.libraryMode, [["expanded", t("opt_expanded")], ["compact", t("opt_compact")], ["artwork", t("opt_artwork")]], (v) => u({ libraryMode: v })) },
      { cat: "library", label: t("s_libraryArtwork"), render: () => Slider(c.libraryArtwork, 32, 64, 4, "px", t("s_libraryArtwork"), (v) => u({ libraryArtwork: v })) },
      { cat: "library", label: t("s_sidebarWidth"), render: () => Slider(c.sidebarWidth, 0, 480, 10, "px", t("s_sidebarWidth"), (v) => u({ sidebarWidth: v > 0 && v < 220 ? 220 : v })) },
      { cat: "library", label: t("s_hidePodcasts"), render: () => Switch(c.hidePodcasts, t("s_hidePodcasts"), (v) => u({ hidePodcasts: v })) },
      // Home
      { cat: "home", label: t("s_gridGap"), desc: t("s_gridGap_desc"), render: () => Slider(c.gridGap, 12, 32, 2, "px", t("s_gridGap"), (v) => u({ gridGap: v })) },
      { cat: "home", label: t("s_hideHomeRecs"), desc: t("s_hideHomeRecs_desc"), render: () => Switch(c.hideHomeRecommendations, t("s_hideHomeRecs"), (v) => u({ hideHomeRecommendations: v })) },
      // Artists / Albums / Playlists
      { cat: "artists", label: t("s_artistHeader"), render: () => Select(c.artistHeader, hdrOpts, t("s_artistHeader"), (v) => u({ artistHeader: v })) },
      { cat: "albums", label: t("s_albumHeader"), render: () => Select(c.albumHeader, hdrOpts, t("s_albumHeader"), (v) => u({ albumHeader: v })) },
      { cat: "playlists", label: t("s_playlistHeader"), render: () => Select(c.playlistHeader, hdrOpts, t("s_playlistHeader"), (v) => u({ playlistHeader: v })) },
      { cat: "playlists", label: t("s_playlistLayout"), render: () => Select(c.playlistLayout, [["compact", t("opt_compact")], ["standard", t("opt_standard")], ["expanded", t("opt_expanded")], ["grid", t("opt_grid")]], t("s_playlistLayout"), (v) => u({ playlistLayout: v })) },
      { cat: "playlists", label: t("s_showAlbumCol"), render: () => Switch(c.showAlbumColumn, t("s_showAlbumCol"), (v) => u({ showAlbumColumn: v })) },
      { cat: "playlists", label: t("s_showDateCol"), render: () => Switch(c.showDateAddedColumn, t("s_showDateCol"), (v) => u({ showDateAddedColumn: v })) },
      // Playback Dock
      { cat: "dock", label: t("s_dockEnabled"), desc: t("s_dockEnabled_desc"), render: () => Switch(c.dockEnabled, t("s_dockEnabled"), (v) => u({ dockEnabled: v })) },
      { cat: "dock", label: t("s_dockLayout"), render: () => Select(c.dockLayout, ENUMS.dockLayout.map((l) => [l, t(`dock_layout_${l}`)] as [Config["dockLayout"], string]), t("s_dockLayout"), (v) => u({ dockLayout: v })) },
      { cat: "dock", label: t("s_dockHeight"), render: () => Slider(c.dockHeight, 64, 128, 4, "px", t("s_dockHeight"), (v) => u({ dockHeight: v })) },
      { cat: "dock", label: t("s_dockArtwork"), render: () => Slider(c.dockArtwork, 40, 96, 4, "px", t("s_dockArtwork"), (v) => u({ dockArtwork: v })) },
      { cat: "dock", label: t("s_dockScale"), render: () => Slider(c.dockControlScale, 80, 130, 5, "%", t("s_dockScale"), (v) => u({ dockControlScale: v })) },
      { cat: "dock", label: t("s_dockRadius"), render: () => Slider(c.dockRadius, 0, 28, 2, "px", t("s_dockRadius"), (v) => u({ dockRadius: v })) },
      { cat: "dock", label: t("s_progressStyle"), render: () => Segmented(c.progressStyle, [["line", t("opt_line")], ["thick", t("opt_thick")], ["pill", t("opt_pill")]], (v) => u({ progressStyle: v })) },
      { cat: "dock", label: t("s_timeDisplay"), render: () => Segmented(c.timeDisplay, [["total", t("opt_total")], ["remaining", t("opt_remaining")]], (v) => u({ timeDisplay: v })) },
      { cat: "dock", label: t("s_dockBg"), render: () => Select(c.dockBackground, [["solid", t("opt_solid")], ["elevated", t("opt_elevated")], ["ambient", t("opt_ambient")], ["transparent", t("opt_transparent")]], t("s_dockBg"), (v) => u({ dockBackground: v })) },
      { cat: "dock", label: t("s_dockShowAlbum"), render: () => Switch(c.dockShowAlbum, t("s_dockShowAlbum"), (v) => u({ dockShowAlbum: v })) },
      { cat: "dock", label: t("s_dockShowLyrics"), render: () => Switch(c.dockShowLyrics, t("s_dockShowLyrics"), (v) => u({ dockShowLyrics: v })) },
      { cat: "dock", label: t("s_dockShowQueue"), render: () => Switch(c.dockShowQueue, t("s_dockShowQueue"), (v) => u({ dockShowQueue: v })) },
      { cat: "dock", label: t("s_dockShowConnect"), render: () => Switch(c.dockShowConnect, t("s_dockShowConnect"), (v) => u({ dockShowConnect: v })) },
      { cat: "dock", label: t("s_dockShowCinematic"), render: () => Switch(c.dockShowCinematic, t("s_dockShowCinematic"), (v) => u({ dockShowCinematic: v })) },
      { cat: "dock", label: t("s_dockShowFullscreen"), render: () => Switch(c.dockShowFullscreen, t("s_dockShowFullscreen"), (v) => u({ dockShowFullscreen: v })) },
      // Playback Center
      { cat: "center", label: t("s_centerEnabled"), desc: t("s_centerEnabled_desc"), render: () => Switch(c.centerEnabled, t("s_centerEnabled"), (v) => u({ centerEnabled: v })) },
      { cat: "center", label: t("s_centerWidth"), render: () => Slider(c.centerWidth, 300, 520, 10, "px", t("s_centerWidth"), (v) => u({ centerWidth: v })) },
      { cat: "center", label: t("s_centerDefaultTab"), render: () => Segmented(c.centerDefaultTab, [["now", t("center_tab_now")], ["lyrics", t("center_tab_lyrics")], ["queue", t("center_tab_queue")]], (v) => u({ centerDefaultTab: v })) },
      { cat: "center", label: t("s_centerLyricsSize"), render: () => Slider(c.centerLyricsSize, 14, 32, 1, "px", t("s_centerLyricsSize"), (v) => u({ centerLyricsSize: v })) },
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
      // History & Goals
      { cat: "history", label: t("s_historyEnabled"), desc: t("s_historyEnabled_desc"), render: () => Switch(c.historyEnabled, t("s_historyEnabled"), (v) => u({ historyEnabled: v })) },
      { cat: "history", label: t("s_historyRetention"), render: () => Slider(c.historyRetentionDays, 0, 365, 15, "d", t("s_historyRetention"), (v) => u({ historyRetentionDays: v })) },
      { cat: "analytics", label: t("s_goalsEnabled"), render: () => Switch(c.goalsEnabled, t("s_goalsEnabled"), (v) => u({ goalsEnabled: v })) },
      { cat: "analytics", label: t("s_goalDaily"), render: () => Slider(c.goalDailyMin, 10, 360, 10, "m", t("s_goalDaily"), (v) => u({ goalDailyMin: v })) },
      { cat: "analytics", label: t("s_goalWeekly"), render: () => Slider(c.goalWeeklyMin, 60, 2520, 30, "m", t("s_goalWeekly"), (v) => u({ goalWeeklyMin: v })) },
      // Accessibility
      { cat: "accessibility", label: t("s_textContrast"), render: () => Segmented(c.textContrast, [["soft", t("opt_soft")], ["standard", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ textContrast: v })) },
      { cat: "accessibility", label: t("s_focusRing"), render: () => Segmented(c.focusRing, [["normal", t("opt_standard")], ["high", t("opt_high")]], (v) => u({ focusRing: v })) },
      { cat: "accessibility", label: t("s_scrollbar"), render: () => Segmented(c.scrollbarStyle, [["thin", t("opt_thin")], ["minimal", t("opt_minimal")], ["native", t("opt_native")]], (v) => u({ scrollbarStyle: v })) },
      // Performance
      { cat: "performance", label: t("s_perfMode"), desc: t("s_perfMode_desc"), render: () => Select(c.performanceMode, ENUMS.performanceMode.map((m) => [m, t(`opt_perf_${m}`)] as [Config["performanceMode"], string]), t("s_perfMode"), (v) => u({ performanceMode: v })) },
      { cat: "performance", label: t("s_profiling"), desc: t("s_profiling_desc"), render: () => Switch(c.profiling, t("s_profiling"), (v) => u({ profiling: v })) },
      // Language
      { cat: "language", label: t("s_language"), render: () => Select(c.language, [["auto", t("opt_lang_auto")], ["en-US", t("opt_lang_en")], ["pl-PL", t("opt_lang_pl")]], t("s_language"), (v) => u({ language: v })) },
    ];
  };

  const renderRow = (r: SettingRow) =>
    h("div", { class: "ob-setting-row" },
      h("div", { class: "ob-setting-info" }, h("span", { class: "ob-setting-label" }, r.label), r.desc ? h("span", { class: "ob-setting-desc" }, r.desc) : null),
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
      if (!matches.length) contentEl.append(h("div", { class: "ob-empty" }, t("settings_no_results")));
      else contentEl.append(h("div", { class: "ob-section" }, ...matches.map(renderRow)));
      return;
    }

    titleEl.textContent = t(`cat_${activeCat}`);
    resetCatBtn.style.display = CATEGORY_KEYS[activeCat] ? "" : "none";

    // Specialized categories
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
      const customInp = h("input", { type: "number", class: "ob-input", min: 1, max: 360, value: 30, style: "width:96px" });
      contentEl.append(
        h("div", { class: "ob-card", style: "display:flex;align-items:center;justify-content:space-between" },
          h("strong", null, st.mode === "off" ? t("sleep_off") : st.mode === "end_track" ? t("sleep_end_track_active") : st.mode === "end_queue" ? t("sleep_end_queue_active") : t("sleep_active", { time: `${Math.ceil(deps.timer.remainingMs() / 60_000)} min` })),
          st.mode !== "off" ? Button(t("cancel"), () => { deps.timer.cancel(); renderBody(); }, { variant: "danger" }) : null,
        ),
        h("div", { style: "display:flex;flex-wrap:wrap;gap:8px" },
          ...[15, 30, 45, 60, 90].map((m) => Button(`${m} min`, () => { deps.timer.startMinutes(m); renderBody(); })),
          Button(t("sleep_end_track"), () => { deps.timer.startEndOfTrack(); renderBody(); }, { iconName: "album" }),
          Button(t("sleep_end_queue"), () => { deps.timer.startEndOfQueue(); renderBody(); }, { iconName: "queue" }),
        ),
        h("div", { style: "display:flex;align-items:center;gap:8px" },
          customInp,
          Button(t("apply"), () => { deps.timer.startMinutes(Number(customInp.value) || 30); renderBody(); }, { variant: "primary" }),
        ),
      );
      return;
    }

    if (activeCat === "shortcuts") {
      const conflicts = findConflicts(cfg.shortcuts as unknown as Record<string, string>);
      const section = h("div", { class: "ob-section" });
      for (const k of Object.keys(cfg.shortcuts) as (keyof Shortcuts)[]) {
        const inp = h("input", { type: "text", class: "ob-input", value: cfg.shortcuts[k], style: "width:150px" });
        inp.addEventListener("change", () => {
          u({ shortcuts: { ...deps.store.get().shortcuts, [k]: inp.value.trim() } });
          renderBody();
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
              await deps.history.db.deleteSource("observed");
              deps.history.invalidateSignals();
              deps.platform.notify(t("hist_deleted"));
              renderBody();
            }
          }, { variant: "danger", iconName: "delete" }),
          Button(t("priv_delete_imported"), async () => {
            if (await confirmDialog(t("priv_delete_imported"), t("hist_delete_confirm"), true)) {
              await deps.history.db.deleteSource("imported");
              deps.history.invalidateSignals();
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
          Button(t("io_export_cfg"), () => downloadText("obsidian-config-v6.json", JSON.stringify(deps.store.get(), null, 2), "application/json"), { variant: "primary", iconName: "export" }),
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
          h("p", { style: "margin:4px 0;color:var(--ob-subtext);line-height:1.5" }, t("about_desc")),
          h("div", { style: "font-size:12px;color:var(--ob-muted)" }, t("about_licenses")),
        ),
      );
      return;
    }

    // Standard rows + quick-action launch buttons where relevant
    const rows = buildRows().filter((r) => r.cat === activeCat);
    if (rows.length) contentEl.append(h("div", { class: "ob-section" }, ...rows.map(renderRow)));
    if (activeCat === "analytics") contentEl.append(Button(t("nav_analytics"), deps.openAnalytics, { variant: "primary", iconName: "stats" }));
    if (activeCat === "history") contentEl.append(Button(t("nav_history"), deps.openHistory, { variant: "primary", iconName: "history" }));
    if (activeCat === "shuffle" || activeCat === "queue") contentEl.append(Button(t("shuffle_preview_title"), deps.openShufflePreview, { variant: "primary", iconName: "smartShuffle" }));
  };

  const ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("settings_title") },
    h("aside", { class: "ob-ws-sidebar" },
      h("div", { class: "ob-ws-brand" }, h("h2", null, t("app_name")), h("span", null, `v${VERSION}`)),
      searchInp,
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
