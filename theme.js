/* ==========================================================================
   Obsidian 4.0.0 — Desktop Reimagined
   Spicetify 2.46.7 | Modular Architecture | Zero External Dependencies
   ========================================================================== */

(function Obsidian4Runtime() {
  "use strict";

  const VERSION = "4.0.0";
  const RELEASE_NAME = "Desktop Reimagined";
  const SCHEMA_VERSION = 5;
  const STORAGE_KEY = "obsidian:config:v5";
  const LEGACY_KEYS = ["obsidian:config:v4", "obsidian:config:v3"];
  const MAX_COLOR_CACHE = 100;

  if (typeof window !== "undefined" && window.__OBSIDIAN_RUNTIME__) {
    if (typeof window.__OBSIDIAN_RUNTIME__.cleanup === "function") {
      window.__OBSIDIAN_RUNTIME__.cleanup();
    }
  }

  /* ------------------------------------------------------------------------
     Module 1: Static SVG Icon Library (No Emoji / No Unsafe HTML)
     ------------------------------------------------------------------------ */
  const ICONS = {
    settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    tv: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 18v3"/></svg>',
    command: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/></svg>',
    prev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>',
    next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    fullscreen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>',
    volume: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
  };

  /* ------------------------------------------------------------------------
     Module 2: Localization (en-US & Natural pl-PL)
     ------------------------------------------------------------------------ */
  const TRANSLATIONS = {
    "en-US": {
      app_name: "Obsidian",
      release_name: "Desktop Reimagined",
      settings_title: "Obsidian Settings",
      settings_search: "Search settings...",
      settings_no_results: "No settings match your query.",
      close: "Close",
      cancel: "Cancel",
      confirm: "Confirm",

      cat_general: "General",
      cat_appearance: "Appearance",
      cat_presets: "Presets",
      cat_navigation: "Navigation",
      cat_library: "Library",
      cat_playbackCenter: "Playback Center",
      cat_playbackDock: "Playback Dock",
      cat_cinematic: "Cinematic Experience",
      cat_typography: "Typography",
      cat_accessibility: "Accessibility",
      cat_performance: "Performance",
      cat_shortcuts: "Keyboard Shortcuts",
      cat_language: "Language",
      cat_backup: "Backup & Restore",
      cat_about: "About Obsidian",

      preset_Obsidian_label: "Obsidian",
      preset_Obsidian_desc: "Near-black OLED canvas with ice-blue",
      preset_AMOLED_label: "AMOLED",
      preset_AMOLED_desc: "Pure #000000 black with crisp ice-blue",
      preset_TokyoNight_label: "Tokyo Night",
      preset_TokyoNight_desc: "Deep navy canvas with soft lavender",
      preset_Midnight_label: "Midnight",
      preset_Midnight_desc: "Deep ocean blue with electric sky",
      preset_Arctic_label: "Arctic",
      preset_Arctic_desc: "Cool graphite slate with crisp cyan",
      preset_Graphite_label: "Graphite",
      preset_Graphite_desc: "Neutral monochrome with silver",
      preset_Aurora_label: "Aurora",
      preset_Aurora_desc: "Restrained violet and deep indigo",
      preset_Dynamic_label: "Dynamic",
      preset_Dynamic_desc: "Artwork-inspired adaptive accents",

      lbl_artworkClick: "Dock Artwork Click Action",
      desc_artworkClick: "Action performed when clicking the album cover in the playback dock",
      opt_navigate: "Open Album / Context",
      opt_cinematic: "Open Cinematic Experience",
      opt_fullscreen: "Toggle Native Fullscreen",
      lbl_autoDayNight: "Automatic Day / Night Presets",
      desc_autoDayNight: "Switch presets automatically based on time of day",
      lbl_dayPreset: "Daytime Preset",
      desc_dayPreset: "Preset applied during daytime hours",
      lbl_nightPreset: "Nighttime Preset",
      desc_nightPreset: "Preset applied during nighttime hours",

      lbl_accentColor: "Accent Color",
      desc_accentColor: "Primary highlight color for controls and active states",
      lbl_backgroundColor: "Background Color",
      desc_backgroundColor: "Base canvas color of the application",
      lbl_surfaceBrightness: "Surface Brightness",
      desc_surfaceBrightness: "Adjust tonal elevation of panels and cards",
      lbl_borderRadius: "Border Radius",
      desc_borderRadius: "Corner roundness for panels and cards",
      lbl_panelSpacing: "Panel Spacing",
      desc_panelSpacing: "Gap between major layout panels",
      lbl_gridGap: "Card Grid Spacing",
      desc_gridGap: "Horizontal and vertical spacing between cards",
      lbl_headerStyle: "Playlist & Album Headers",
      desc_headerStyle: "Visual treatment for entity header gradients",
      opt_native: "Native Gradient",
      opt_muted: "Muted Gradient",
      opt_dark: "Pure Dark",
      lbl_glassEffects: "Subtle Glassmorphism",
      desc_glassEffects: "Restrained blur on playback dock and top bar",
      lbl_glowIntensity: "Accent Glow Intensity",
      desc_glowIntensity: "Subtle glow around primary playback controls",

      lbl_cmdPaletteEnabled: "Enable Command Palette (Ctrl+K)",
      desc_cmdPaletteEnabled: "Quick keyboard access to settings, presets, layouts and playback",
      open_cmd_palette: "Open Command Palette",
      cmd_placeholder: "Type a command, preset, or destination...",
      cmd_empty: "No matching commands.",
      cmd_cat_settings: "Settings",
      cmd_cat_preset: "Preset",
      cmd_cat_layout: "Layout",
      cmd_cat_nav: "Navigation",
      cmd_cat_playback: "Playback",

      lbl_density: "Library & Tracklist Density",
      desc_density: "Row spacing and library artwork sizing",
      opt_compact: "Compact",
      opt_comfortable: "Comfortable",
      opt_spacious: "Spacious",
      lbl_sidebarStyle: "Sidebar Surface Style",
      desc_sidebarStyle: "Visual appearance of the left navigation sidebar",
      opt_layered: "Layered",
      opt_flat: "Flat",
      opt_minimal: "Minimal",
      lbl_sidebarWidth: "Left Sidebar Width",
      desc_sidebarWidth: "Fixed width in pixels (0 = native drag-to-resize)",
      lbl_hidePodcasts: "Hide Podcasts & Audiobooks",
      desc_hidePodcasts: "Hide identifiable podcast and audiobook entries where supported",

      lbl_rightSidebarWidth: "Right Sidebar Width",
      desc_rightSidebarWidth: "Fixed width in pixels (0 = native drag-to-resize)",
      lbl_npvAbout: "Show Artist Bio",
      desc_npvAbout: "Display About the Artist cards in Now Playing",
      lbl_npvCredits: "Show Track Credits",
      desc_npvCredits: "Display songwriter and producer credits in Now Playing",
      lbl_npvRelated: "Show Related Videos & Merch",
      desc_npvRelated: "Display concerts, merch and related videos in Now Playing",
      lbl_pcLyricsSize: "Sidebar Lyrics Size",
      desc_pcLyricsSize: "Font size for synchronized lyrics inside the Playback Center",
      pc_tab_now: "Now Playing",
      pc_tab_lyrics: "Lyrics",
      pc_tab_queue: "Queue",
      pc_expand: "Expand to Cinematic Mode",

      lbl_playerLayout: "Playback Dock Layout",
      desc_playerLayout: "Choose between Floating, Integrated, Compact, or Expanded dock",
      opt_floating: "Floating Dock",
      opt_integrated: "Integrated Dock",
      opt_expanded: "Expanded Player",
      lbl_artworkSize: "Dock Artwork Size",
      desc_artworkSize: "Album cover size in the playback dock (56–72px)",
      lbl_playSize: "Play Button Size",
      desc_playSize: "Diameter of the center play/pause button (44–52px)",
      lbl_dynamicColors: "Dynamic Album Colors",
      desc_dynamicColors: "Extract accent or ambient lighting from current track artwork",
      opt_off: "Off",
      opt_ambient: "Ambient Lighting",
      opt_accent: "Accent Only",
      opt_both: "Accent + Ambient",

      lbl_cinematicMode: "Default Display Mode",
      desc_cinematicMode: "Layout used when opening Cinematic Experience",
      opt_mode_tv: "TV Mode",
      opt_mode_lyrics: "Lyrics Only",
      opt_mode_artwork: "Artwork Only",
      opt_mode_clock: "Minimal Clock",
      lbl_cinematicBg: "Background Style",
      desc_cinematicBg: "Background surface rendered in Cinematic Experience",
      opt_bg_amoled: "Pure AMOLED Black",
      opt_bg_static: "Custom Static Color",
      opt_bg_ambient: "Ambient Artwork Gradient",
      opt_bg_blurred: "Blurred Artwork",
      opt_bg_dark: "Dark Gradient",
      lbl_cinematicStaticColor: "Static Background Color",
      desc_cinematicStaticColor: "Used when Background Style is set to Custom Static Color",
      lbl_cinematicAlign: "Lyrics Alignment",
      desc_cinematicAlign: "Horizontal text alignment for synchronized lyrics",
      opt_left: "Left",
      opt_center: "Center",
      lbl_cinematicFontSize: "Lyrics Text Size",
      desc_cinematicFontSize: "Maximum responsive lyric font size (28–80px)",
      lbl_cinematicLineHeight: "Lyrics Line Spacing",
      desc_cinematicLineHeight: "Vertical spacing between lyric lines",
      lbl_cinematicInactiveOpacity: "Inactive Line Opacity",
      desc_cinematicInactiveOpacity: "Contrast of upcoming and previous lyric lines",
      lbl_cinematicOffset: "Lyrics Sync Offset",
      desc_cinematicOffset: "Fine-tune synchronization timing (-2000ms to +2000ms)",
      lbl_cinematicIdleSec: "Auto-Hide Controls Delay",
      desc_cinematicIdleSec: "Seconds of inactivity before hiding controls (0 = never hide)",
      lbl_cinematicWordHighlight: "Word Highlighting (When Available)",
      desc_cinematicWordHighlight: "Highlight individual words only when genuine word timings exist",
      open_cinematic: "Launch Cinematic Experience",

      lbl_typography: "Font Family",
      desc_typography: "Primary typeface across the application",
      opt_segoe: "Segoe UI Variable",
      opt_inter: "Inter / System",
      opt_geometric: "Geometric Display",
      opt_mono: "Monospace",
      lbl_fontSize: "Global Text Scale",
      desc_fontSize: "Base application font size",

      lbl_textContrast: "Text Contrast",
      desc_textContrast: "Adjust readability contrast of primary and secondary text",
      opt_standard: "Standard",
      opt_high: "High Contrast",
      opt_soft: "Soft",
      lbl_focusRing: "Keyboard Focus Indicators",
      desc_focusRing: "Highlight focused controls during keyboard navigation",
      opt_normal: "Default",
      lbl_scrollbarStyle: "Scrollbar Style",
      desc_scrollbarStyle: "Width and visibility of scrollbars",
      opt_thin: "Thin",
      opt_hidden: "Hidden",

      lbl_performanceMode: "Performance Mode",
      desc_performanceMode: "Disables blur, ambient gradients, glow and hover transforms",
      lbl_animationsEnabled: "Enable Animations",
      desc_animationsEnabled: "Toggle interface transition animations",
      lbl_animationSpeed: "Interaction Animation Speed",
      desc_animationSpeed: "Duration of standard UI transitions",
      opt_instant: "Instant (0ms)",
      opt_fast: "Fast (80ms)",
      opt_snappy: "Snappy (100ms)",
      opt_balanced: "Balanced (120ms)",

      lbl_shortcutSettings: "Obsidian Settings Shortcut",
      desc_shortcutSettings: "Keyboard shortcut to toggle the Settings workspace",
      lbl_shortcutCinematic: "Cinematic Experience Shortcut",
      desc_shortcutCinematic: "Keyboard shortcut to toggle Cinematic Experience",
      lbl_shortcutCommand: "Command Palette Shortcut",
      desc_shortcutCommand: "Keyboard shortcut to open the Command Palette",

      lbl_language: "Interface Language",
      desc_language: "Automatic detection or manual language override",
      opt_auto: "Auto (Spotify / System)",
      opt_en: "English (en-US)",
      opt_pl: "Polski (pl-PL)",

      lbl_backupFile: "Configuration File",
      desc_backupFile: "Export your settings as a .json file or import an existing backup",
      btn_export_file: "Export .json",
      btn_import_file: "Import .json",
      btn_copy_json: "Copy JSON",
      btn_toggle_raw: "Toggle Advanced JSON Editor",
      btn_apply_json: "Apply JSON",
      lbl_resetCategory: "Reset Category",
      desc_resetCategory: "Restore defaults for a single settings category",
      btn_reset_cat: "Reset Selected",
      lbl_resetAll: "Reset All Settings",
      desc_resetAll: "Restore every Obsidian 4.0.0 setting and remove custom presets",
      btn_reset_all: "Reset Everything",
      confirm_reset_all: "Reset all Obsidian settings to factory defaults?",

      custom_presets_title: "Custom Presets",
      btn_create_preset: "Save Current as Preset",
      btn_duplicate: "Duplicate",
      btn_rename: "Rename",
      btn_delete: "Delete",
      btn_restore_presets: "Restore Built-in Defaults",
      prompt_preset_name: "Preset name:",
      notif_preset_saved: "Custom preset saved.",
      notif_preset_deleted: "Custom preset deleted.",
      notif_copied: "Configuration copied to clipboard.",
      notif_imported: "Configuration imported and validated.",
      notif_invalid_json: "Invalid JSON configuration file.",
      notif_reset_done: "Obsidian settings restored to defaults.",
      notif_cat_reset: "Category settings reset to defaults.",

      cinematic_title: "Cinematic Experience",
      cinematic_exit: "Exit",
      cinematic_fullscreen: "Fullscreen",
      cinematic_no_track: "No track is currently playing.",
      cinematic_loading: "Loading synchronized lyrics...",
      cinematic_unavailable: "Lyrics are not available for this track.",
      cinematic_instrumental: "Instrumental track.",

      about_desc: "Obsidian 4.0.0 — Desktop Reimagined. Local-only architecture with zero telemetry, zero external dependencies, and modular Spicetify 2.46.7 integration.",
      tip_settings: "Obsidian Settings",
      tip_cinematic: "Cinematic Experience",
      tip_command: "Command Palette",
      nav_home: "Go to Home",
      nav_search: "Go to Search",
      nav_liked: "Go to Liked Songs",
      nav_queue: "Go to Queue",
      nav_marketplace: "Go to Marketplace",
      act_playpause: "Play / Pause",
      act_next: "Next Track",
      act_prev: "Previous Track",
      act_shuffle: "Toggle Shuffle",
      act_perf: "Toggle Performance Mode",
    },
    "pl-PL": {
      app_name: "Obsidian",
      release_name: "Desktop Reimagined",
      settings_title: "Ustawienia Obsidian",
      settings_search: "Szukaj ustawień...",
      settings_no_results: "Brak ustawień pasujących do zapytania.",
      close: "Zamknij",
      cancel: "Anuluj",
      confirm: "Potwierdź",

      cat_general: "Ogólne",
      cat_appearance: "Wygląd",
      cat_presets: "Presety",
      cat_navigation: "Nawigacja",
      cat_library: "Biblioteka",
      cat_playbackCenter: "Centrum odtwarzania",
      cat_playbackDock: "Pasek odtwarzania",
      cat_cinematic: "Tryb kinowy",
      cat_typography: "Typografia",
      cat_accessibility: "Dostępność",
      cat_performance: "Wydajność",
      cat_shortcuts: "Skróty klawiszowe",
      cat_language: "Język",
      cat_backup: "Kopia i przywracanie",
      cat_about: "O Obsidian",

      preset_Obsidian_label: "Obsidian",
      preset_Obsidian_desc: "Głęboka czerń OLED i lodowy błękit",
      preset_AMOLED_label: "AMOLED",
      preset_AMOLED_desc: "Czysta czerń #000000 i lodowy błękit",
      preset_TokyoNight_label: "Tokyo Night",
      preset_TokyoNight_desc: "Ciemny granat i stonowana lawenda",
      preset_Midnight_label: "Midnight",
      preset_Midnight_desc: "Głęboki błękit nocy i jasny błękit",
      preset_Arctic_label: "Arctic",
      preset_Arctic_desc: "Chłodny grafit i czysty cyjan",
      preset_Graphite_label: "Graphite",
      preset_Graphite_desc: "Neutralna monochromatyczna szarość",
      preset_Aurora_label: "Aurora",
      preset_Aurora_desc: "Stonowany fiolet i ciemne indygo",
      preset_Dynamic_label: "Dynamic",
      preset_Dynamic_desc: "Akcenty dopasowane do okładki",

      lbl_artworkClick: "Kliknięcie okładki na pasku",
      desc_artworkClick: "Akcja wykonywana po kliknięciu okładki albumu w pasku odtwarzania",
      opt_navigate: "Otwórz album / kontekst",
      opt_cinematic: "Otwórz tryb kinowy",
      opt_fullscreen: "Przełącz pełny ekran",
      lbl_autoDayNight: "Automatyczny tryb dzień / noc",
      desc_autoDayNight: "Automatyczna zmiana presetu zależnie od pory dnia",
      lbl_dayPreset: "Preset dzienny",
      desc_dayPreset: "Preset aktywny w godzinach dziennych",
      lbl_nightPreset: "Preset nocny",
      desc_nightPreset: "Preset aktywny w godzinach nocnych",

      lbl_accentColor: "Kolor akcentu",
      desc_accentColor: "Główny kolor wyróżnienia kontrolek i stanów aktywnych",
      lbl_backgroundColor: "Kolor tła",
      desc_backgroundColor: "Bazowy kolor powierzchni aplikacji",
      lbl_surfaceBrightness: "Jasność powierzchni",
      desc_surfaceBrightness: "Dostosuj kontrast warstw paneli i kart",
      lbl_borderRadius: "Zaokrąglenie narożników",
      desc_borderRadius: "Promień zaokrąglenia paneli i kart",
      lbl_panelSpacing: "Odstępy między panelami",
      desc_panelSpacing: "Odstęp między głównymi sekcjami okna",
      lbl_gridGap: "Odstępy w siatce kart",
      desc_gridGap: "Poziomy i pionowy odstęp między kartami",
      lbl_headerStyle: "Nagłówki playlist i albumów",
      desc_headerStyle: "Styl gradientu w nagłówkach stron albumów i playlist",
      opt_native: "Natywny gradient",
      opt_muted: "Stonowany gradient",
      opt_dark: "Czysta czerń",
      lbl_glassEffects: "Subtelny glassmorphism",
      desc_glassEffects: "Delikatne rozmycie paska odtwarzania i górnego paska",
      lbl_glowIntensity: "Intensywność poświaty",
      desc_glowIntensity: "Subtelna poświata wokół głównych kontrolek odtwarzania",

      lbl_cmdPaletteEnabled: "Paleta poleceń (Ctrl+K)",
      desc_cmdPaletteEnabled: "Szybki dostęp z klawiatury do ustawień, presetów i nawigacji",
      open_cmd_palette: "Otwórz paletę poleceń",
      cmd_placeholder: "Wpisz polecenie, preset lub widok...",
      cmd_empty: "Brak pasujących poleceń.",
      cmd_cat_settings: "Ustawienia",
      cmd_cat_preset: "Preset",
      cmd_cat_layout: "Układ",
      cmd_cat_nav: "Nawigacja",
      cmd_cat_playback: "Odtwarzanie",

      lbl_density: "Gęstość biblioteki i list",
      desc_density: "Odstępy wierszy i rozmiar okładek w bibliotece",
      opt_compact: "Kompaktowa",
      opt_comfortable: "Komfortowa",
      opt_spacious: "Przestronna",
      lbl_sidebarStyle: "Styl lewego paska",
      desc_sidebarStyle: "Wygląd powierzchni paska biblioteki",
      opt_layered: "Warstwowy",
      opt_flat: "Płaski",
      opt_minimal: "Minimalny",
      lbl_sidebarWidth: "Szerokość lewego paska",
      desc_sidebarWidth: "Stała szerokość w pikselach (0 = ręczna zmiana rozmiaru)",
      lbl_hidePodcasts: "Ukryj podcasty i audiobooki",
      desc_hidePodcasts: "Ukrywa rozpoznawalne elementy podcastów i audiobooków",

      lbl_rightSidebarWidth: "Szerokość prawego paska",
      desc_rightSidebarWidth: "Stała szerokość w pikselach (0 = ręczna zmiana rozmiaru)",
      lbl_npvAbout: "Pokaż opis artysty",
      desc_npvAbout: "Wyświetlaj karty z informacjami o artyście w Teraz odtwarzane",
      lbl_npvCredits: "Pokaż twórców utworu",
      desc_npvCredits: "Wyświetlaj autorów i producentów utworu",
      lbl_npvRelated: "Pokaż powiązane wideo i gadżety",
      desc_npvRelated: "Wyświetlaj koncerty, sklep i powiązane wideo",
      lbl_pcLyricsSize: "Rozmiar tekstu w panelu bocznym",
      desc_pcLyricsSize: "Wielkość czcionki tekstu w Centrum odtwarzania",
      pc_tab_now: "Teraz",
      pc_tab_lyrics: "Tekst",
      pc_tab_queue: "Kolejka",
      pc_expand: "Rozwiń do trybu kinowego",

      lbl_playerLayout: "Układ paska odtwarzania",
      desc_playerLayout: "Wybierz układ pływający, zintegrowany, kompaktowy lub rozszerzony",
      opt_floating: "Pływający",
      opt_integrated: "Zintegrowany",
      opt_expanded: "Rozszerzony",
      lbl_artworkSize: "Rozmiar okładki",
      desc_artworkSize: "Wielkość okładki w pasku odtwarzania (56–72px)",
      lbl_playSize: "Rozmiar przycisku Play",
      desc_playSize: "Średnica środkowego przycisku odtwarzania (44–52px)",
      lbl_dynamicColors: "Dynamiczne kolory z okładki",
      desc_dynamicColors: "Dopasuj akcent lub światło ambientowe do okładki utworu",
      opt_off: "Wyłączone",
      opt_ambient: "Światło ambientowe",
      opt_accent: "Tylko akcent",
      opt_both: "Akcent + ambient",

      lbl_cinematicMode: "Domyślny tryb wyświetlania",
      desc_cinematicMode: "Układ uruchamiany w Trybie kinowym",
      opt_mode_tv: "Tryb TV",
      opt_mode_lyrics: "Tylko tekst",
      opt_mode_artwork: "Tylko okładka",
      opt_mode_clock: "Minimalny zegar",
      lbl_cinematicBg: "Styl tła",
      desc_cinematicBg: "Tło wyświetlane w Trybie kinowym",
      opt_bg_amoled: "Czysta czerń AMOLED",
      opt_bg_static: "Własny jednolity kolor",
      opt_bg_ambient: "Gradient z okładki",
      opt_bg_blurred: "Rozmyta okładka",
      opt_bg_dark: "Ciemny gradient",
      lbl_cinematicStaticColor: "Kolor jednolitego tła",
      desc_cinematicStaticColor: "Używany, gdy wybrano własny jednolity kolor tła",
      lbl_cinematicAlign: "Wyrównanie tekstu",
      desc_cinematicAlign: "Poziome wyrównanie wersów w Trybie kinowym",
      opt_left: "Do lewej",
      opt_center: "Wyśrodkowane",
      lbl_cinematicFontSize: "Rozmiar tekstu piosenki",
      desc_cinematicFontSize: "Maksymalna wielkość czcionki wersów (28–80px)",
      lbl_cinematicLineHeight: "Interlinia tekstu",
      desc_cinematicLineHeight: "Pionowy odstęp między wersami",
      lbl_cinematicInactiveOpacity: "Przezroczystość nieaktywnych wersów",
      desc_cinematicInactiveOpacity: "Kontrast poprzednich i nadchodzących wersów",
      lbl_cinematicOffset: "Przesunięcie synchronizacji",
      desc_cinematicOffset: "Korekta czasu synchronizacji tekstu (-2000ms do +2000ms)",
      lbl_cinematicIdleSec: "Ukrywanie kontrolek",
      desc_cinematicIdleSec: "Sekundy bezczynności przed ukryciem kontrolek (0 = nigdy)",
      lbl_cinematicWordHighlight: "Podświetlanie słów (gdy dostępne)",
      desc_cinematicWordHighlight: "Wyróżniaj słowa tylko przy dostępnych danych czasowych",
      open_cinematic: "Uruchom tryb kinowy",

      lbl_typography: "Rodzina czcionek",
      desc_typography: "Główny krój pisma w całej aplikacji",
      opt_segoe: "Segoe UI Variable",
      opt_inter: "Inter / Systemowa",
      opt_geometric: "Geometric Display",
      opt_mono: "Monospace",
      lbl_fontSize: "Skala tekstu",
      desc_fontSize: "Bazowy rozmiar czcionki interfejsu",

      lbl_textContrast: "Kontrast tekstu",
      desc_textContrast: "Czytelność tekstu głównego i pomocniczego",
      opt_standard: "Standardowy",
      opt_high: "Wysoki kontrast",
      opt_soft: "Łagodny",
      lbl_focusRing: "Wskaźniki fokusu klawiatury",
      desc_focusRing: "Wyróżnianie aktywnego elementu przy nawigacji klawiaturą",
      opt_normal: "Domyślne",
      lbl_scrollbarStyle: "Styl pasków przewijania",
      desc_scrollbarStyle: "Szerokość i widoczność scrollbarów",
      opt_thin: "Cienki",
      opt_hidden: "Ukryty",

      lbl_performanceMode: "Tryb wydajności",
      desc_performanceMode: "Wyłącza rozmycie, gradienty ambientowe, poświatę i transformacje",
      lbl_animationsEnabled: "Włącz animacje",
      desc_animationsEnabled: "Przełącznik animacji przejść interfejsu",
      lbl_animationSpeed: "Szybkość animacji",
      desc_animationSpeed: "Czas trwania standardowych przejść",
      opt_instant: "Natychmiastowe (0ms)",
      opt_fast: "Szybkie (80ms)",
      opt_snappy: "Dynamiczne (100ms)",
      opt_balanced: "Zrównoważone (120ms)",

      lbl_shortcutSettings: "Skrót ustawień Obsidian",
      desc_shortcutSettings: "Skrót klawiszowy otwierający panel ustawień",
      lbl_shortcutCinematic: "Skrót trybu kinowego",
      desc_shortcutCinematic: "Skrót klawiszowy uruchamiający tryb kinowy",
      lbl_shortcutCommand: "Skrót palety poleceń",
      desc_shortcutCommand: "Skrót klawiszowy otwierający paletę poleceń",

      lbl_language: "Język interfejsu",
      desc_language: "Automatyczne wykrywanie lub ręczny wybór języka",
      opt_auto: "Automatyczny (Spotify / System)",
      opt_en: "English (en-US)",
      opt_pl: "Polski (pl-PL)",

      lbl_backupFile: "Plik konfiguracji",
      desc_backupFile: "Eksportuj ustawienia do pliku .json lub zaimportuj kopię",
      btn_export_file: "Eksportuj .json",
      btn_import_file: "Importuj .json",
      btn_copy_json: "Kopiuj JSON",
      btn_toggle_raw: "Pokaż / ukryj edytor JSON",
      btn_apply_json: "Zastosuj JSON",
      lbl_resetCategory: "Resetuj kategorię",
      desc_resetCategory: "Przywróć ustawienia domyślne wybranej kategorii",
      btn_reset_cat: "Resetuj wybraną",
      lbl_resetAll: "Resetuj wszystkie ustawienia",
      desc_resetAll: "Przywróć wszystkie ustawienia domyślne Obsidian 4.0.0",
      btn_reset_all: "Resetuj wszystko",
      confirm_reset_all: "Czy na pewno przywrócić wszystkie ustawienia domyślne Obsidian?",

      custom_presets_title: "Własne presety",
      btn_create_preset: "Zapisz obecny jako preset",
      btn_duplicate: "Duplikuj",
      btn_rename: "Zmień nazwę",
      btn_delete: "Usuń",
      btn_restore_presets: "Przywróć domyślne presety",
      prompt_preset_name: "Nazwa presetu:",
      notif_preset_saved: "Zapisano własny preset.",
      notif_preset_deleted: "Usunięto własny preset.",
      notif_copied: "Skopiowano konfigurację do schowka.",
      notif_imported: "Zaimportowano i zweryfikowano konfigurację.",
      notif_invalid_json: "Nieprawidłowy plik JSON konfiguracji.",
      notif_reset_done: "Przywrócono ustawienia domyślne Obsidian.",
      notif_cat_reset: "Zresetowano ustawienia wybranej kategorii.",

      cinematic_title: "Tryb kinowy",
      cinematic_exit: "Wyjdź",
      cinematic_fullscreen: "Pełny ekran",
      cinematic_no_track: "Brak aktualnie odtwarzanego utworu.",
      cinematic_loading: "Ładowanie zsynchronizowanego tekstu...",
      cinematic_unavailable: "Tekst nie jest dostępny dla tego utworu.",
      cinematic_instrumental: "Utwór instrumentalny.",

      about_desc: "Obsidian 4.0.0 — Desktop Reimagined. Lokalna architektura bez telemetrii, bez zewnętrznych zależności, zaprojektowana dla Spicetify 2.46.7.",
      tip_settings: "Ustawienia Obsidian",
      tip_cinematic: "Tryb kinowy",
      tip_command: "Paleta poleceń",
      nav_home: "Przejdź do Startu",
      nav_search: "Przejdź do Wyszukiwania",
      nav_liked: "Przejdź do Polubionych utworów",
      nav_queue: "Przejdź do Kolejki",
      nav_marketplace: "Przejdź do Marketplace",
      act_playpause: "Odtwórz / Pauza",
      act_next: "Następny utwór",
      act_prev: "Poprzedni utwór",
      act_shuffle: "Przełącz losowanie",
      act_perf: "Przełącz tryb wydajności",
    },
  };

  function detectLanguage(override) {
    if (override === "pl-PL" || override === "en-US") return override;
    let raw = "";
    try {
      if (typeof Spicetify !== "undefined" && Spicetify.Locale?.getLocale) {
        raw = Spicetify.Locale.getLocale() || "";
      }
    } catch {
      raw = "";
    }
    if (!raw && typeof document !== "undefined") raw = document.documentElement.lang || "";
    if (!raw && typeof navigator !== "undefined") raw = navigator.language || "";
    return String(raw).toLowerCase().startsWith("pl") ? "pl-PL" : "en-US";
  }

  function t(key, cfg) {
    const lang = detectLanguage((cfg || state).language);
    const dict = TRANSLATIONS[lang] || TRANSLATIONS["en-US"];
    return dict[key] || TRANSLATIONS["en-US"][key] || key;
  }

  /* ------------------------------------------------------------------------
     Module 3: Built-in Presets & Configuration Schema v5
     ------------------------------------------------------------------------ */
  const BUILTIN_PRESETS = {
    Obsidian: { bg: "#09090b", surface1: "#0e0e12", surface2: "#15151c", surface3: "#1e1e27", text: "#f5f5f7", subtext: "#a1a1aa", muted: "#71717a", accent: "#60a5fa" },
    AMOLED: { bg: "#000000", surface1: "#070709", surface2: "#0e0e12", surface3: "#16161c", text: "#fafafa", subtext: "#a1a1aa", muted: "#71717a", accent: "#60a5fa" },
    TokyoNight: { bg: "#1a1b26", surface1: "#16161e", surface2: "#1f2335", surface3: "#292e42", text: "#c0caf5", subtext: "#787c99", muted: "#565f89", accent: "#bb9af7" },
    Midnight: { bg: "#060a14", surface1: "#09101f", surface2: "#0f172a", surface3: "#16223b", text: "#eef2ff", subtext: "#94a3b8", muted: "#64748b", accent: "#38bdf8" },
    Arctic: { bg: "#0d1117", surface1: "#11161e", surface2: "#161d27", surface3: "#1e2734", text: "#f1f5f9", subtext: "#94a3b8", muted: "#64748b", accent: "#22d3ee" },
    Graphite: { bg: "#121214", surface1: "#161619", surface2: "#1c1c21", surface3: "#25252b", text: "#f4f4f5", subtext: "#a1a1aa", muted: "#71717a", accent: "#e4e4e7" },
    Aurora: { bg: "#0a0912", surface1: "#0e0c18", surface2: "#151324", surface3: "#1e1b33", text: "#f5f3ff", subtext: "#a5a3b8", muted: "#7c7894", accent: "#a78bfa" },
    Dynamic: { bg: "#09090b", surface1: "#0e0e12", surface2: "#15151c", surface3: "#1e1e27", text: "#f5f5f7", subtext: "#a1a1aa", muted: "#71717a", accent: "#60a5fa" },
  };

  const FONT_STACKS = {
    segoe: '"Segoe UI Variable", "Segoe UI Variable Text", "Segoe UI Variable Display", "Segoe UI", -apple-system, BlinkMacSystemFont, "Inter", sans-serif',
    inter: '"Inter", "Segoe UI Variable", -apple-system, BlinkMacSystemFont, sans-serif',
    geometric: '"SF Pro Display", "Segoe UI Variable Display", "Plus Jakarta Sans", "Segoe UI", sans-serif',
    mono: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  };

  const ANIMATION_SPEEDS = { instant: 0, fast: 80, snappy: 100, balanced: 120 };

  const DEFAULT_CONFIG = {
    schemaVersion: SCHEMA_VERSION,
    language: "auto",
    preset: "Obsidian",
    customPresets: {},
    accentColor: "#60a5fa",
    backgroundColor: "#09090b",
    surfaceBrightness: 0,
    borderRadius: 14,
    panelSpacing: 10,
    gridGap: 16,
    headerStyle: "muted",
    glassEffects: true,
    glowIntensity: 0.85,
    autoDayNight: false,
    dayPreset: "Arctic",
    nightPreset: "Obsidian",
    artworkClickAction: "navigate",
    cmdPaletteEnabled: true,
    density: "comfortable",
    sidebarStyle: "layered",
    sidebarWidth: 0,
    hidePodcasts: false,
    rightSidebarWidth: 0,
    npvAbout: true,
    npvCredits: true,
    npvRelated: true,
    pcLyricsSize: 18,
    playerLayout: "floating",
    artworkSize: 64,
    playButtonSize: 46,
    dynamicColors: "ambient",
    cinematicMode: "tv",
    cinematicBg: "amoled",
    cinematicStaticColor: "#09090b",
    cinematicAlign: "left",
    cinematicFontSize: 44,
    cinematicLineHeight: 1.42,
    cinematicInactiveOpacity: 0.34,
    cinematicOffsetMs: 0,
    cinematicIdleSec: 3,
    cinematicWordHighlight: true,
    typography: "segoe",
    fontSize: 14,
    textContrast: "standard",
    focusRing: "normal",
    scrollbarStyle: "thin",
    performanceMode: false,
    animationsEnabled: true,
    animationSpeed: "snappy",
    shortcutSettings: "Alt+O",
    shortcutCinematic: "Alt+L",
    shortcutCommand: "Ctrl+K",
  };

  const CATEGORY_KEYS = {
    general: ["artworkClickAction", "autoDayNight", "dayPreset", "nightPreset"],
    appearance: ["accentColor", "backgroundColor", "surfaceBrightness", "borderRadius", "panelSpacing", "gridGap", "headerStyle", "glassEffects", "glowIntensity"],
    navigation: ["cmdPaletteEnabled"],
    library: ["density", "sidebarStyle", "sidebarWidth", "hidePodcasts"],
    playbackCenter: ["rightSidebarWidth", "npvAbout", "npvCredits", "npvRelated", "pcLyricsSize"],
    playbackDock: ["playerLayout", "artworkSize", "playButtonSize", "dynamicColors"],
    cinematic: ["cinematicMode", "cinematicBg", "cinematicStaticColor", "cinematicAlign", "cinematicFontSize", "cinematicLineHeight", "cinematicInactiveOpacity", "cinematicOffsetMs", "cinematicIdleSec", "cinematicWordHighlight"],
    typography: ["typography", "fontSize"],
    accessibility: ["textContrast", "focusRing", "scrollbarStyle"],
    performance: ["performanceMode", "animationsEnabled", "animationSpeed"],
    shortcuts: ["shortcutSettings", "shortcutCinematic", "shortcutCommand"],
    language: ["language"],
  };

  /* ------------------------------------------------------------------------
     Module 4: Color Math, Validation & Schema Migration (v3/v4 -> v5)
     ------------------------------------------------------------------------ */
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  function normalizeHex(val, fallback) {
    if (typeof val !== "string") return fallback;
    const s = val.trim();
    const h = s.startsWith("#") ? s : `#${s}`;
    return HEX_RE.test(h) ? h.toLowerCase() : fallback;
  }

  function clamp(val, min, max, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function pick(val, allowed, fallback) {
    return allowed.includes(val) ? val : fallback;
  }

  function hexToRgb(hex) {
    const int = parseInt(normalizeHex(hex, "#60a5fa").slice(1), 16);
    return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
  }

  function rgbToHex(r, g, b) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function adjustHex(hex, delta) {
    const { r, g, b } = hexToRgb(hex);
    return rgbToHex(r + delta, g + delta, b + delta);
  }

  function getContrastColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.56 ? "#09090b" : "#f5f5f7";
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToHex(h, s, l) {
    const sn = s / 100, ln = l / 100;
    const k = (n) => (n + h / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function validateCustomPresets(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== "object") return out;
    for (const [key, val] of Object.entries(rawMap)) {
      if (!key || BUILTIN_PRESETS[key] || !val || typeof val !== "object") continue;
      const safeName = String(key).slice(0, 32).trim();
      if (!safeName) continue;
      out[safeName] = {
        bg: normalizeHex(val.bg, "#09090b"),
        surface1: normalizeHex(val.surface1, "#0e0e12"),
        surface2: normalizeHex(val.surface2, "#15151c"),
        surface3: normalizeHex(val.surface3, "#1e1e27"),
        text: normalizeHex(val.text, "#f5f5f7"),
        subtext: normalizeHex(val.subtext, "#a1a1aa"),
        muted: normalizeHex(val.muted, "#71717a"),
        accent: normalizeHex(val.accent, "#60a5fa"),
      };
    }
    return out;
  }

  function migrateConfig(raw) {
    const src = raw && typeof raw === "object" ? { ...raw } : {};
    if (src.animationSpeed === "smooth") src.animationSpeed = "balanced";
    if (src.playerLayout === "docked") src.playerLayout = "integrated";
    if (typeof src.cinematicShortcut === "string" && !src.shortcutCinematic) {
      src.shortcutCinematic = src.cinematicShortcut;
    }
    if (src.cinematicAmoled === true && !src.cinematicBg) src.cinematicBg = "amoled";
    else if (src.cinematicAmbient === true && !src.cinematicBg) src.cinematicBg = "ambient";
    return src;
  }

  function validateConfig(raw) {
    const src = migrateConfig(raw);
    const customPresets = validateCustomPresets(src.customPresets);
    const allPresetNames = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(customPresets)];
    const preset = pick(src.preset, allPresetNames, DEFAULT_CONFIG.preset);
    const p = BUILTIN_PRESETS[preset] || customPresets[preset] || BUILTIN_PRESETS.Obsidian;

    return {
      schemaVersion: SCHEMA_VERSION,
      language: pick(src.language, ["auto", "en-US", "pl-PL"], DEFAULT_CONFIG.language),
      preset,
      customPresets,
      accentColor: normalizeHex(src.accentColor, p.accent),
      backgroundColor: normalizeHex(src.backgroundColor, p.bg),
      surfaceBrightness: clamp(src.surfaceBrightness, -20, 30, DEFAULT_CONFIG.surfaceBrightness),
      borderRadius: clamp(src.borderRadius, 0, 20, DEFAULT_CONFIG.borderRadius),
      panelSpacing: clamp(src.panelSpacing, 6, 16, DEFAULT_CONFIG.panelSpacing),
      gridGap: clamp(src.gridGap, 12, 22, DEFAULT_CONFIG.gridGap),
      headerStyle: pick(src.headerStyle, ["native", "muted", "dark"], DEFAULT_CONFIG.headerStyle),
      glassEffects: typeof src.glassEffects === "boolean" ? src.glassEffects : DEFAULT_CONFIG.glassEffects,
      glowIntensity: clamp(src.glowIntensity, 0, 1.5, DEFAULT_CONFIG.glowIntensity),
      autoDayNight: typeof src.autoDayNight === "boolean" ? src.autoDayNight : DEFAULT_CONFIG.autoDayNight,
      dayPreset: pick(src.dayPreset, allPresetNames, DEFAULT_CONFIG.dayPreset),
      nightPreset: pick(src.nightPreset, allPresetNames, DEFAULT_CONFIG.nightPreset),
      artworkClickAction: pick(src.artworkClickAction, ["navigate", "cinematic", "fullscreen"], DEFAULT_CONFIG.artworkClickAction),
      cmdPaletteEnabled: typeof src.cmdPaletteEnabled === "boolean" ? src.cmdPaletteEnabled : DEFAULT_CONFIG.cmdPaletteEnabled,
      density: pick(src.density, ["compact", "comfortable", "spacious"], DEFAULT_CONFIG.density),
      sidebarStyle: pick(src.sidebarStyle, ["layered", "flat", "minimal"], DEFAULT_CONFIG.sidebarStyle),
      sidebarWidth: src.sidebarWidth === 0 ? 0 : clamp(src.sidebarWidth, 220, 420, DEFAULT_CONFIG.sidebarWidth),
      hidePodcasts: typeof src.hidePodcasts === "boolean" ? src.hidePodcasts : DEFAULT_CONFIG.hidePodcasts,
      rightSidebarWidth: src.rightSidebarWidth === 0 ? 0 : clamp(src.rightSidebarWidth, 280, 460, DEFAULT_CONFIG.rightSidebarWidth),
      npvAbout: typeof src.npvAbout === "boolean" ? src.npvAbout : DEFAULT_CONFIG.npvAbout,
      npvCredits: typeof src.npvCredits === "boolean" ? src.npvCredits : DEFAULT_CONFIG.npvCredits,
      npvRelated: typeof src.npvRelated === "boolean" ? src.npvRelated : DEFAULT_CONFIG.npvRelated,
      pcLyricsSize: clamp(src.pcLyricsSize, 14, 26, DEFAULT_CONFIG.pcLyricsSize),
      playerLayout: pick(src.playerLayout, ["floating", "integrated", "compact", "expanded"], DEFAULT_CONFIG.playerLayout),
      artworkSize: clamp(src.artworkSize, 56, 72, DEFAULT_CONFIG.artworkSize),
      playButtonSize: clamp(src.playButtonSize, 44, 52, DEFAULT_CONFIG.playButtonSize),
      dynamicColors: pick(src.dynamicColors, ["off", "ambient", "accent", "both"], DEFAULT_CONFIG.dynamicColors),
      cinematicMode: pick(src.cinematicMode, ["tv", "lyrics", "artwork", "clock"], DEFAULT_CONFIG.cinematicMode),
      cinematicBg: pick(src.cinematicBg, ["amoled", "static", "ambient", "blurred", "dark"], DEFAULT_CONFIG.cinematicBg),
      cinematicStaticColor: normalizeHex(src.cinematicStaticColor, DEFAULT_CONFIG.cinematicStaticColor),
      cinematicAlign: pick(src.cinematicAlign, ["left", "center"], DEFAULT_CONFIG.cinematicAlign),
      cinematicFontSize: clamp(src.cinematicFontSize, 28, 80, DEFAULT_CONFIG.cinematicFontSize),
      cinematicLineHeight: clamp(src.cinematicLineHeight, 1.2, 1.9, DEFAULT_CONFIG.cinematicLineHeight),
      cinematicInactiveOpacity: clamp(src.cinematicInactiveOpacity, 0.15, 0.65, DEFAULT_CONFIG.cinematicInactiveOpacity),
      cinematicOffsetMs: clamp(src.cinematicOffsetMs, -2000, 2000, DEFAULT_CONFIG.cinematicOffsetMs),
      cinematicIdleSec: clamp(src.cinematicIdleSec, 0, 15, DEFAULT_CONFIG.cinematicIdleSec),
      cinematicWordHighlight: typeof src.cinematicWordHighlight === "boolean" ? src.cinematicWordHighlight : DEFAULT_CONFIG.cinematicWordHighlight,
      typography: pick(src.typography, Object.keys(FONT_STACKS), DEFAULT_CONFIG.typography),
      fontSize: clamp(src.fontSize, 12, 17, DEFAULT_CONFIG.fontSize),
      textContrast: pick(src.textContrast, ["standard", "high", "soft"], DEFAULT_CONFIG.textContrast),
      focusRing: pick(src.focusRing, ["normal", "high"], DEFAULT_CONFIG.focusRing),
      scrollbarStyle: pick(src.scrollbarStyle, ["thin", "minimal", "hidden"], DEFAULT_CONFIG.scrollbarStyle),
      performanceMode: typeof src.performanceMode === "boolean" ? src.performanceMode : DEFAULT_CONFIG.performanceMode,
      animationsEnabled: typeof src.animationsEnabled === "boolean" ? src.animationsEnabled : DEFAULT_CONFIG.animationsEnabled,
      animationSpeed: pick(src.animationSpeed, Object.keys(ANIMATION_SPEEDS), DEFAULT_CONFIG.animationSpeed),
      shortcutSettings: typeof src.shortcutSettings === "string" && src.shortcutSettings.trim() ? src.shortcutSettings.trim() : DEFAULT_CONFIG.shortcutSettings,
      shortcutCinematic: typeof src.shortcutCinematic === "string" && src.shortcutCinematic.trim() ? src.shortcutCinematic.trim() : DEFAULT_CONFIG.shortcutCinematic,
      shortcutCommand: typeof src.shortcutCommand === "string" && src.shortcutCommand.trim() ? src.shortcutCommand.trim() : DEFAULT_CONFIG.shortcutCommand,
    };
  }

  /* ------------------------------------------------------------------------
     Module 5: Persistence
     ------------------------------------------------------------------------ */
  function readRaw(key) {
    if (typeof Spicetify !== "undefined" && Spicetify.LocalStorage) return Spicetify.LocalStorage.get(key);
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage.getItem(key);
    return null;
  }

  function writeStorage(cfg) {
    const serialized = JSON.stringify(cfg);
    try {
      if (typeof Spicetify !== "undefined" && Spicetify.LocalStorage) Spicetify.LocalStorage.set(STORAGE_KEY, serialized);
      else if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadConfig() {
    try {
      const current = readRaw(STORAGE_KEY);
      if (current) return validateConfig(JSON.parse(current));
      for (const legacy of LEGACY_KEYS) {
        const raw = readRaw(legacy);
        if (raw) {
          const migrated = validateConfig(JSON.parse(raw));
          writeStorage(migrated);
          return migrated;
        }
      }
      return validateConfig(DEFAULT_CONFIG);
    } catch {
      return validateConfig(DEFAULT_CONFIG);
    }
  }

  /* ------------------------------------------------------------------------
     Module 6: Artwork Color Cache & Lyrics Sync Engine
     ------------------------------------------------------------------------ */
  const artworkColorCache = new Map();
  let dynamicAccentHex = null;
  let artworkReqSeq = 0;

  function extractColorFromImage(imageUrl, callback) {
    if (!imageUrl || typeof document === "undefined") {
      callback(null);
      return;
    }
    if (artworkColorCache.has(imageUrl)) {
      callback(artworkColorCache.get(imageUrl));
      return;
    }
    const seq = ++artworkReqSeq;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      if (seq !== artworkReqSeq) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return callback(null);
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let bestScore = -1;
        let bestRgb = { r: 96, g: 165, b: 250 };
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 180) continue;
          const { s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (l < 14 || l > 88) continue;
          const score = s * (1 - Math.abs(l - 55) / 60);
          if (score > bestScore) {
            bestScore = score;
            bestRgb = { r: data[i], g: data[i + 1], b: data[i + 2] };
          }
        }
        const hsl = rgbToHsl(bestRgb.r, bestRgb.g, bestRgb.b);
        const hex = hslToHex(hsl.h, Math.max(48, Math.min(84, hsl.s)), Math.max(58, Math.min(74, hsl.l)));
        if (artworkColorCache.size >= MAX_COLOR_CACHE) {
          artworkColorCache.delete(artworkColorCache.keys().next().value);
        }
        artworkColorCache.set(imageUrl, hex);
        callback(hex);
      } catch {
        callback(null);
      }
    };
    img.onerror = function () {
      if (seq === artworkReqSeq) callback(null);
    };
    img.src = imageUrl;
  }

  function findActiveLineIndex(lines, progressMs, offsetMs) {
    if (!Array.isArray(lines) || lines.length === 0) return -1;
    const adjusted = (Number(progressMs) || 0) + (Number(offsetMs) || 0);
    let active = -1;
    for (let i = 0; i < lines.length; i++) {
      const start = Number(lines[i].startTimeMs);
      if (Number.isFinite(start) && start >= 0 && adjusted >= start) {
        active = i;
      }
    }
    return active;
  }

  let lyricsReqSeq = 0;
  let cachedLyricsTrackId = "";
  let cachedLyricsLines = null;

  async function fetchTrackLyrics(trackId) {
    if (!trackId) return { status: "empty", lines: [], seq: ++lyricsReqSeq };
    if (trackId === cachedLyricsTrackId && cachedLyricsLines) {
      return { status: "ok", lines: cachedLyricsLines, seq: ++lyricsReqSeq };
    }
    const seq = ++lyricsReqSeq;
    try {
      if (typeof Spicetify !== "undefined" && Spicetify.CosmosAsync?.get) {
        const res = await Spicetify.CosmosAsync.get(
          `https://spclient.wg.spotify.com/color-lyrics/v2/track/${trackId}?format=json&market=from_token`
        );
        if (seq !== lyricsReqSeq) return { status: "stale", lines: [], seq };
        if (res && res.lyrics && Array.isArray(res.lyrics.lines) && res.lyrics.lines.length > 0) {
          cachedLyricsTrackId = trackId;
          cachedLyricsLines = res.lyrics.lines;
          return { status: "ok", lines: res.lyrics.lines, seq };
        }
        return { status: "unavailable", lines: [], seq };
      }
    } catch {
      if (seq !== lyricsReqSeq) return { status: "stale", lines: [], seq };
    }
    return { status: "unavailable", lines: [], seq };
  }

  /* ------------------------------------------------------------------------
     Module 7: Batched Design Token & Layout Application
     ------------------------------------------------------------------------ */
  let state = typeof window !== "undefined" ? loadConfig() : validateConfig(DEFAULT_CONFIG);
  let rafId = 0;

  function getPresetObject(name, cfg) {
    const c = cfg || state;
    return BUILTIN_PRESETS[name] || (c.customPresets && c.customPresets[name]) || BUILTIN_PRESETS.Obsidian;
  }

  function applyConfigImmediate(cfg) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const preset = getPresetObject(cfg.preset, cfg);

    const useDynAccent = dynamicAccentHex && (cfg.preset === "Dynamic" || cfg.dynamicColors === "accent" || cfg.dynamicColors === "both");
    const useDynAmbient = dynamicAccentHex && (cfg.preset === "Dynamic" || cfg.dynamicColors === "ambient" || cfg.dynamicColors === "both" || cfg.cinematicBg === "ambient");

    const accent = useDynAccent ? dynamicAccentHex : cfg.accentColor;
    const accentRgb = hexToRgb(accent);
    const ambientRgb = useDynAmbient ? hexToRgb(dynamicAccentHex) : accentRgb;

    const bgHex = cfg.backgroundColor;
    const bgRgb = hexToRgb(bgHex);
    const bOffset = Math.round(cfg.surfaceBrightness * 0.6);

    let textColor = preset.text;
    let subtextColor = preset.subtext;
    if (cfg.textContrast === "high") {
      textColor = "#ffffff";
      subtextColor = "#d4d4d8";
    } else if (cfg.textContrast === "soft") {
      textColor = "#e4e4e7";
      subtextColor = "#8e8e98";
    }

    const lgR = cfg.borderRadius;
    const mdR = Math.max(0, Math.round(lgR * 0.78));
    const smR = Math.max(0, Math.round(lgR * 0.55));
    const duration = cfg.performanceMode || !cfg.animationsEnabled ? 0 : ANIMATION_SPEEDS[cfg.animationSpeed] ?? 100;

    const vars = {
      "--obsidian-gap": `${cfg.panelSpacing}px`,
      "--obsidian-grid-gap": `${cfg.gridGap}px`,
      "--obsidian-radius-lg": `${lgR}px`,
      "--obsidian-radius-md": `${mdR}px`,
      "--obsidian-radius-sm": `${smR}px`,
      "--obsidian-accent": accent,
      "--obsidian-accent-hover": adjustHex(accent, 24),
      "--obsidian-accent-press": adjustHex(accent, -24),
      "--obsidian-accent-rgb": `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`,
      "--obsidian-accent-contrast": getContrastColor(accent),
      "--obsidian-ambient-rgb": `${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b}`,
      "--obsidian-ambient-opacity": cfg.performanceMode || cfg.dynamicColors === "off" ? "0" : "0.08",
      "--obsidian-bg": bgHex,
      "--obsidian-bg-rgb": `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
      "--obsidian-surface-1": adjustHex(preset.surface1, bOffset),
      "--obsidian-surface-2": adjustHex(preset.surface2, bOffset),
      "--obsidian-surface-3": adjustHex(preset.surface3, bOffset),
      "--obsidian-surface-elevated": adjustHex(preset.surface2, bOffset + 4),
      "--obsidian-text": textColor,
      "--obsidian-subtext": subtextColor,
      "--obsidian-muted": preset.muted,
      "--obsidian-font": FONT_STACKS[cfg.typography] || FONT_STACKS.segoe,
      "--obsidian-font-size": `${cfg.fontSize}px`,
      "--obsidian-duration": `${duration}ms`,
      "--obsidian-glow-intensity": cfg.performanceMode ? "0" : String(cfg.glowIntensity),
      "--obsidian-blur": cfg.performanceMode || !cfg.glassEffects ? "0px" : "10px",
      "--obsidian-artwork-size": `${cfg.artworkSize}px`,
      "--obsidian-play-size": `${cfg.playButtonSize}px`,
      "--obsidian-cinematic-bg": cfg.cinematicStaticColor,
      "--obsidian-lyrics-size": `${cfg.cinematicFontSize}px`,
      "--obsidian-lyrics-leading": String(cfg.cinematicLineHeight),
      "--obsidian-lyrics-align": cfg.cinematicAlign,
      "--obsidian-lyrics-inactive-opacity": String(cfg.cinematicInactiveOpacity),
      "--obsidian-pc-lyrics-size": `${cfg.pcLyricsSize}px`,
    };

    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);

    const top = document.querySelector(".Root__top-container");
    if (top) {
      if (cfg.sidebarWidth > 0) top.style.setProperty("--left-sidebar-width", `${cfg.sidebarWidth}px`);
      else top.style.removeProperty("--left-sidebar-width");
      if (cfg.rightSidebarWidth > 0) top.style.setProperty("--right-sidebar-width", `${cfg.rightSidebarWidth}px`);
      else top.style.removeProperty("--right-sidebar-width");
    }

    root.setAttribute("data-obsidian-density", cfg.density);
    root.setAttribute("data-obsidian-player", cfg.playerLayout);
    root.setAttribute("data-obsidian-sidebar", cfg.sidebarStyle);
    root.setAttribute("data-obsidian-scrollbar", cfg.scrollbarStyle);
    root.setAttribute("data-obsidian-header-style", cfg.headerStyle);
    root.setAttribute("data-obsidian-hide-podcasts", String(cfg.hidePodcasts));
    root.setAttribute("data-obsidian-npv-about", String(cfg.npvAbout));
    root.setAttribute("data-obsidian-npv-credits", String(cfg.npvCredits));
    root.setAttribute("data-obsidian-npv-related", String(cfg.npvRelated));
    root.setAttribute("data-obsidian-focus-ring", cfg.focusRing);

    root.classList.toggle("obsidian-perf-mode", Boolean(cfg.performanceMode));
    root.classList.toggle("obsidian-no-anim", !cfg.animationsEnabled || cfg.animationSpeed === "instant");
  }

  function scheduleApply(nextCfg, persist) {
    state = validateConfig(nextCfg);
    if (persist) writeStorage(state);
    if (typeof requestAnimationFrame === "undefined") {
      applyConfigImmediate(state);
      return;
    }
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      applyConfigImmediate(state);
    });
  }

  function selectPreset(presetName) {
    const p = getPresetObject(presetName, state);
    scheduleApply({ ...state, preset: presetName, backgroundColor: p.bg, accentColor: p.accent, surfaceBrightness: 0 }, true);
  }

  function notify(msg, isError) {
    if (typeof Spicetify !== "undefined" && Spicetify.showNotification) {
      Spicetify.showNotification(msg, Boolean(isError));
    }
  }

  /* ------------------------------------------------------------------------
     Module 8: Playback Center (Right Sidebar Tabs & Inline Lyrics)
     ------------------------------------------------------------------------ */
  let pcLyricsPane = null;
  let pcLyricsLines = [];
  let pcLyricsTimer = 0;

  function stopPcLyrics() {
    if (pcLyricsTimer) {
      clearInterval(pcLyricsTimer);
      pcLyricsTimer = 0;
    }
    if (pcLyricsPane && pcLyricsPane.parentNode) pcLyricsPane.parentNode.removeChild(pcLyricsPane);
    pcLyricsPane = null;
    pcLyricsLines = [];
  }

  async function renderPcLyrics(sidebar) {
    stopPcLyrics();
    const pane = document.createElement("div");
    pane.className = `obsidian-pc-lyrics-pane${state.cinematicBg === "amoled" ? " is-amoled" : ""}`;
    const scroll = document.createElement("div");
    scroll.className = "obsidian-pc-lyrics-scroll";
    pane.appendChild(scroll);
    sidebar.appendChild(pane);
    pcLyricsPane = pane;

    const item = Spicetify?.Player?.data?.item;
    const trackId = item?.uri ? item.uri.split(":").pop() : "";
    const loading = document.createElement("div");
    loading.className = "obsidian-pc-lyric-line is-active";
    loading.textContent = t("cinematic_loading");
    scroll.appendChild(loading);

    const result = await fetchTrackLyrics(trackId);
    if (!pcLyricsPane || result.status === "stale") return;
    scroll.innerHTML = "";

    if (result.status !== "ok" || result.lines.length === 0) {
      const msg = document.createElement("div");
      msg.className = "obsidian-pc-lyric-line is-active";
      msg.textContent = t("cinematic_unavailable");
      scroll.appendChild(msg);
      return;
    }

    pcLyricsLines = result.lines.map((line) => {
      const el = document.createElement("div");
      el.className = "obsidian-pc-lyric-line";
      el.textContent = line.words || "";
      const startMs = Number(line.startTimeMs);
      if (Number.isFinite(startMs) && startMs >= 0 && Spicetify?.Player?.seek) {
        el.style.cursor = "pointer";
        el.addEventListener("click", () => Spicetify.Player.seek(startMs));
      }
      scroll.appendChild(el);
      return { el, startTimeMs: startMs };
    });

    const tick = () => {
      if (!pcLyricsPane || !Spicetify?.Player?.getProgress) return;
      const idx = findActiveLineIndex(pcLyricsLines, Spicetify.Player.getProgress(), state.cinematicOffsetMs);
      pcLyricsLines.forEach((entry, i) => {
        const active = i === idx;
        if (entry.el.classList.contains("is-active") !== active) {
          entry.el.classList.toggle("is-active", active);
          if (active) entry.el.scrollIntoView({ behavior: state.performanceMode ? "auto" : "smooth", block: "center" });
        }
      });
    };
    tick();
    pcLyricsTimer = window.setInterval(tick, 250);
  }

  function enhanceRightSidebar() {
    if (typeof document === "undefined") return;
    const sidebar = document.querySelector(".Root__right-sidebar");
    if (!sidebar || sidebar.querySelector(".obsidian-pc-bar")) return;

    const bar = document.createElement("div");
    bar.className = "obsidian-pc-bar";

    const tabs = document.createElement("div");
    tabs.className = "obsidian-pc-tabs";

    const btnNow = document.createElement("button");
    btnNow.type = "button";
    btnNow.className = "obsidian-pc-tab is-active";
    btnNow.textContent = t("pc_tab_now");

    const btnLyrics = document.createElement("button");
    btnLyrics.type = "button";
    btnLyrics.className = "obsidian-pc-tab";
    btnLyrics.textContent = t("pc_tab_lyrics");

    const btnQueue = document.createElement("button");
    btnQueue.type = "button";
    btnQueue.className = "obsidian-pc-tab";
    btnQueue.textContent = t("pc_tab_queue");

    const setActive = (activeBtn) => {
      [btnNow, btnLyrics, btnQueue].forEach((b) => b.classList.toggle("is-active", b === activeBtn));
    };

    btnNow.addEventListener("click", () => {
      setActive(btnNow);
      stopPcLyrics();
      const nativeNpv = document.querySelector('[data-testid="control-button-npv"]');
      if (nativeNpv && nativeNpv.getAttribute("aria-pressed") !== "true") nativeNpv.click();
    });

    btnLyrics.addEventListener("click", () => {
      setActive(btnLyrics);
      renderPcLyrics(sidebar);
    });

    btnQueue.addEventListener("click", () => {
      setActive(btnQueue);
      stopPcLyrics();
      const nativeQueue = document.querySelector('[data-testid="control-button-queue"]');
      if (nativeQueue && nativeQueue.getAttribute("aria-pressed") !== "true") nativeQueue.click();
    });

    tabs.append(btnNow, btnLyrics, btnQueue);

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "obsidian-dock-btn";
    expandBtn.title = t("pc_expand");
    expandBtn.setAttribute("aria-label", t("pc_expand"));
    expandBtn.innerHTML = ICONS.tv;
    expandBtn.addEventListener("click", openCinematic);

    bar.append(tabs, expandBtn);
    sidebar.prepend(bar);
  }

  /* ------------------------------------------------------------------------
     Module 9: Cinematic Experience 2.0
     ------------------------------------------------------------------------ */
  let cinematicEl = null;
  let cinematicTimer = 0;
  let cinematicIdleTimer = 0;
  let cinematicLineEls = [];

  function closeCinematic() {
    if (cinematicTimer) {
      clearInterval(cinematicTimer);
      cinematicTimer = 0;
    }
    if (cinematicIdleTimer) {
      clearTimeout(cinematicIdleTimer);
      cinematicIdleTimer = 0;
    }
    if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    if (cinematicEl && cinematicEl.parentNode) cinematicEl.parentNode.removeChild(cinematicEl);
    cinematicEl = null;
    cinematicLineEls = [];
  }

  function resetCinematicIdle() {
    if (!cinematicEl) return;
    cinematicEl.classList.remove("is-idle");
    if (cinematicIdleTimer) clearTimeout(cinematicIdleTimer);
    if (state.cinematicIdleSec > 0) {
      cinematicIdleTimer = window.setTimeout(() => {
        if (cinematicEl) cinematicEl.classList.add("is-idle");
      }, state.cinematicIdleSec * 1000);
    }
  }

  async function populateCinematicStage(root) {
    const stage = root.querySelector(".obsidian-cinematic-stage");
    if (!stage) return;
    stage.innerHTML = "";
    cinematicLineEls = [];

    const existingBgImg = root.querySelector(".obsidian-cinematic-bg-img");
    if (existingBgImg) existingBgImg.remove();

    const item = Spicetify?.Player?.data?.item;
    const meta = item?.metadata || {};
    const imgUrl = meta.image_xlarge_url || meta.image_large_url || meta.image_url || "";

    if (state.cinematicBg === "blurred" && !state.performanceMode && imgUrl) {
      const bgImg = document.createElement("img");
      bgImg.className = "obsidian-cinematic-bg-img";
      bgImg.src = imgUrl;
      bgImg.alt = "";
      root.prepend(bgImg);
    }

    if (state.cinematicMode !== "lyrics") {
      const metaCol = document.createElement("div");
      metaCol.className = "obsidian-cinematic-meta";

      if (state.cinematicMode === "clock") {
        const clockEl = document.createElement("div");
        clockEl.className = "obsidian-cinematic-clock";
        clockEl.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        metaCol.appendChild(clockEl);
      }

      if (imgUrl) {
        const art = document.createElement("img");
        art.className = "obsidian-cinematic-art";
        art.src = imgUrl;
        art.alt = meta.title || "";
        metaCol.appendChild(art);
      }

      const trackEl = document.createElement("div");
      trackEl.className = "obsidian-cinematic-track";
      trackEl.textContent = meta.title || t("cinematic_no_track");

      const artistEl = document.createElement("div");
      artistEl.className = "obsidian-cinematic-artist";
      artistEl.textContent = [meta.artist_name, meta.album_title].filter(Boolean).join(" — ");

      metaCol.append(trackEl, artistEl);
      stage.appendChild(metaCol);
    }

    if (state.cinematicMode === "tv" || state.cinematicMode === "lyrics") {
      const lyricsCol = document.createElement("div");
      lyricsCol.className = `obsidian-cinematic-lyrics${state.cinematicAlign === "center" ? " is-centered" : ""}`;
      const loading = document.createElement("div");
      loading.className = "obsidian-cinematic-line is-active";
      loading.textContent = item ? t("cinematic_loading") : t("cinematic_no_track");
      lyricsCol.appendChild(loading);
      stage.appendChild(lyricsCol);

      if (item) {
        const trackId = item.uri ? item.uri.split(":").pop() : "";
        const res = await fetchTrackLyrics(trackId);
        if (!cinematicEl || res.status === "stale") return;
        lyricsCol.innerHTML = "";
        if (res.status !== "ok" || res.lines.length === 0) {
          const msg = document.createElement("div");
          msg.className = "obsidian-cinematic-line is-active";
          msg.textContent = t("cinematic_unavailable");
          lyricsCol.appendChild(msg);
          return;
        }
        cinematicLineEls = res.lines.map((line) => {
          const el = document.createElement("div");
          el.className = "obsidian-cinematic-line";
          const startMs = Number(line.startTimeMs);
          if (state.cinematicWordHighlight && Array.isArray(line.syllables) && line.syllables.length > 0) {
            line.syllables.forEach((syl) => {
              const span = document.createElement("span");
              span.className = "obsidian-cinematic-word";
              span.textContent = syl.words || syl.text || "";
              span.dataset.startMs = String(syl.startTimeMs ?? startMs);
              el.appendChild(span);
            });
          } else {
            el.textContent = line.words || "";
          }
          if (Number.isFinite(startMs) && startMs >= 0 && Spicetify?.Player?.seek) {
            el.style.cursor = "pointer";
            el.addEventListener("click", () => Spicetify.Player.seek(startMs));
          }
          lyricsCol.appendChild(el);
          return { el, startTimeMs: startMs };
        });
      }
    }
  }

  function openCinematic() {
    if (typeof document === "undefined") return;
    if (cinematicEl) {
      closeCinematic();
      return;
    }

    const root = document.createElement("div");
    root.className = "obsidian-cinematic";
    root.setAttribute("data-mode", state.cinematicMode);
    root.setAttribute("data-bg", state.cinematicBg);
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", t("cinematic_title"));

    const topbar = document.createElement("div");
    topbar.className = "obsidian-cinematic-topbar obsidian-cinematic-chrome";

    const modeSeg = document.createElement("div");
    modeSeg.className = "obsidian-segmented";
    const modes = [["tv", t("opt_mode_tv")], ["lyrics", t("opt_mode_lyrics")], ["artwork", t("opt_mode_artwork")], ["clock", t("opt_mode_clock")]];
    const modeBtns = [];
    modes.forEach(([m, lbl]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `obsidian-seg-btn${state.cinematicMode === m ? " is-active" : ""}`;
      b.textContent = lbl;
      b.addEventListener("click", () => {
        scheduleApply({ ...state, cinematicMode: m }, true);
        root.setAttribute("data-mode", m);
        modeBtns.forEach((btn) => btn.classList.toggle("is-active", btn === b));
        populateCinematicStage(root);
      });
      modeBtns.push(b);
      modeSeg.appendChild(b);
    });

    const rightTop = document.createElement("div");
    rightTop.style.display = "flex";
    rightTop.style.gap = "8px";

    const fsBtn = document.createElement("button");
    fsBtn.type = "button";
    fsBtn.className = "obsidian-btn";
    fsBtn.innerHTML = ICONS.fullscreen;
    fsBtn.title = t("cinematic_fullscreen");
    fsBtn.addEventListener("click", () => {
      if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(() => {});
      else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    });

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = "obsidian-btn";
    exitBtn.textContent = `${t("cinematic_exit")} (Esc)`;
    exitBtn.addEventListener("click", closeCinematic);
    rightTop.append(fsBtn, exitBtn);
    topbar.append(modeSeg, rightTop);

    const stage = document.createElement("div");
    stage.className = "obsidian-cinematic-stage";

    const dock = document.createElement("div");
    dock.className = "obsidian-cinematic-dock obsidian-cinematic-chrome";

    const leftSpacer = document.createElement("div");
    const transport = document.createElement("div");
    transport.className = "obsidian-cinematic-transport";

    const btns = document.createElement("div");
    btns.className = "obsidian-cinematic-btns";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "obsidian-dock-btn";
    prevBtn.innerHTML = ICONS.prev;
    prevBtn.addEventListener("click", () => Spicetify?.Player?.back?.());

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "obsidian-cinematic-play";
    playBtn.innerHTML = Spicetify?.Player?.isPlaying?.() ? ICONS.pause : ICONS.play;
    playBtn.addEventListener("click", () => Spicetify?.Player?.togglePlay?.());

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "obsidian-dock-btn";
    nextBtn.innerHTML = ICONS.next;
    nextBtn.addEventListener("click", () => Spicetify?.Player?.next?.());

    btns.append(prevBtn, playBtn, nextBtn);

    const seekRow = document.createElement("div");
    seekRow.className = "obsidian-cinematic-seek-row";
    const elapsedEl = document.createElement("span");
    elapsedEl.textContent = "0:00";
    const seekInput = document.createElement("input");
    seekInput.type = "range";
    seekInput.min = "0";
    seekInput.max = "100";
    seekInput.value = "0";
    seekInput.addEventListener("input", () => {
      const dur = Spicetify?.Player?.getDuration?.() || 0;
      if (dur > 0 && Spicetify?.Player?.seek) Spicetify.Player.seek((Number(seekInput.value) / 100) * dur);
    });
    const totalEl = document.createElement("span");
    totalEl.textContent = "0:00";
    seekRow.append(elapsedEl, seekInput, totalEl);
    transport.append(btns, seekRow);

    const volWrap = document.createElement("div");
    volWrap.style.display = "flex";
    volWrap.style.alignItems = "center";
    volWrap.style.justifyContent = "flex-end";
    volWrap.style.gap = "8px";
    const volIcon = document.createElement("span");
    volIcon.innerHTML = ICONS.volume;
    const volInput = document.createElement("input");
    volInput.type = "range";
    volInput.min = "0";
    volInput.max = "100";
    volInput.value = String(Math.round((Spicetify?.Player?.getVolume?.() ?? 0.8) * 100));
    volInput.style.width = "100px";
    volInput.style.accentColor = "var(--obsidian-accent)";
    volInput.addEventListener("input", () => Spicetify?.Player?.setVolume?.(Number(volInput.value) / 100));
    volWrap.append(volIcon, volInput);

    dock.append(leftSpacer, transport, volWrap);
    root.append(topbar, stage, dock);
    root.addEventListener("mousemove", resetCinematicIdle);
    document.body.appendChild(root);
    cinematicEl = root;
    resetCinematicIdle();

    populateCinematicStage(root);

    cinematicTimer = window.setInterval(() => {
      if (!cinematicEl) return;
      const clock = root.querySelector(".obsidian-cinematic-clock");
      if (clock) clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      if (typeof Spicetify !== "undefined" && Spicetify.Player) {
        const prog = Spicetify.Player.getProgress?.() || 0;
        const dur = Spicetify.Player.getDuration?.() || 0;
        elapsedEl.textContent = formatTime(prog);
        totalEl.textContent = formatTime(dur);
        if (dur > 0) seekInput.value = String(Math.round((prog / dur) * 100));
        playBtn.innerHTML = Spicetify.Player.isPlaying?.() ? ICONS.pause : ICONS.play;

        if (cinematicLineEls.length > 0) {
          const activeIdx = findActiveLineIndex(cinematicLineEls, prog, state.cinematicOffsetMs);
          cinematicLineEls.forEach((entry, i) => {
            const active = i === activeIdx;
            const passed = activeIdx >= 0 && i < activeIdx;
            if (entry.el.classList.contains("is-active") !== active) {
              entry.el.classList.toggle("is-active", active);
              if (active) entry.el.scrollIntoView({ behavior: state.performanceMode ? "auto" : "smooth", block: "center" });
            }
            entry.el.classList.toggle("is-passed", passed);
            if (active && state.cinematicWordHighlight) {
              const adj = prog + state.cinematicOffsetMs;
              entry.el.querySelectorAll(".obsidian-cinematic-word").forEach((w) => {
                w.classList.toggle("is-lit", adj >= Number(w.dataset.startMs));
              });
            }
          });
        }
      }
    }, 220);
  }

  /* ------------------------------------------------------------------------
     Module 10: Command Palette (Ctrl+K)
     ------------------------------------------------------------------------ */
  let cmdEl = null;

  function closeCommandPalette() {
    if (cmdEl && cmdEl.parentNode) cmdEl.parentNode.removeChild(cmdEl);
    cmdEl = null;
  }

  function openCommandPalette() {
    if (typeof document === "undefined") return;
    if (cmdEl) {
      closeCommandPalette();
      return;
    }

    const actions = [
      { label: t("settings_title"), meta: t("cmd_cat_settings"), run: () => openSettings() },
      { label: t("open_cinematic"), meta: t("cmd_cat_settings"), run: () => openCinematic() },
      { label: t("act_perf"), meta: t("cmd_cat_settings"), run: () => scheduleApply({ ...state, performanceMode: !state.performanceMode }, true) },
      ...Object.keys({ ...BUILTIN_PRESETS, ...state.customPresets }).map((name) => ({
        label: BUILTIN_PRESETS[name] ? t(`preset_${name}_label`) : name,
        meta: t("cmd_cat_preset"),
        run: () => selectPreset(name),
      })),
      ...[["floating", t("opt_floating")], ["integrated", t("opt_integrated")], ["compact", t("opt_compact")], ["expanded", t("opt_expanded")]].map(([val, lbl]) => ({
        label: lbl,
        meta: t("cmd_cat_layout"),
        run: () => scheduleApply({ ...state, playerLayout: val }, true),
      })),
      { label: t("nav_home"), meta: t("cmd_cat_nav"), run: () => Spicetify?.Platform?.History?.push?.("/") },
      { label: t("nav_search"), meta: t("cmd_cat_nav"), run: () => Spicetify?.Platform?.History?.push?.("/search") },
      { label: t("nav_liked"), meta: t("cmd_cat_nav"), run: () => Spicetify?.Platform?.History?.push?.("/collection/tracks") },
      { label: t("nav_queue"), meta: t("cmd_cat_nav"), run: () => Spicetify?.Platform?.History?.push?.("/queue") },
      { label: t("nav_marketplace"), meta: t("cmd_cat_nav"), run: () => Spicetify?.Platform?.History?.push?.("/marketplace") },
      { label: t("act_playpause"), meta: t("cmd_cat_playback"), run: () => Spicetify?.Player?.togglePlay?.() },
      { label: t("act_next"), meta: t("cmd_cat_playback"), run: () => Spicetify?.Player?.next?.() },
      { label: t("act_prev"), meta: t("cmd_cat_playback"), run: () => Spicetify?.Player?.back?.() },
      { label: t("act_shuffle"), meta: t("cmd_cat_playback"), run: () => Spicetify?.Player?.toggleShuffle?.() },
    ];

    const backdrop = document.createElement("div");
    backdrop.className = "obsidian-cmd-backdrop";
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeCommandPalette();
    });

    const dialog = document.createElement("div");
    dialog.className = "obsidian-cmd-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", t("tip_command"));

    const input = document.createElement("input");
    input.type = "text";
    input.className = "obsidian-cmd-input";
    input.placeholder = t("cmd_placeholder");

    const list = document.createElement("div");
    list.className = "obsidian-cmd-list";

    let selectedIdx = 0;
    let filtered = actions;

    const renderList = () => {
      list.innerHTML = "";
      if (filtered.length === 0) {
        const empty = document.createElement("div");
        empty.style.padding = "14px";
        empty.style.color = "var(--obsidian-subtext)";
        empty.textContent = t("cmd_empty");
        list.appendChild(empty);
        return;
      }
      filtered.forEach((act, idx) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `obsidian-cmd-item${idx === selectedIdx ? " is-selected" : ""}`;
        const lbl = document.createElement("span");
        lbl.textContent = act.label;
        const meta = document.createElement("span");
        meta.className = "obsidian-cmd-meta";
        meta.textContent = act.meta;
        item.append(lbl, meta);
        item.addEventListener("click", () => {
          closeCommandPalette();
          act.run();
        });
        list.appendChild(item);
      });
    };

    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      filtered = q ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.meta.toLowerCase().includes(q)) : actions;
      selectedIdx = 0;
      renderList();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selectedIdx = Math.min(filtered.length - 1, selectedIdx + 1);
        renderList();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        selectedIdx = Math.max(0, selectedIdx - 1);
        renderList();
      } else if (e.key === "Enter" && filtered[selectedIdx]) {
        e.preventDefault();
        const act = filtered[selectedIdx];
        closeCommandPalette();
        act.run();
      }
    });

    renderList();
    dialog.append(input, list);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    cmdEl = backdrop;
    input.focus();
  }

  /* ------------------------------------------------------------------------
     Module 11: Settings Workspace (15 Categories, Contained in Main View)
     ------------------------------------------------------------------------ */
  let settingsEl = null;
  let activeCategory = "presets";
  let searchQuery = "";
  let showAdvancedJson = false;

  function closeSettings() {
    if (settingsEl && settingsEl.parentNode) settingsEl.parentNode.removeChild(settingsEl);
    settingsEl = null;
    const btn = document.querySelector(".obsidian-settings-trigger");
    if (btn) btn.classList.remove("is-active");
  }

  function createSwitch(checked, label, onChange) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "obsidian-switch";
    btn.setAttribute("role", "switch");
    btn.setAttribute("aria-checked", String(Boolean(checked)));
    btn.setAttribute("aria-label", label);
    const thumb = document.createElement("span");
    thumb.className = "obsidian-switch-thumb";
    btn.appendChild(thumb);
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-checked") !== "true";
      btn.setAttribute("aria-checked", String(next));
      onChange(next);
    });
    return btn;
  }

  function createSegmented(value, options, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "obsidian-segmented";
    const buttons = [];
    for (const [val, label] of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `obsidian-seg-btn${val === value ? " is-active" : ""}`;
      b.textContent = label;
      b.addEventListener("click", () => {
        buttons.forEach((item) => item.classList.toggle("is-active", item === b));
        onChange(val);
      });
      buttons.push(b);
      wrap.appendChild(b);
    }
    return wrap;
  }

  function createSelect(value, options, onChange) {
    const sel = document.createElement("select");
    sel.className = "obsidian-select";
    for (const [val, label] of options) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = label;
      if (val === value) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener("change", () => onChange(sel.value));
    return sel;
  }

  function createRange(value, min, max, step, unit, onChange) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "10px";
    const inp = document.createElement("input");
    inp.type = "range";
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    const readout = document.createElement("span");
    readout.className = "obsidian-tabular";
    readout.style.fontSize = "12.5px";
    readout.style.minWidth = "52px";
    readout.style.textAlign = "right";
    readout.textContent = `${value}${unit}`;
    inp.addEventListener("input", () => {
      readout.textContent = `${inp.value}${unit}`;
      onChange(Number(inp.value));
    });
    wrap.append(inp, readout);
    return wrap;
  }

  function createColorControl(value, onChange) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "8px";
    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = value;
    picker.style.width = "32px";
    picker.style.height = "30px";
    picker.style.border = "0";
    picker.style.background = "transparent";
    picker.style.cursor = "pointer";
    const hex = document.createElement("input");
    hex.type = "text";
    hex.className = "obsidian-input";
    hex.value = value;
    hex.style.width = "88px";
    picker.addEventListener("input", () => {
      hex.value = picker.value;
      onChange(picker.value);
    });
    hex.addEventListener("change", () => {
      const valid = normalizeHex(hex.value, value);
      hex.value = valid;
      picker.value = valid;
      onChange(valid);
    });
    wrap.append(picker, hex);
    return wrap;
  }

  function createTextControl(value, onChange) {
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "obsidian-input";
    inp.value = value;
    inp.style.width = "120px";
    inp.addEventListener("change", () => onChange(inp.value));
    return inp;
  }

  function buildAllRows() {
    const presetOpts = Object.keys({ ...BUILTIN_PRESETS, ...state.customPresets }).map((k) => [k, BUILTIN_PRESETS[k] ? t(`preset_${k}_label`) : k]);
    return [
      { cat: "general", label: t("lbl_artworkClick"), desc: t("desc_artworkClick"), control: () => createSelect(state.artworkClickAction, [["navigate", t("opt_navigate")], ["cinematic", t("opt_cinematic")], ["fullscreen", t("opt_fullscreen")]], (v) => scheduleApply({ ...state, artworkClickAction: v }, true)) },
      { cat: "general", label: t("lbl_autoDayNight"), desc: t("desc_autoDayNight"), control: () => createSwitch(state.autoDayNight, t("lbl_autoDayNight"), (v) => { scheduleApply({ ...state, autoDayNight: v }, true); checkDayNightPreset(); }) },
      { cat: "general", label: t("lbl_dayPreset"), desc: t("desc_dayPreset"), control: () => createSelect(state.dayPreset, presetOpts, (v) => scheduleApply({ ...state, dayPreset: v }, true)) },
      { cat: "general", label: t("lbl_nightPreset"), desc: t("desc_nightPreset"), control: () => createSelect(state.nightPreset, presetOpts, (v) => scheduleApply({ ...state, nightPreset: v }, true)) },

      { cat: "appearance", label: t("lbl_accentColor"), desc: t("desc_accentColor"), control: () => createColorControl(state.accentColor, (v) => scheduleApply({ ...state, accentColor: v }, true)) },
      { cat: "appearance", label: t("lbl_backgroundColor"), desc: t("desc_backgroundColor"), control: () => createColorControl(state.backgroundColor, (v) => scheduleApply({ ...state, backgroundColor: v }, true)) },
      { cat: "appearance", label: t("lbl_surfaceBrightness"), desc: t("desc_surfaceBrightness"), control: () => createRange(state.surfaceBrightness, -20, 30, 2, "%", (v) => scheduleApply({ ...state, surfaceBrightness: v }, true)) },
      { cat: "appearance", label: t("lbl_borderRadius"), desc: t("desc_borderRadius"), control: () => createRange(state.borderRadius, 0, 20, 2, "px", (v) => scheduleApply({ ...state, borderRadius: v }, true)) },
      { cat: "appearance", label: t("lbl_panelSpacing"), desc: t("desc_panelSpacing"), control: () => createRange(state.panelSpacing, 6, 16, 1, "px", (v) => scheduleApply({ ...state, panelSpacing: v }, true)) },
      { cat: "appearance", label: t("lbl_gridGap"), desc: t("desc_gridGap"), control: () => createRange(state.gridGap, 12, 22, 1, "px", (v) => scheduleApply({ ...state, gridGap: v }, true)) },
      { cat: "appearance", label: t("lbl_headerStyle"), desc: t("desc_headerStyle"), control: () => createSegmented(state.headerStyle, [["native", t("opt_native")], ["muted", t("opt_muted")], ["dark", t("opt_dark")]], (v) => scheduleApply({ ...state, headerStyle: v }, true)) },
      { cat: "appearance", label: t("lbl_glassEffects"), desc: t("desc_glassEffects"), control: () => createSwitch(state.glassEffects, t("lbl_glassEffects"), (v) => scheduleApply({ ...state, glassEffects: v }, true)) },
      { cat: "appearance", label: t("lbl_glowIntensity"), desc: t("desc_glowIntensity"), control: () => createRange(state.glowIntensity, 0, 1.5, 0.05, "x", (v) => scheduleApply({ ...state, glowIntensity: v }, true)) },

      { cat: "navigation", label: t("lbl_cmdPaletteEnabled"), desc: t("desc_cmdPaletteEnabled"), control: () => createSwitch(state.cmdPaletteEnabled, t("lbl_cmdPaletteEnabled"), (v) => scheduleApply({ ...state, cmdPaletteEnabled: v }, true)) },

      { cat: "library", label: t("lbl_density"), desc: t("desc_density"), control: () => createSegmented(state.density, [["compact", t("opt_compact")], ["comfortable", t("opt_comfortable")], ["spacious", t("opt_spacious")]], (v) => scheduleApply({ ...state, density: v }, true)) },
      { cat: "library", label: t("lbl_sidebarStyle"), desc: t("desc_sidebarStyle"), control: () => createSegmented(state.sidebarStyle, [["layered", t("opt_layered")], ["flat", t("opt_flat")], ["minimal", t("opt_minimal")]], (v) => scheduleApply({ ...state, sidebarStyle: v }, true)) },
      { cat: "library", label: t("lbl_sidebarWidth"), desc: t("desc_sidebarWidth"), control: () => createRange(state.sidebarWidth, 0, 420, 10, "px", (v) => scheduleApply({ ...state, sidebarWidth: v }, true)) },
      { cat: "library", label: t("lbl_hidePodcasts"), desc: t("desc_hidePodcasts"), control: () => createSwitch(state.hidePodcasts, t("lbl_hidePodcasts"), (v) => scheduleApply({ ...state, hidePodcasts: v }, true)) },

      { cat: "playbackCenter", label: t("lbl_rightSidebarWidth"), desc: t("desc_rightSidebarWidth"), control: () => createRange(state.rightSidebarWidth, 0, 460, 10, "px", (v) => scheduleApply({ ...state, rightSidebarWidth: v }, true)) },
      { cat: "playbackCenter", label: t("lbl_npvAbout"), desc: t("desc_npvAbout"), control: () => createSwitch(state.npvAbout, t("lbl_npvAbout"), (v) => scheduleApply({ ...state, npvAbout: v }, true)) },
      { cat: "playbackCenter", label: t("lbl_npvCredits"), desc: t("desc_npvCredits"), control: () => createSwitch(state.npvCredits, t("lbl_npvCredits"), (v) => scheduleApply({ ...state, npvCredits: v }, true)) },
      { cat: "playbackCenter", label: t("lbl_npvRelated"), desc: t("desc_npvRelated"), control: () => createSwitch(state.npvRelated, t("lbl_npvRelated"), (v) => scheduleApply({ ...state, npvRelated: v }, true)) },
      { cat: "playbackCenter", label: t("lbl_pcLyricsSize"), desc: t("desc_pcLyricsSize"), control: () => createRange(state.pcLyricsSize, 14, 26, 1, "px", (v) => scheduleApply({ ...state, pcLyricsSize: v }, true)) },

      { cat: "playbackDock", label: t("lbl_playerLayout"), desc: t("desc_playerLayout"), control: () => createSegmented(state.playerLayout, [["floating", t("opt_floating")], ["integrated", t("opt_integrated")], ["compact", t("opt_compact")], ["expanded", t("opt_expanded")]], (v) => scheduleApply({ ...state, playerLayout: v }, true)) },
      { cat: "playbackDock", label: t("lbl_artworkSize"), desc: t("desc_artworkSize"), control: () => createRange(state.artworkSize, 56, 72, 2, "px", (v) => scheduleApply({ ...state, artworkSize: v }, true)) },
      { cat: "playbackDock", label: t("lbl_playSize"), desc: t("desc_playSize"), control: () => createRange(state.playButtonSize, 44, 52, 2, "px", (v) => scheduleApply({ ...state, playButtonSize: v }, true)) },
      { cat: "playbackDock", label: t("lbl_dynamicColors"), desc: t("desc_dynamicColors"), control: () => createSelect(state.dynamicColors, [["off", t("opt_off")], ["ambient", t("opt_ambient")], ["accent", t("opt_accent")], ["both", t("opt_both")]], (v) => { scheduleApply({ ...state, dynamicColors: v }, true); updateDynamicTrackColor(); }) },

      { cat: "cinematic", label: t("lbl_cinematicMode"), desc: t("desc_cinematicMode"), control: () => createSelect(state.cinematicMode, [["tv", t("opt_mode_tv")], ["lyrics", t("opt_mode_lyrics")], ["artwork", t("opt_mode_artwork")], ["clock", t("opt_mode_clock")]], (v) => scheduleApply({ ...state, cinematicMode: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicBg"), desc: t("desc_cinematicBg"), control: () => createSelect(state.cinematicBg, [["amoled", t("opt_bg_amoled")], ["static", t("opt_bg_static")], ["ambient", t("opt_bg_ambient")], ["blurred", t("opt_bg_blurred")], ["dark", t("opt_bg_dark")]], (v) => scheduleApply({ ...state, cinematicBg: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicStaticColor"), desc: t("desc_cinematicStaticColor"), control: () => createColorControl(state.cinematicStaticColor, (v) => scheduleApply({ ...state, cinematicStaticColor: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicAlign"), desc: t("desc_cinematicAlign"), control: () => createSegmented(state.cinematicAlign, [["left", t("opt_left")], ["center", t("opt_center")]], (v) => scheduleApply({ ...state, cinematicAlign: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicFontSize"), desc: t("desc_cinematicFontSize"), control: () => createRange(state.cinematicFontSize, 28, 80, 2, "px", (v) => scheduleApply({ ...state, cinematicFontSize: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicLineHeight"), desc: t("desc_cinematicLineHeight"), control: () => createRange(state.cinematicLineHeight, 1.2, 1.9, 0.05, "", (v) => scheduleApply({ ...state, cinematicLineHeight: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicInactiveOpacity"), desc: t("desc_cinematicInactiveOpacity"), control: () => createRange(state.cinematicInactiveOpacity, 0.15, 0.65, 0.05, "", (v) => scheduleApply({ ...state, cinematicInactiveOpacity: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicOffset"), desc: t("desc_cinematicOffset"), control: () => createRange(state.cinematicOffsetMs, -2000, 2000, 50, "ms", (v) => scheduleApply({ ...state, cinematicOffsetMs: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicIdleSec"), desc: t("desc_cinematicIdleSec"), control: () => createRange(state.cinematicIdleSec, 0, 15, 1, "s", (v) => scheduleApply({ ...state, cinematicIdleSec: v }, true)) },
      { cat: "cinematic", label: t("lbl_cinematicWordHighlight"), desc: t("desc_cinematicWordHighlight"), control: () => createSwitch(state.cinematicWordHighlight, t("lbl_cinematicWordHighlight"), (v) => scheduleApply({ ...state, cinematicWordHighlight: v }, true)) },

      { cat: "typography", label: t("lbl_typography"), desc: t("desc_typography"), control: () => createSelect(state.typography, [["segoe", t("opt_segoe")], ["inter", t("opt_inter")], ["geometric", t("opt_geometric")], ["mono", t("opt_mono")]], (v) => scheduleApply({ ...state, typography: v }, true)) },
      { cat: "typography", label: t("lbl_fontSize"), desc: t("desc_fontSize"), control: () => createRange(state.fontSize, 12, 17, 1, "px", (v) => scheduleApply({ ...state, fontSize: v }, true)) },

      { cat: "accessibility", label: t("lbl_textContrast"), desc: t("desc_textContrast"), control: () => createSegmented(state.textContrast, [["standard", t("opt_standard")], ["high", t("opt_high")], ["soft", t("opt_soft")]], (v) => scheduleApply({ ...state, textContrast: v }, true)) },
      { cat: "accessibility", label: t("lbl_focusRing"), desc: t("desc_focusRing"), control: () => createSegmented(state.focusRing, [["normal", t("opt_normal")], ["high", t("opt_high")]], (v) => scheduleApply({ ...state, focusRing: v }, true)) },
      { cat: "accessibility", label: t("lbl_scrollbarStyle"), desc: t("desc_scrollbarStyle"), control: () => createSegmented(state.scrollbarStyle, [["thin", t("opt_thin")], ["minimal", t("opt_minimal")], ["hidden", t("opt_hidden")]], (v) => scheduleApply({ ...state, scrollbarStyle: v }, true)) },

      { cat: "performance", label: t("lbl_performanceMode"), desc: t("desc_performanceMode"), control: () => createSwitch(state.performanceMode, t("lbl_performanceMode"), (v) => scheduleApply({ ...state, performanceMode: v }, true)) },
      { cat: "performance", label: t("lbl_animationsEnabled"), desc: t("desc_animationsEnabled"), control: () => createSwitch(state.animationsEnabled, t("lbl_animationsEnabled"), (v) => scheduleApply({ ...state, animationsEnabled: v }, true)) },
      { cat: "performance", label: t("lbl_animationSpeed"), desc: t("desc_animationSpeed"), control: () => createSelect(state.animationSpeed, [["instant", t("opt_instant")], ["fast", t("opt_fast")], ["snappy", t("opt_snappy")], ["balanced", t("opt_balanced")]], (v) => scheduleApply({ ...state, animationSpeed: v }, true)) },

      { cat: "shortcuts", label: t("lbl_shortcutSettings"), desc: t("desc_shortcutSettings"), control: () => createTextControl(state.shortcutSettings, (v) => scheduleApply({ ...state, shortcutSettings: v }, true)) },
      { cat: "shortcuts", label: t("lbl_shortcutCinematic"), desc: t("desc_shortcutCinematic"), control: () => createTextControl(state.shortcutCinematic, (v) => scheduleApply({ ...state, shortcutCinematic: v }, true)) },
      { cat: "shortcuts", label: t("lbl_shortcutCommand"), desc: t("desc_shortcutCommand"), control: () => createTextControl(state.shortcutCommand, (v) => scheduleApply({ ...state, shortcutCommand: v }, true)) },

      { cat: "language", label: t("lbl_language"), desc: t("desc_language"), control: () => createSelect(state.language, [["auto", t("opt_auto")], ["en-US", t("opt_en")], ["pl-PL", t("opt_pl")]], (v) => { scheduleApply({ ...state, language: v }, true); closeSettings(); openSettings(); }) },
    ];
  }

  function renderRow(rowDef) {
    const row = document.createElement("div");
    row.className = "obsidian-row";
    const info = document.createElement("div");
    info.className = "obsidian-row-info";
    const lbl = document.createElement("div");
    lbl.className = "obsidian-row-label";
    lbl.textContent = rowDef.label;
    const desc = document.createElement("div");
    desc.className = "obsidian-row-desc";
    desc.textContent = rowDef.desc;
    info.append(lbl, desc);
    const ctrl = document.createElement("div");
    ctrl.className = "obsidian-row-control";
    ctrl.appendChild(rowDef.control());
    row.append(info, ctrl);
    return row;
  }

  function renderPresetTile(key, p, isCustom, onRefresh) {
    const tile = document.createElement("div");
    tile.className = `obsidian-preset-tile${state.preset === key ? " is-active" : ""}`;
    tile.setAttribute("role", "button");
    tile.tabIndex = 0;

    const mini = document.createElement("div");
    mini.className = "obsidian-mini-app";
    mini.style.backgroundColor = p.bg;
    const side = document.createElement("div");
    side.className = "obsidian-mini-side";
    side.style.backgroundColor = p.surface1;
    const main = document.createElement("div");
    main.className = "obsidian-mini-main";
    main.style.backgroundColor = p.surface2;
    const art = document.createElement("div");
    art.className = "obsidian-mini-art";
    art.style.background = `linear-gradient(135deg, ${p.accent}, ${p.surface3})`;
    const lines = document.createElement("div");
    lines.className = "obsidian-mini-lines";
    const l1 = document.createElement("div");
    l1.className = "obsidian-mini-line";
    l1.style.width = "72%";
    l1.style.backgroundColor = p.text;
    const l2 = document.createElement("div");
    l2.className = "obsidian-mini-line";
    l2.style.width = "48%";
    l2.style.backgroundColor = p.subtext;
    lines.append(l1, l2);
    main.append(art, lines);

    const dock = document.createElement("div");
    dock.className = "obsidian-mini-dock";
    dock.style.backgroundColor = p.surface1;
    const d1 = document.createElement("span");
    d1.className = "obsidian-mini-dot";
    d1.style.backgroundColor = p.subtext;
    const d2 = document.createElement("span");
    d2.className = "obsidian-mini-dot";
    d2.style.backgroundColor = p.accent;
    const d3 = document.createElement("span");
    d3.className = "obsidian-mini-dot";
    d3.style.backgroundColor = p.subtext;
    dock.append(d1, d2, d3);

    mini.append(side, main, dock);

    const nameEl = document.createElement("div");
    nameEl.style.fontWeight = "600";
    nameEl.style.fontSize = "13.5px";
    nameEl.textContent = isCustom ? key : t(`preset_${key}_label`);

    const descEl = document.createElement("div");
    descEl.style.fontSize = "12px";
    descEl.style.color = "var(--obsidian-subtext)";
    descEl.textContent = isCustom ? p.accent : t(`preset_${key}_desc`);

    tile.append(mini, nameEl, descEl);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "6px";
    actions.style.flexWrap = "wrap";

    const dupBtn = document.createElement("button");
    dupBtn.type = "button";
    dupBtn.className = "obsidian-btn";
    dupBtn.style.padding = "4px 8px";
    dupBtn.style.fontSize = "11.5px";
    dupBtn.textContent = t("btn_duplicate");
    dupBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const baseName = `${key} Copy`;
      const name = typeof window !== "undefined" && window.prompt ? window.prompt(t("prompt_preset_name"), baseName) : baseName;
      if (!name || !name.trim() || BUILTIN_PRESETS[name.trim()]) return;
      const safeKey = name.trim().slice(0, 32);
      const nextCustom = { ...state.customPresets, [safeKey]: { ...p } };
      scheduleApply({ ...state, customPresets: nextCustom, preset: safeKey }, true);
      notify(t("notif_preset_saved"));
      onRefresh();
    });
    actions.appendChild(dupBtn);

    if (isCustom) {
      const renBtn = document.createElement("button");
      renBtn.type = "button";
      renBtn.className = "obsidian-btn";
      renBtn.style.padding = "4px 8px";
      renBtn.style.fontSize = "11.5px";
      renBtn.textContent = t("btn_rename");
      renBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextName = typeof window !== "undefined" && window.prompt ? window.prompt(t("prompt_preset_name"), key) : "";
        if (!nextName || !nextName.trim() || BUILTIN_PRESETS[nextName.trim()]) return;
        const safeKey = nextName.trim().slice(0, 32);
        if (safeKey === key) return;
        const nextCustom = { ...state.customPresets };
        nextCustom[safeKey] = nextCustom[key];
        delete nextCustom[key];
        scheduleApply({ ...state, customPresets: nextCustom, preset: state.preset === key ? safeKey : state.preset }, true);
        notify(t("notif_preset_saved"));
        onRefresh();
      });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "obsidian-btn obsidian-btn-danger";
      del.style.padding = "4px 8px";
      del.style.fontSize = "11.5px";
      del.textContent = t("btn_delete");
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextCustom = { ...state.customPresets };
        delete nextCustom[key];
        scheduleApply({ ...state, customPresets: nextCustom, preset: state.preset === key ? "Obsidian" : state.preset }, true);
        notify(t("notif_preset_deleted"));
        onRefresh();
      });
      actions.append(renBtn, del);
    }
    tile.appendChild(actions);

    const activate = () => {
      selectPreset(key);
      onRefresh();
    };
    tile.addEventListener("click", activate);
    tile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
    return tile;
  }

  function renderCategoryContent(contentEl, titleEl) {
    contentEl.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();

    if (q) {
      titleEl.textContent = t("settings_title");
      const matches = buildAllRows().filter((r) => r.label.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q));
      if (matches.length === 0) {
        const empty = document.createElement("div");
        empty.style.color = "var(--obsidian-subtext)";
        empty.textContent = t("settings_no_results");
        contentEl.appendChild(empty);
        return;
      }
      matches.forEach((r) => contentEl.appendChild(renderRow(r)));
      return;
    }

    titleEl.textContent = t(`cat_${activeCategory}`);

    if (activeCategory === "presets") {
      const grid = document.createElement("div");
      grid.className = "obsidian-preset-grid";
      for (const [k, p] of Object.entries(BUILTIN_PRESETS)) {
        grid.appendChild(renderPresetTile(k, p, false, () => renderCategoryContent(contentEl, titleEl)));
      }
      for (const [k, p] of Object.entries(state.customPresets)) {
        grid.appendChild(renderPresetTile(k, p, true, () => renderCategoryContent(contentEl, titleEl)));
      }
      contentEl.appendChild(grid);

      const bar = document.createElement("div");
      bar.style.display = "flex";
      bar.style.gap = "10px";
      bar.style.flexWrap = "wrap";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "obsidian-btn obsidian-btn-primary";
      saveBtn.textContent = t("btn_create_preset");
      saveBtn.addEventListener("click", () => {
        const name = typeof window !== "undefined" && window.prompt ? window.prompt(t("prompt_preset_name"), `Custom ${Object.keys(state.customPresets).length + 1}`) : "";
        if (!name || !name.trim() || BUILTIN_PRESETS[name.trim()]) return;
        const p = getPresetObject(state.preset, state);
        const nextCustom = {
          ...state.customPresets,
          [name.trim().slice(0, 32)]: { ...p, bg: state.backgroundColor, accent: state.accentColor },
        };
        scheduleApply({ ...state, customPresets: nextCustom, preset: name.trim().slice(0, 32) }, true);
        notify(t("notif_preset_saved"));
        renderCategoryContent(contentEl, titleEl);
      });

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "obsidian-btn";
      restoreBtn.textContent = t("btn_restore_presets");
      restoreBtn.addEventListener("click", () => {
        selectPreset("Obsidian");
        renderCategoryContent(contentEl, titleEl);
      });

      bar.append(saveBtn, restoreBtn);
      contentEl.appendChild(bar);
      return;
    }

    if (activeCategory === "backup") {
      const fileBtns = document.createElement("div");
      fileBtns.style.display = "flex";
      fileBtns.style.gap = "8px";
      fileBtns.style.flexWrap = "wrap";

      const expBtn = document.createElement("button");
      expBtn.type = "button";
      expBtn.className = "obsidian-btn obsidian-btn-primary";
      expBtn.textContent = t("btn_export_file");
      expBtn.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `obsidian-${VERSION}-config.json`;
        a.click();
        URL.revokeObjectURL(url);
      });

      const impInput = document.createElement("input");
      impInput.type = "file";
      impInput.accept = "application/json,.json";
      impInput.style.display = "none";
      impInput.addEventListener("change", () => {
        const file = impInput.files && impInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || ""));
            scheduleApply(parsed, true);
            notify(t("notif_imported"));
            renderCategoryContent(contentEl, titleEl);
          } catch {
            notify(t("notif_invalid_json"), true);
          }
        };
        reader.readAsText(file);
      });

      const impBtn = document.createElement("button");
      impBtn.type = "button";
      impBtn.className = "obsidian-btn";
      impBtn.textContent = t("btn_import_file");
      impBtn.addEventListener("click", () => impInput.click());

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "obsidian-btn";
      copyBtn.textContent = t("btn_copy_json");
      copyBtn.addEventListener("click", () => {
        if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(state, null, 2)).then(() => notify(t("notif_copied")));
      });

      const rawBtn = document.createElement("button");
      rawBtn.type = "button";
      rawBtn.className = "obsidian-btn";
      rawBtn.textContent = t("btn_toggle_raw");
      rawBtn.addEventListener("click", () => {
        showAdvancedJson = !showAdvancedJson;
        renderCategoryContent(contentEl, titleEl);
      });

      fileBtns.append(expBtn, impBtn, impInput, copyBtn, rawBtn);
      contentEl.appendChild(renderRow({ label: t("lbl_backupFile"), desc: t("desc_backupFile"), control: () => fileBtns }));

      if (showAdvancedJson) {
        const ta = document.createElement("textarea");
        ta.className = "obsidian-textarea";
        ta.value = JSON.stringify(state, null, 2);
        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "obsidian-btn obsidian-btn-primary";
        applyBtn.style.alignSelf = "flex-start";
        applyBtn.style.marginTop = "8px";
        applyBtn.textContent = t("btn_apply_json");
        applyBtn.addEventListener("click", () => {
          try {
            scheduleApply(JSON.parse(ta.value), true);
            notify(t("notif_imported"));
          } catch {
            notify(t("notif_invalid_json"), true);
          }
        });
        contentEl.append(ta, applyBtn);
      }

      const catResetWrap = document.createElement("div");
      catResetWrap.style.display = "flex";
      catResetWrap.style.gap = "8px";
      let selectedCat = "appearance";
      const catSel = createSelect(selectedCat, Object.keys(CATEGORY_KEYS).map((k) => [k, t(`cat_${k}`)]), (v) => { selectedCat = v; });
      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = "obsidian-btn";
      catBtn.textContent = t("btn_reset_cat");
      catBtn.addEventListener("click", () => {
        const next = { ...state };
        (CATEGORY_KEYS[selectedCat] || []).forEach((k) => { next[k] = DEFAULT_CONFIG[k]; });
        scheduleApply(next, true);
        notify(t("notif_cat_reset"));
      });
      catResetWrap.append(catSel, catBtn);
      contentEl.appendChild(renderRow({ label: t("lbl_resetCategory"), desc: t("desc_resetCategory"), control: () => catResetWrap }));

      const resetAllBtn = document.createElement("button");
      resetAllBtn.type = "button";
      resetAllBtn.className = "obsidian-btn obsidian-btn-danger";
      resetAllBtn.textContent = t("btn_reset_all");
      resetAllBtn.addEventListener("click", () => {
        if (typeof window !== "undefined" && window.confirm && !window.confirm(t("confirm_reset_all"))) return;
        scheduleApply(DEFAULT_CONFIG, true);
        notify(t("notif_reset_done"));
        closeSettings();
        openSettings();
      });
      contentEl.appendChild(renderRow({ label: t("lbl_resetAll"), desc: t("desc_resetAll"), control: () => resetAllBtn }));
      return;
    }

    if (activeCategory === "about") {
      const p = document.createElement("p");
      p.style.color = "var(--obsidian-subtext)";
      p.style.lineHeight = "1.6";
      p.style.maxWidth = "600px";
      p.textContent = t("about_desc");
      const meta = document.createElement("div");
      meta.style.fontSize = "13px";
      meta.style.color = "var(--obsidian-muted)";
      meta.textContent = `Version ${VERSION} (${RELEASE_NAME}) • Schema v${SCHEMA_VERSION}`;
      contentEl.append(p, meta);
      return;
    }

    buildAllRows().filter((r) => r.cat === activeCategory).forEach((r) => contentEl.appendChild(renderRow(r)));

    if (activeCategory === "cinematic") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "obsidian-btn obsidian-btn-primary";
      btn.style.alignSelf = "flex-start";
      btn.style.marginTop = "12px";
      btn.textContent = t("open_cinematic");
      btn.addEventListener("click", () => {
        closeSettings();
        openCinematic();
      });
      contentEl.appendChild(btn);
    }

    if (activeCategory === "navigation") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "obsidian-btn";
      btn.style.alignSelf = "flex-start";
      btn.style.marginTop = "12px";
      btn.textContent = t("open_cmd_palette");
      btn.addEventListener("click", openCommandPalette);
      contentEl.appendChild(btn);
    }
  }

  function openSettings() {
    if (typeof document === "undefined") return;
    if (settingsEl) {
      closeSettings();
      return;
    }
    const host = document.querySelector(".Root__main-view") || document.body;
    const ws = document.createElement("section");
    ws.className = "obsidian-settings-workspace";
    ws.setAttribute("role", "region");
    ws.setAttribute("aria-label", t("settings_title"));

    const sidebar = document.createElement("aside");
    sidebar.className = "obsidian-settings-sidebar";

    const brand = document.createElement("div");
    brand.className = "obsidian-settings-brand";
    const h2 = document.createElement("h2");
    h2.textContent = t("app_name");
    const ver = document.createElement("span");
    ver.className = "obsidian-settings-version";
    ver.textContent = `v${VERSION}`;
    brand.append(h2, ver);

    const search = document.createElement("input");
    search.type = "search";
    search.className = "obsidian-settings-search";
    search.placeholder = t("settings_search");
    search.value = searchQuery;

    const nav = document.createElement("nav");
    nav.className = "obsidian-settings-nav";

    const main = document.createElement("div");
    main.className = "obsidian-settings-main";

    const topbar = document.createElement("div");
    topbar.className = "obsidian-settings-topbar";
    const titleEl = document.createElement("h1");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "obsidian-btn";
    closeBtn.textContent = t("close");
    closeBtn.addEventListener("click", closeSettings);
    topbar.append(titleEl, closeBtn);

    const contentEl = document.createElement("div");
    contentEl.className = "obsidian-settings-content";

    const categories = [
      "general", "appearance", "presets", "navigation", "library",
      "playbackCenter", "playbackDock", "cinematic", "typography",
      "accessibility", "performance", "shortcuts", "language", "backup", "about",
    ];
    const navBtns = [];
    categories.forEach((cat, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `obsidian-nav-btn${activeCategory === cat ? " is-active" : ""}`;
      btn.textContent = t(`cat_${cat}`);
      btn.addEventListener("click", () => {
        activeCategory = cat;
        searchQuery = "";
        search.value = "";
        navBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderCategoryContent(contentEl, titleEl);
      });
      btn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" && navBtns[idx + 1]) navBtns[idx + 1].focus();
        if (e.key === "ArrowUp" && navBtns[idx - 1]) navBtns[idx - 1].focus();
      });
      navBtns.push(btn);
      nav.appendChild(btn);
    });

    search.addEventListener("input", () => {
      searchQuery = search.value;
      renderCategoryContent(contentEl, titleEl);
    });

    sidebar.append(brand, search, nav);
    main.append(topbar, contentEl);
    ws.append(sidebar, main);
    renderCategoryContent(contentEl, titleEl);
    host.appendChild(ws);
    settingsEl = ws;

    const trigger = document.querySelector(".obsidian-settings-trigger");
    if (trigger) trigger.classList.add("is-active");
  }

  /* ------------------------------------------------------------------------
     Module 12: Runtime Lifecycle, Shortcuts, Day/Night & Dock Integration
     ------------------------------------------------------------------------ */
  function matchesShortcut(e, shortcut) {
    if (!shortcut) return false;
    const parts = shortcut.toLowerCase().split("+").map((s) => s.trim());
    const key = parts[parts.length - 1];
    return (
      e.key.toLowerCase() === key &&
      e.altKey === parts.includes("alt") &&
      e.ctrlKey === parts.includes("ctrl") &&
      e.shiftKey === parts.includes("shift")
    );
  }

  function checkDayNightPreset() {
    if (!state.autoDayNight) return;
    const hour = new Date().getHours();
    const target = hour >= 7 && hour < 19 ? state.dayPreset : state.nightPreset;
    if (target && target !== state.preset) selectPreset(target);
  }

  function updateDynamicTrackColor() {
    if (typeof Spicetify === "undefined" || !Spicetify.Player?.data?.item) return;
    const needed = state.preset === "Dynamic" || state.dynamicColors !== "off" || state.cinematicBg === "ambient";
    if (!needed || state.performanceMode) {
      dynamicAccentHex = null;
      scheduleApply(state, false);
      return;
    }
    const meta = Spicetify.Player.data.item.metadata || {};
    extractColorFromImage(meta.image_url || meta.image_large_url || meta.image_small_url, (hex) => {
      dynamicAccentHex = hex;
      scheduleApply(state, false);
    });
  }

  function injectChromeControls() {
    if (typeof document === "undefined") return false;
    let ready = false;

    const navTarget = document.querySelector(".main-globalNav-rightSection") || document.querySelector(".main-topBar-topbarContentRight");
    if (navTarget && !document.querySelector(".obsidian-nav-actions")) {
      const group = document.createElement("div");
      group.className = "obsidian-nav-actions";

      const cmdBtn = document.createElement("button");
      cmdBtn.type = "button";
      cmdBtn.className = "obsidian-nav-trigger";
      cmdBtn.title = `${t("tip_command")} (${state.shortcutCommand})`;
      cmdBtn.setAttribute("aria-label", t("tip_command"));
      cmdBtn.innerHTML = ICONS.command;
      cmdBtn.addEventListener("click", openCommandPalette);

      const cineBtn = document.createElement("button");
      cineBtn.type = "button";
      cineBtn.className = "obsidian-nav-trigger obsidian-cinematic-trigger";
      cineBtn.title = `${t("tip_cinematic")} (${state.shortcutCinematic})`;
      cineBtn.setAttribute("aria-label", t("tip_cinematic"));
      cineBtn.innerHTML = ICONS.tv;
      cineBtn.addEventListener("click", openCinematic);

      const setBtn = document.createElement("button");
      setBtn.type = "button";
      setBtn.className = "obsidian-nav-trigger obsidian-settings-trigger";
      setBtn.title = `${t("tip_settings")} (${state.shortcutSettings})`;
      setBtn.setAttribute("aria-label", t("tip_settings"));
      setBtn.innerHTML = ICONS.settings;
      setBtn.addEventListener("click", openSettings);

      group.append(cmdBtn, cineBtn, setBtn);
      navTarget.prepend(group);
      ready = true;
    }

    const dockRight = document.querySelector(".main-nowPlayingBar-extraControls");
    if (dockRight && !dockRight.querySelector(".obsidian-dock-cinematic")) {
      const dockCine = document.createElement("button");
      dockCine.type = "button";
      dockCine.className = "obsidian-dock-btn obsidian-dock-cinematic";
      dockCine.title = `${t("tip_cinematic")} (${state.shortcutCinematic})`;
      dockCine.setAttribute("aria-label", t("tip_cinematic"));
      dockCine.innerHTML = ICONS.tv;
      dockCine.addEventListener("click", openCinematic);
      dockRight.prepend(dockCine);
    }

    enhanceRightSidebar();
    return ready || Boolean(document.querySelector(".obsidian-nav-actions"));
  }

  function initRuntime() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    applyConfigImmediate(state);
    checkDayNightPreset();

    const onKeyDown = (e) => {
      if (cinematicEl) resetCinematicIdle();
      if (e.key === "Escape") {
        if (cmdEl) return closeCommandPalette();
        if (cinematicEl) return closeCinematic();
        if (settingsEl) return closeSettings();
      }
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;

      if (state.cmdPaletteEnabled && matchesShortcut(e, state.shortcutCommand)) {
        e.preventDefault();
        openCommandPalette();
      } else if (matchesShortcut(e, state.shortcutSettings)) {
        e.preventDefault();
        openSettings();
      } else if (matchesShortcut(e, state.shortcutCinematic)) {
        e.preventDefault();
        openCinematic();
      }
    };

    const onFullscreenChange = () => {
      document.documentElement.classList.toggle("obsidian-fullscreen", Boolean(document.fullscreenElement));
    };

    const onDocumentClick = (e) => {
      const art = e.target?.closest?.(".main-nowPlayingWidget-coverArt");
      if (!art || state.artworkClickAction === "navigate") return;
      e.preventDefault();
      e.stopPropagation();
      if (state.artworkClickAction === "cinematic") openCinematic();
      else if (state.artworkClickAction === "fullscreen") {
        const fsBtn = document.querySelector('[data-testid="fullscreen-mode-button"]');
        if (fsBtn) fsBtn.click();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("click", onDocumentClick, true);

    const dayNightTimer = window.setInterval(checkDayNightPreset, 60000);

    let observer = null;
    let observerTimer = 0;
    if (!injectChromeControls() && typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(() => {
        if (injectChromeControls() && observer) {
          observer.disconnect();
          observer = null;
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      observerTimer = window.setTimeout(() => {
        if (observer) {
          observer.disconnect();
          observer = null;
        }
      }, 10000);
    }

    let retryCount = 0;
    let retryTimer = 0;
    let songChangeBound = false;

    const onSongChange = () => {
      cachedLyricsTrackId = "";
      cachedLyricsLines = null;
      updateDynamicTrackColor();
      if (cinematicEl) populateCinematicStage(cinematicEl);
      if (pcLyricsPane) {
        const sidebar = document.querySelector(".Root__right-sidebar");
        if (sidebar) renderPcLyrics(sidebar);
      }
    };

    const bindSpicetify = () => {
      if (typeof Spicetify === "undefined" || !Spicetify.Player) {
        if (retryCount < 40) {
          retryCount += 1;
          retryTimer = window.setTimeout(bindSpicetify, 150);
        }
        return;
      }
      if (!songChangeBound && Spicetify.Player.addEventListener) {
        Spicetify.Player.addEventListener("songchange", onSongChange);
        songChangeBound = true;
        updateDynamicTrackColor();
      }
      if (Spicetify.Menu && typeof Spicetify.Menu.Item === "function") {
        new Spicetify.Menu.Item(t("settings_title"), false, openSettings).register();
        new Spicetify.Menu.Item(t("cinematic_title"), false, openCinematic).register();
      }
    };
    bindSpicetify();

    const cleanup = () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("click", onDocumentClick, true);
      if (rafId) cancelAnimationFrame(rafId);
      if (retryTimer) clearTimeout(retryTimer);
      if (observerTimer) clearTimeout(observerTimer);
      clearInterval(dayNightTimer);
      if (observer) observer.disconnect();
      if (songChangeBound && typeof Spicetify !== "undefined" && Spicetify.Player?.removeEventListener) {
        Spicetify.Player.removeEventListener("songchange", onSongChange);
      }
      document.querySelectorAll(".obsidian-nav-actions, .obsidian-dock-cinematic, .obsidian-pc-bar").forEach((el) => el.remove());
      closeSettings();
      closeCinematic();
      closeCommandPalette();
      stopPcLyrics();
    };

    window.addEventListener("beforeunload", cleanup, { once: true });
    window.__OBSIDIAN_RUNTIME__ = {
      version: VERSION,
      releaseName: RELEASE_NAME,
      openSettings,
      openCinematic,
      openCommandPalette,
      selectPreset,
      getConfig: () => ({ ...state }),
      cleanup,
    };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      VERSION,
      RELEASE_NAME,
      SCHEMA_VERSION,
      BUILTIN_PRESETS,
      DEFAULT_CONFIG,
      CATEGORY_KEYS,
      TRANSLATIONS,
      detectLanguage,
      t,
      validateConfig,
      migrateConfig,
      findActiveLineIndex,
      formatTime,
      hexToRgb,
      rgbToHex,
      adjustHex,
      getContrastColor,
      rgbToHsl,
      hslToHex,
    };
  } else {
    initRuntime();
  }
})();
