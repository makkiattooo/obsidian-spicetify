/* Obsidian 5.3.0 for Spicetify — compiled from src/ (do not edit; run npm run build). MIT. Icons: Material Symbols (Apache-2.0). */
"use strict";
(() => {
  // src/core/lifecycle.ts
  var counters = { listeners: 0, timers: 0, observers: 0, scopes: 0 };
  var Scope = class _Scope {
    disposers = [];
    disposed = false;
    name;
    constructor(name) {
      this.name = name;
      counters.scopes++;
    }
    get isDisposed() {
      return this.disposed;
    }
    add(d) {
      if (this.disposed) {
        d();
        return d;
      }
      this.disposers.push(d);
      return d;
    }
    on(t2, type, fn, opts) {
      t2.addEventListener(type, fn, opts);
      counters.listeners++;
      this.add(() => {
        t2.removeEventListener(type, fn, opts);
        counters.listeners--;
      });
    }
    timeout(fn, ms) {
      const id = setTimeout(() => {
        counters.timers--;
        fn();
      }, ms);
      counters.timers++;
      let cleared = false;
      this.add(() => {
        if (!cleared) {
          clearTimeout(id);
          counters.timers--;
          cleared = true;
        }
      });
      return id;
    }
    interval(fn, ms) {
      const id = setInterval(fn, ms);
      counters.timers++;
      let cleared = false;
      const stop = () => {
        if (cleared) return;
        cleared = true;
        clearInterval(id);
        counters.timers--;
      };
      this.add(stop);
      return stop;
    }
    observe(target, init, cb) {
      const mo = new MutationObserver(cb);
      mo.observe(target, init);
      counters.observers++;
      this.add(() => {
        mo.disconnect();
        counters.observers--;
      });
      return mo;
    }
    resize(target, cb) {
      if (typeof ResizeObserver === "undefined") return null;
      const ro = new ResizeObserver(cb);
      ro.observe(target);
      counters.observers++;
      this.add(() => {
        ro.disconnect();
        counters.observers--;
      });
      return ro;
    }
    child(name) {
      const s = new _Scope(name);
      this.add(() => s.dispose());
      return s;
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      counters.scopes--;
      const list = this.disposers.splice(0).reverse();
      for (const d of list) {
        try {
          d();
        } catch (err) {
          console.warn(`[Obsidian] dispose failed in ${this.name}`, err);
        }
      }
    }
  };
  var Emitter = class {
    map = /* @__PURE__ */ new Map();
    on(k, fn) {
      let set = this.map.get(k);
      if (!set) this.map.set(k, set = /* @__PURE__ */ new Set());
      set.add(fn);
      return () => set.delete(fn);
    }
    emit(k, p) {
      const set = this.map.get(k);
      if (!set) return;
      for (const fn of [...set]) {
        try {
          fn(p);
        } catch (err) {
          console.warn("[Obsidian] listener error", err);
        }
      }
    }
    count() {
      let n = 0;
      for (const s of this.map.values()) n += s.size;
      return n;
    }
  };

  // src/core/keys.ts
  function parseChord(s) {
    if (!s || typeof s !== "string") return null;
    const parts = s.split("+").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return null;
    const c = { ctrl: false, alt: false, shift: false, meta: false, key: "" };
    for (const p of parts) {
      const l = p.toLowerCase();
      if (l === "ctrl" || l === "control") c.ctrl = true;
      else if (l === "alt") c.alt = true;
      else if (l === "shift") c.shift = true;
      else if (l === "meta" || l === "cmd" || l === "win") c.meta = true;
      else if (c.key) return null;
      else c.key = l.length === 1 ? l : l;
    }
    return c.key ? c : null;
  }
  function normalizeChord(s) {
    const c = parseChord(s);
    if (!c) return "";
    return [c.ctrl && "Ctrl", c.alt && "Alt", c.shift && "Shift", c.meta && "Meta", c.key.length === 1 ? c.key.toUpperCase() : c.key[0].toUpperCase() + c.key.slice(1)].filter(Boolean).join("+");
  }
  function matches(e, s) {
    const c = parseChord(s);
    if (!c) return false;
    if (e.ctrlKey !== c.ctrl || e.altKey !== c.alt || e.shiftKey !== c.shift || e.metaKey !== c.meta) return false;
    const k = (e.key || "").toLowerCase();
    const codeKey = /^Key([A-Z])$/.exec(e.code || "")?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(e.code || "")?.[1];
    return k === c.key || codeKey === c.key;
  }
  var RESERVED = ["Ctrl+L", "Ctrl+N", "Ctrl+Shift+N", "Ctrl+F", "Ctrl+S", "Ctrl+R", "Ctrl+Q", "Ctrl+P", "Ctrl+Shift+Left", "Ctrl+Shift+Right", "Alt+Left", "Alt+Right", "Ctrl+Up", "Ctrl+Down", "Ctrl+Shift+Down", "Space", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z"];
  function findConflicts(map) {
    const out = [];
    const seen = /* @__PURE__ */ new Map();
    for (const [action, chord] of Object.entries(map)) {
      const n = normalizeChord(chord);
      if (!n) continue;
      if (RESERVED.includes(n)) out.push({ action, with: "spotify" });
      const prev = seen.get(n);
      if (prev) out.push({ action, with: prev });
      else seen.set(n, action);
    }
    return out;
  }
  function fuzzyScore(query, text) {
    const q2 = query.toLowerCase().trim();
    const t2 = text.toLowerCase();
    if (!q2) return 0;
    if (t2.startsWith(q2)) return 1e3 - t2.length;
    const idx = t2.indexOf(q2);
    if (idx >= 0) return 800 - idx - t2.length * 0.1;
    let ti = 0, score = 0, streak = 0;
    for (const ch of q2) {
      const f = t2.indexOf(ch, ti);
      if (f === -1) return -1;
      streak = f === ti ? streak + 1 : 0;
      score += 10 + streak * 5 - (f - ti);
      ti = f + 1;
    }
    return score;
  }

  // src/i18n/en.ts
  var en = {
    // Brand & common
    app_name: "Obsidian",
    release_name: "Foundation, Reliability & Design Recovery",
    close: "Close",
    cancel: "Cancel",
    confirm: "Confirm",
    apply: "Apply",
    save: "Save",
    reset: "Reset",
    delete: "Delete",
    edit: "Edit",
    duplicate: "Duplicate",
    rename: "Rename",
    export: "Export",
    import: "Import",
    export_csv: "Export CSV",
    export_json: "Export JSON",
    copy: "Copy",
    copied: "Copied to clipboard",
    search: "Search",
    clear: "Clear",
    refresh: "Refresh",
    loading: "Loading…",
    unavailable: "Unavailable",
    supported: "Supported",
    unsupported: "Unsupported",
    enabled: "Enabled",
    disabled: "Disabled",
    auto: "Automatic",
    none: "None",
    all: "All",
    yes: "Yes",
    no: "No",
    ok: "OK",
    undo: "Undo",
    preview: "Preview",
    back: "Back",
    forward: "Forward",
    home: "Home",
    more: "More options",
    unknown_track: "Unknown track",
    unknown_artist: "Unknown artist",
    unknown_album: "Unknown album",
    no_track_playing: "Nothing is playing right now",
    select_track_hint: "Start playing a track in Spotify to see live details here.",
    local_data_badge: "Local data",
    spotify_data_badge: "Spotify",
    imported_data_badge: "Imported",
    observed_data_badge: "Observed",
    // Plurals
    tracks_one: "{n} track",
    tracks_other: "{n} tracks",
    artists_one: "{n} artist",
    artists_other: "{n} artists",
    plays_one: "{n} play",
    plays_other: "{n} plays",
    duplicates_one: "{n} duplicate",
    duplicates_other: "{n} duplicates",
    minutes_one: "{n} min",
    minutes_other: "{n} min",
    days_one: "{n} day",
    days_other: "{n} days",
    records_one: "{n} record",
    records_other: "{n} records",
    // Topbar & navigation
    nav_settings: "Obsidian Settings",
    nav_palette: "Command Palette",
    nav_cinematic: "Cinematic Mode",
    nav_history: "Listening History",
    nav_center: "Playback Center",
    nav_focus: "Focus Mode",
    nav_sleep_timer: "Sleep Timer",
    nav_playlist_intel: "Playlist Intelligence",
    focus_banner: "Focus Mode active",
    focus_exit: "Exit Focus Mode",
    // Responsive Layout Engine
    cat_layout: "Layout & Sidebars",
    layout_swap: "Swap left and right sidebars",
    layout_swap_desc: "Moves the Playback Center to the left side and Library to the right side.",
    layout_left_collapse: "Library: icons → hide → show",
    layout_left_expand: "Expand Library sidebar",
    layout_right_collapse: "Collapse Playback Center",
    layout_right_expand: "Expand Playback Center",
    layout_left_width: "Library sidebar width",
    layout_right_width: "Playback Center width",
    layout_reset: "Reset layout",
    layout_reset_done: "Layout reset to default",
    layout_resize: "Drag to resize panel",
    // Playback Dock (single-row)
    dock_play: "Play",
    dock_pause: "Pause",
    dock_prev: "Previous track",
    dock_next: "Next track",
    dock_shuffle: "Shuffle",
    dock_smart_shuffle: "Intelligent Shuffle",
    dock_repeat_off: "Repeat: Off",
    dock_repeat_context: "Repeat: Context",
    dock_repeat_track: "Repeat: One track",
    dock_favorite_add: "Save to Liked Songs",
    dock_favorite_remove: "Remove from Liked Songs",
    dock_lyrics: "Lyrics",
    dock_queue: "Queue",
    dock_center: "Toggle Playback Center",
    dock_connect: "Connect to a device",
    dock_miniplayer: "Mini-player",
    dock_volume: "Volume",
    dock_mute: "Mute",
    dock_unmute: "Unmute",
    dock_cinematic: "Open Cinematic Mode",
    dock_fullscreen: "Fullscreen",
    dock_seek: "Playback position",
    dock_time_toggle: "Switch elapsed / remaining time",
    dock_overflow: "More playback actions",
    dock_layout_standard: "Standard single-row",
    dock_layout_compact: "Compact single-row",
    // Playback Center
    center_title: "Playback Center",
    center_artist: "Artist",
    center_album: "Album",
    center_tab_now: "Now Playing",
    center_tab_lyrics: "Lyrics",
    center_tab_queue: "Queue",
    center_up_next: "Up Next",
    center_open_artist: "View artist",
    center_open_album: "View album",
    center_open_cinematic: "Expand to Cinematic",
    center_native_fallback: "Switch to native Spotify panel",
    center_custom_return: "Return to Obsidian Playback Center",
    center_insights_title: "Your listening history",
    center_insights_none: "No local plays recorded for this track yet.",
    center_insights_plays: "Local plays",
    center_insights_time: "Time listened",
    center_insights_completion: "Completion",
    center_insights_skips: "Skips",
    center_insights_first: "First observed",
    center_insights_last: "Last played",
    center_lyrics_loading: "Loading lyrics…",
    center_lyrics_none: "No lyrics available for this track.",
    center_lyrics_error: "Could not load lyrics from Spotify.",
    center_lyrics_unavailable: "Lyrics are not available for this media type.",
    center_lyrics_unsynced: "Unsynchronized lyrics",
    center_lyrics_resume: "Resume sync",
    center_lyrics_instrumental: "Instrumental",
    center_queue_now: "Now Playing",
    center_queue_user: "Next in Queue",
    center_queue_context: "Next Up",
    center_queue_empty: "Your queue is empty.",
    center_queue_duration: "Queue duration",
    center_queue_duplicates_warn: "{n} duplicate tracks in queue",
    center_queue_recent_warn: "{n} recently played in queue",
    center_queue_smart_btn: "Smart Shuffle",
    center_queue_clear: "Clear queue",
    center_queue_clear_confirm: "Clear all manually queued tracks? This cannot be undone.",
    center_queue_remove: "Remove from queue",
    center_queue_move_up: "Move up",
    center_queue_move_down: "Move down",
    center_queue_cleared: "Queue cleared",
    center_queue_unsupported: "Queue data is unavailable from Spicetify in this client build. Use the native panel toggle above.",
    // Cinematic Experience
    cine_mode_tv: "TV Mode",
    cine_mode_lyrics: "Lyrics Only",
    cine_mode_artwork: "Artwork Only",
    cine_mode_clock: "Minimal Clock",
    cine_mode_nowplaying: "Minimal Now Playing",
    cine_mode_ambient: "Immersive Ambient",
    cine_bg_amoled: "Pure AMOLED Black",
    cine_bg_static: "Static Color",
    cine_bg_gradient: "Dark Gradient",
    cine_bg_ambient: "Ambient Artwork",
    cine_bg_blurred: "Blurred Artwork",
    cine_bg_mono: "Minimal Monochrome",
    cine_exit: "Exit Cinematic Mode",
    // Command Palette
    palette_placeholder: "Search commands, presets, settings or local history…",
    palette_empty: "No matching commands or results.",
    palette_cat_recent: "Recent",
    palette_cat_nav: "Navigation",
    palette_cat_playback: "Playback",
    palette_cat_appearance: "Appearance & Layout",
    palette_cat_intelligence: "Tools",
    palette_cat_history: "Local Listening History",
    palette_cmd_settings: "Open Obsidian Settings",
    palette_cmd_history: "Open Listening History",
    palette_cmd_cinematic: "Open Cinematic Mode",
    palette_cmd_center: "Toggle Playback Center",
    palette_cmd_swap: "Swap Left & Right Sidebars",
    palette_cmd_reset_layout: "Reset Sidebar Layout",
    palette_cmd_focus: "Toggle Focus Mode",
    palette_cmd_sleep: "Configure Sleep Timer",
    palette_cmd_playlist_intel: "Analyze Current Playlist",
    palette_cmd_shuffle_preview: "Intelligent Shuffle Preview",
    palette_cmd_home: "Go to Home",
    palette_cmd_search: "Go to Search",
    palette_cmd_library: "Go to Your Library",
    palette_cmd_queue: "Go to Native Queue",
    palette_cmd_perf_toggle: "Cycle Performance Mode",
    palette_cmd_playpause: "Play / Pause",
    palette_cmd_next: "Next Track",
    palette_cmd_prev: "Previous Track",
    palette_cmd_mute: "Toggle Mute",
    palette_cmd_preset: "Switch preset: {name}",
    palette_cmd_shuffle: "Set shuffle mode: {name}",
    palette_cmd_diagnostics: "Open Diagnostics",
    palette_cmd_privacy: "Open Privacy Center",
    // Intelligent Shuffle
    shuffle_title: "Obsidian Intelligent Shuffle",
    shuffle_mode_native: "Native Shuffle",
    shuffle_mode_random: "True Random",
    shuffle_mode_balanced: "Balanced",
    shuffle_mode_discovery: "Discovery",
    shuffle_mode_favorites: "Favorites",
    shuffle_mode_rediscover: "Rediscover",
    shuffle_mode_flow: "Flow (Metadata)",
    shuffle_mode_diversity: "Artist Diversity",
    shuffle_mode_album: "Album Journey",
    shuffle_mode_antirepeat: "Anti-Repetition",
    shuffle_mode_custom: "Custom",
    shuffle_explain_native: "Uses Spotify's built-in shuffle without modifying the queue.",
    shuffle_explain_random: "Unbiased Fisher–Yates shuffle over all available tracks in the current context.",
    shuffle_explain_balanced: "Balances recency, personal favorites, lesser-played tracks and artist separation.",
    shuffle_explain_discovery: "Prioritizes tracks from the current context that you have played least locally.",
    shuffle_explain_favorites: "Prioritizes tracks with high local completion rates, play counts and saved status.",
    shuffle_explain_rediscover: "Surfaces tracks you have not listened to in a long time.",
    shuffle_explain_flow: "Orders tracks by shared album, artist and duration coherence (Spotify audio features are unavailable locally).",
    shuffle_explain_diversity: "Maximizes separation between tracks by the same artist.",
    shuffle_explain_album: "Shuffles albums while keeping each album's track sequence intact.",
    shuffle_explain_antirepeat: "Avoids recently played tracks and repeated artists within your exclusion window.",
    shuffle_explain_custom: "Uses your custom weighting and separation constraints.",
    shuffle_preview_title: "Intelligent Shuffle Preview",
    shuffle_preview_desc: "Review the generated sequence before adding it to your Spotify queue. Your manually queued tracks are preserved.",
    shuffle_apply_queue: "Add to Queue ({n})",
    shuffle_applied: "Added {n} tracks to your queue",
    shuffle_no_context: "Open or play a playlist or Liked Songs to build an Intelligent Shuffle queue.",
    shuffle_relaxed_note: "Constraints were gracefully relaxed because the source set is small.",
    shuffle_regenerate: "Regenerate",
    // Playlist Intelligence
    pl_intel_title: "Playlist Intelligence",
    pl_intel_desc: "Read-only analysis of the current playlist combined with your local listening history. Obsidian never modifies playlists automatically.",
    pl_intel_tracks: "Tracks",
    pl_intel_duration: "Total duration",
    pl_intel_diversity: "Artist diversity",
    pl_intel_never: "Never observed locally",
    pl_intel_duplicates: "Possible duplicates",
    pl_intel_no_duplicates: "No duplicate tracks detected.",
    pl_intel_dup_uri: "Exact duplicate",
    pl_intel_dup_name: "Same title & artist",
    pl_intel_top_artists: "Artist distribution",
    pl_intel_most_played: "Most played (local)",
    pl_intel_unavailable: "Open a playlist to inspect Playlist Intelligence.",
    // History workspace
    hist_title: "Listening History",
    hist_subtitle: "Stored locally in IndexedDB. Includes playback observed while Obsidian is active.",
    hist_search_placeholder: "Filter by track, artist or album…",
    hist_source_all: "All sources",
    hist_source_observed: "Observed",
    hist_source_imported: "Imported",
    hist_empty: "No matching history entries.",
    hist_col_track: "Track",
    hist_col_album: "Album",
    hist_col_listened: "Listened",
    hist_col_status: "Status",
    hist_col_when: "When",
    hist_status_completed: "Completed",
    hist_status_skipped: "Skipped",
    hist_status_partial: "Partial",
    hist_session_label: "Session",
    hist_delete_all: "Delete all history",
    hist_delete_confirm: "Permanently delete all local listening history from IndexedDB? This cannot be undone.",
    hist_deleted: "Listening history deleted",
    // Sleep timer
    sleep_title: "Sleep Timer",
    sleep_off: "Off",
    sleep_active: "Pausing in {time}",
    sleep_end_track: "End of current track",
    sleep_end_queue: "End of manual queue",
    sleep_end_track_active: "Pausing after current track",
    sleep_end_queue_active: "Pausing after manual queue",
    sleep_started: "Sleep timer started",
    sleep_cancelled: "Sleep timer cancelled",
    sleep_triggered: "Sleep timer paused playback",
    // Audio profiles
    audio_title: "Audio Profiles",
    audio_desc: "Save and restore verified Spotify playback volume presets. Spotify Desktop does not expose a software equalizer API to themes.",
    audio_name_placeholder: "Profile name (e.g. Headphones, Speakers)",
    audio_save_current: "Save current volume",
    audio_empty: "No saved audio profiles yet.",
    audio_applied: "Applied profile: {name}",
    // Presets
    preset_Obsidian: "Obsidian",
    preset_AMOLED: "AMOLED",
    preset_TokyoNight: "Tokyo Night",
    preset_Midnight: "Midnight",
    preset_Arctic: "Arctic",
    preset_Graphite: "Graphite",
    preset_Aurora: "Aurora",
    preset_Dynamic: "Dynamic",
    preset_name_prompt: "Preset name",
    preset_saved: "Preset saved",
    preset_deleted: "Preset deleted",
    preset_imported: "Preset imported",
    preset_invalid: "Invalid preset JSON",
    // Settings categories
    settings_title: "Obsidian Settings",
    settings_mode: "Settings mode",
    settings_mode_basic: "Basic",
    settings_mode_advanced: "Advanced",
    dock_mini: "Mini player",
    mini_unsupported: "Mini player needs a Chromium build with Picture-in-Picture windows.",
    group_personalization: "Personalization",
    group_spotify: "Spotify experience",
    group_playback: "Playback",
    group_application: "Application",
    library_tabs: "Library filters",
    library_all: "All",
    layout_release_collapse: "Release to collapse",
    layout_default: "default",
    layout_fullh: "Full-height columns",
    layout_fullh_desc: "Let the Library and/or Playback Center extend down to the window edge; the dock then fits the space between them",
    opt_fullh_none: "Off (dock spans full width)",
    opt_fullh_left: "Library",
    opt_fullh_right: "Playback Center",
    opt_fullh_both: "Both",
    s_customFont: "Google Fonts link or font name",
    s_customFont_desc: "Paste a link from fonts.google.com (e.g. …/specimen/Poppins) or the name of an installed font. Only Google Fonts links are accepted. Empty = system font.",
    s_fontGlobal: "Apply font to all of Spotify",
    s_fontGlobal_desc: "Applies the chosen font (Inter, Geometric, Mono, Custom) to Spotify pages, not only Obsidian panels. Has no effect with the System font.",
    opt_custom_font: "Custom",
    s_centerShowArtist: "Show artist section",
    s_centerShowAlbum: "Show album section",
    s_centerShowNext: "Show next track",
    s_centerArtMax: "Maximum artwork size",
    s_centerArtMax_desc: "Upper limit for the cover in Now Playing",
    s_focusHide: "Focus mode hides",
    s_focusHide_desc: "What Focus mode removes from the screen",
    opt_focus_dim: "Dim only",
    opt_focus_sidebars: "Sidebars",
    opt_focus_all: "Sidebars and top bar",
    s_focusDim: "Focus dimming",
    dock_this_device: "This computer",
    dock_no_devices: "No devices found",
    dock_transfer_failed: "Could not switch device",
    layout_resize_v: "Resize height",
    layout_release_extend: "Release to extend to the bottom",
    layout_release_retract: "Release to give space back",
    layout_drag_up: "Drag up to shorten",
    layout_drag_down: "Drag down to extend",
    s_focusTimer: "Focus timer",
    s_focusTimer_desc: "Optional timer for focus sessions",
    opt_focus_free: "Free (stopwatch)",
    opt_focus_custom: "Custom length",
    s_focusLength: "Focus length",
    s_focusBreak: "Break length",
    focus_phase_focus: "Focus",
    focus_phase_break: "Break",
    focus_pause: "Pause",
    focus_resume: "Resume",
    focus_skip: "Skip phase",
    focus_break_notify: "Time for a break",
    focus_back_notify: "Back to focus",
    focus_done_notify: "Focus session finished",
    sleep_hint: "Pick a duration, or stop at the end of the current track or manual queue.",
    sleep_custom: "Custom duration",
    center_monthly: "{n} monthly listeners",
    center_bio: "About the artist",
    center_bio_more: "More",
    center_bio_less: "Less",
    album_type_album: "Album",
    album_type_single: "Single",
    album_type_compilation: "Compilation",
    s_cineArtSize: "Artwork size",
    s_cineArtSize_desc: "Size of the cover in TV, Artwork, Now Playing and Ambient screens",
    s_cineShowArtist: "Show artist name",
    center_drop_queue: "Drop to add to queue",
    center_drop_none: "Nothing to add from this item",
    center_drop_added: "Added to queue: {n}",
    center_drop_failed: "Could not add to queue",
    s_typography_desc: "Each font is shown as it looks. Google fonts are downloaded from Google when you pick one (or open this list for previews).",
    fonts_group_system: "Installed on this computer",
    fonts_group_google: "Google Fonts (downloaded online)",
    fonts_invalid: "Could not read that font. Use a fonts.google.com link or a font name.",
    fonts_default: "Obsidian default",
    settings_search: "Search settings…",
    settings_no_results: "No settings match your search.",
    settings_reset_cat: "Reset section",
    settings_reset_all: "Reset all settings",
    settings_reset_all_confirm: "Reset every Obsidian setting to its default value? A backup will be saved first.",
    settings_reset_done: "Settings reset to defaults",
    cat_general: "General",
    cat_appearance: "Appearance",
    cat_presets: "Presets",
    cat_colors: "Colors",
    cat_typography: "Typography",
    cat_library: "Library",
    cat_home: "Home",
    cat_artists: "Artists",
    cat_albums: "Albums",
    cat_playlists: "Playlists",
    cat_dock: "Playback Dock",
    cat_center: "Playback Center",
    cat_cinematic: "Cinematic",
    cat_shuffle: "Intelligent Shuffle",
    cat_history: "Listening History",
    cat_audio: "Audio Profiles",
    cat_sleep: "Sleep Timer",
    cat_accessibility: "Accessibility",
    cat_shortcuts: "Keyboard Shortcuts",
    cat_performance: "Performance",
    cat_privacy: "Privacy",
    cat_storage: "Storage",
    cat_io: "Import & Export",
    cat_language: "Language",
    cat_diagnostics: "Diagnostics",
    cat_about: "About Obsidian",
    // Setting labels & descriptions
    s_artworkClick: "Artwork click action",
    s_artworkClick_desc: "Action when clicking album artwork in the Playback Dock.",
    opt_navigate: "Open album page",
    opt_cinematic: "Open Cinematic Mode",
    opt_center: "Toggle Playback Center",
    s_appearanceMode: "Appearance schedule",
    s_appearanceMode_desc: "Keep one preset, switch automatically by time of day, or follow system light/dark preference.",
    opt_manual: "Manual",
    opt_daynight: "Day / Night schedule",
    opt_system: "Follow system",
    s_dayPreset: "Day / Light preset",
    s_nightPreset: "Night / Dark preset",
    s_dayStart: "Day starts (hour)",
    s_nightStart: "Night starts (hour)",
    s_radius: "Corner radius",
    s_radius_desc: "Global corner rounding for cards, panels and controls.",
    s_borders: "Subtle borders",
    s_borders_desc: "Show hairline borders around primary surfaces (useful on pure black AMOLED).",
    s_ambientArtwork: "Ambient artwork tint",
    s_ambientArtwork_desc: "Subtly tint backgrounds with the current album's dominant color.",
    s_accentOverride: "Custom accent color",
    s_accentOverride_desc: "Leave empty to use the active preset's accent color.",
    s_dynamicAccent: "Dynamic accent from artwork",
    s_dynamicAccent_desc: "Automatically adapt accent color to the currently playing album cover.",
    s_typography: "Font",
    opt_system_font: "System (Segoe UI Variable)",
    opt_inter: "Inter",
    opt_geometric: "Geometric Sans",
    opt_mono: "Monospace",
    s_fontScale: "Text scale",
    s_density: "Interface density",
    opt_compact: "Compact",
    opt_comfortable: "Comfortable",
    opt_spacious: "Spacious",
    s_libraryMode: "Library layout mode",
    opt_expanded: "Expanded",
    opt_artwork: "Artwork-focused",
    s_libraryArtwork: "Library artwork size",
    s_hidePodcasts: "Hide podcast shelves",
    s_gridGap: "Card grid spacing",
    s_gridGap_desc: "Consistent spacing between cards on Home, Search and Artist shelves.",
    s_artistHeader: "Artist header style",
    s_albumHeader: "Album header style",
    s_playlistHeader: "Playlist header style",
    opt_hdr_cinematic: "Cinematic",
    opt_hdr_compact: "Compact",
    opt_hdr_dynamic: "Dynamic",
    opt_hdr_monochrome: "Monochromatic",
    opt_hdr_amoled: "AMOLED",
    s_playlistLayout: "Playlist track list layout",
    opt_standard: "Standard",
    opt_grid: "Artwork grid",
    s_showAlbumCol: "Show Album column",
    s_showDateCol: "Show Date Added column",
    s_dockEnabled: "Enable Obsidian Playback Dock",
    s_dockEnabled_desc: "Disable to restore Spotify's native playback bar.",
    s_dockLayout: "Dock density",
    s_dockHeight: "Dock height",
    s_dockArtwork: "Artwork size",
    s_progressStyle: "Progress bar style",
    opt_line: "Crisp line",
    opt_thick: "Bold track",
    opt_pill: "Pill",
    s_timeDisplay: "Right time readout",
    opt_total: "Total duration",
    opt_remaining: "Remaining time",
    s_centerEnabled: "Enable Obsidian Playback Center",
    s_centerEnabled_desc: "Rebuilds the playback sidebar with synchronized Now Playing, Lyrics and Queue tabs.",
    s_centerDefaultTab: "Default tab",
    s_centerLyricsSize: "Sidebar lyrics font size",
    s_cineMode: "Default display mode",
    s_cineBg: "Background mode",
    s_cineStaticColor: "Static background color",
    s_cineAlign: "Lyrics alignment",
    opt_left: "Left",
    opt_align_center: "Center",
    s_cineFontSize: "TV lyrics font size",
    s_cineLineHeight: "Lyrics line height",
    s_cineInactiveOpacity: "Inactive line opacity",
    s_cineOffset: "Lyrics sync offset (ms)",
    s_cineIdle: "Auto-hide controls after (s, 0 = never)",
    s_cineBrightness: "Background brightness",
    s_cineBlur: "Blurred artwork intensity",
    s_cineIslandStyle: "Controls bar style",
    s_cineIslandStyle_desc: "How the floating bar at the bottom looks while playing",
    s_cineIslandOpacity: "Bar opacity",
    s_clockFormat: "Clock format",
    s_clock_group: "Clock settings (shown for the Minimal Clock screen)",
    s_clockSeconds: "Show seconds",
    s_clockDate: "Show date",
    s_clockSize: "Clock size",
    opt_island_transparent: "Transparent",
    opt_island_glass: "Glass",
    opt_island_solid: "Solid",
    s_cineFullscreen: "Enter fullscreen automatically",
    s_shuffleMode: "Active shuffle mode",
    s_shuffleRandom: "Randomness",
    s_shuffleDiversity: "Diversity weight",
    s_shuffleArtistSep: "Artist separation (tracks)",
    s_shuffleRecentHrs: "Recent track exclusion (hours)",
    s_shuffleSkipPen: "Skip penalty",
    s_shuffleFavPref: "Favorite preference",
    s_shuffleRediscPref: "Rediscovery preference",
    s_shuffleQueueLen: "Generated queue length",
    s_historyEnabled: "Collect local listening history",
    s_historyEnabled_desc: "Records playback locally in IndexedDB. Never leaves your device.",
    s_historyRetention: "Retention period (days, 0 = unlimited)",
    s_textContrast: "Text contrast",
    opt_high: "High",
    opt_soft: "Soft",
    s_focusRing: "Focus indicator",
    s_scrollbar: "Scrollbar style",
    opt_thin: "Thin",
    opt_minimal: "Minimal",
    opt_native: "Native",
    s_perfMode: "Performance mode",
    s_perfMode_desc: "Controls animations, ambient color extraction and visual effects.",
    opt_perf_balanced: "Balanced",
    opt_perf_maximum: "Maximum Performance",
    opt_perf_reduced: "Reduced Motion",
    opt_perf_full: "Full Visual Quality",
    s_profiling: "Enable performance profiling",
    s_profiling_desc: "Measures long tasks, frame timing and module durations in Diagnostics. Disabled by default.",
    s_sc_palette: "Command Palette",
    s_sc_settings: "Obsidian Settings",
    s_sc_cinematic: "Cinematic Mode",
    s_sc_history: "Listening History",
    s_sc_center: "Playback Center",
    s_sc_focus: "Focus Mode",
    s_sc_shuffle: "Intelligent Shuffle Preview",
    sc_conflict_spotify: "Conflicts with a built-in Spotify shortcut",
    sc_conflict_action: "Duplicates shortcut for: {other}",
    s_language: "Display language",
    opt_lang_auto: "Automatic (match Spotify)",
    opt_lang_en: "English (en-US)",
    opt_lang_pl: "Polski (pl-PL)",
    // Privacy & Storage
    priv_summary: "Obsidian runs 100% locally. No telemetry, no analytics pixels, no external servers, no Spotify credential collection.",
    priv_clear_caches: "Clear caches",
    priv_caches_cleared: "Caches cleared",
    priv_export_all: "Export all local data (JSON)",
    priv_delete_observed: "Delete observed history",
    priv_delete_imported: "Delete imported history",
    storage_records: "History records",
    // Import / Export config
    io_export_cfg: "Export configuration (JSON)",
    io_import_cfg: "Import configuration (JSON)",
    io_imported: "Configuration imported and validated",
    io_invalid: "Invalid configuration JSON",
    // Diagnostics
    diag_copy_report: "Copy sanitized report",
    diag_version: "Obsidian version",
    diag_schema: "Config schema",
    diag_spicetify: "Spicetify version",
    diag_spotify: "Spotify version",
    diag_preset: "Active preset",
    diag_perf: "Performance mode",
    diag_modules: "Module status",
    diag_caps: "Platform capabilities",
    diag_listeners: "Event listeners",
    diag_timers: "Active timers",
    diag_observers: "Active observers",
    diag_caches: "Cached lyrics / artwork colors",
    diag_memory: "JS heap memory",
    diag_longtasks: "Long tasks (>50ms)",
    diag_timings: "Measured timings",
    diag_errors: "Recent sanitized errors",
    diag_no_errors: "No runtime errors recorded.",
    diag_profiling_off: "Enable Performance Profiling in Performance settings to record frame & long-task metrics.",
    // About
    about_desc: "Cohesive, responsive Spotify Desktop experience for Spicetify with unified design system, Material Symbols Rounded, resizable & swappable sidebars, single-row Playback Dock, Playback Center, Intelligent Shuffle and Cinematic Mode.",
    about_licenses: "MIT License · Material Symbols Rounded by Google (Apache-2.0)"
  };

  // src/i18n/pl.ts
  var pl = {
    // Brand & common
    app_name: "Obsidian",
    release_name: "Foundation, Reliability & Design Recovery",
    close: "Zamknij",
    cancel: "Anuluj",
    confirm: "Potwierdź",
    apply: "Zastosuj",
    save: "Zapisz",
    reset: "Resetuj",
    delete: "Usuń",
    edit: "Edytuj",
    duplicate: "Duplikuj",
    rename: "Zmień nazwę",
    export: "Eksportuj",
    import: "Importuj",
    export_csv: "Eksportuj CSV",
    export_json: "Eksportuj JSON",
    copy: "Kopiuj",
    copied: "Skopiowano do schowka",
    search: "Szukaj",
    clear: "Wyczyść",
    refresh: "Odśwież",
    loading: "Ładowanie…",
    unavailable: "Niedostępne",
    supported: "Obsługiwane",
    unsupported: "Nieobsługiwane",
    enabled: "Włączone",
    disabled: "Wyłączone",
    auto: "Automatycznie",
    none: "Brak",
    all: "Wszystkie",
    yes: "Tak",
    no: "Nie",
    ok: "OK",
    undo: "Cofnij",
    preview: "Podgląd",
    back: "Wstecz",
    forward: "Dalej",
    home: "Strona główna",
    more: "Więcej opcji",
    unknown_track: "Nieznany utwór",
    unknown_artist: "Nieznany wykonawca",
    unknown_album: "Nieznany album",
    no_track_playing: "Nic teraz nie gra",
    select_track_hint: "Odtwórz utwór w Spotify, aby zobaczyć szczegóły na żywo.",
    local_data_badge: "Dane lokalne",
    spotify_data_badge: "Spotify",
    imported_data_badge: "Zaimportowane",
    observed_data_badge: "Zaobserwowane",
    // Plurals
    tracks_one: "{n} utwór",
    tracks_few: "{n} utwory",
    tracks_many: "{n} utworów",
    tracks_other: "{n} utworu",
    artists_one: "{n} wykonawca",
    artists_few: "{n} wykonawców",
    artists_many: "{n} wykonawców",
    artists_other: "{n} wykonawcy",
    plays_one: "{n} odtworzenie",
    plays_few: "{n} odtworzenia",
    plays_many: "{n} odtworzeń",
    plays_other: "{n} odtworzenia",
    duplicates_one: "{n} duplikat",
    duplicates_few: "{n} duplikaty",
    duplicates_many: "{n} duplikatów",
    duplicates_other: "{n} duplikatu",
    minutes_one: "{n} min",
    minutes_few: "{n} min",
    minutes_many: "{n} min",
    minutes_other: "{n} min",
    days_one: "{n} dzień",
    days_few: "{n} dni",
    days_many: "{n} dni",
    days_other: "{n} dnia",
    records_one: "{n} wpis",
    records_few: "{n} wpisy",
    records_many: "{n} wpisów",
    records_other: "{n} wpisu",
    // Topbar & navigation
    nav_settings: "Ustawienia Obsidian",
    nav_palette: "Paleta poleceń",
    nav_cinematic: "Tryb kinowy",
    nav_history: "Historia odsłuchów",
    nav_center: "Centrum odtwarzania",
    nav_focus: "Tryb skupienia",
    nav_sleep_timer: "Wyłącznik czasowy",
    nav_playlist_intel: "Analiza playlisty",
    focus_banner: "Tryb skupienia aktywny",
    focus_exit: "Wyłącz tryb skupienia",
    // Responsive Layout Engine
    cat_layout: "Układ i panele boczne",
    layout_swap: "Zamień lewy i prawy panel boczny",
    layout_swap_desc: "Przenosi Centrum odtwarzania na lewą stronę, a Bibliotekę na prawą.",
    layout_left_collapse: "Biblioteka: ikony → ukryj → pokaż",
    layout_left_expand: "Rozwiń panel Biblioteki",
    layout_right_collapse: "Zwiń Centrum odtwarzania",
    layout_right_expand: "Rozwiń Centrum odtwarzania",
    layout_left_width: "Szerokość panelu Biblioteki",
    layout_right_width: "Szerokość Centrum odtwarzania",
    layout_reset: "Resetuj układ",
    layout_reset_done: "Przywrócono domyślny układ",
    layout_resize: "Przeciągnij, aby zmienić szerokość panelu",
    // Playback Dock (single-row)
    dock_play: "Odtwórz",
    dock_pause: "Wstrzymaj",
    dock_prev: "Poprzedni utwór",
    dock_next: "Następny utwór",
    dock_shuffle: "Losowe odtwarzanie",
    dock_smart_shuffle: "Inteligentny Shuffle",
    dock_repeat_off: "Powtarzanie: wyłączone",
    dock_repeat_context: "Powtarzanie: kontekst",
    dock_repeat_track: "Powtarzanie: jeden utwór",
    dock_favorite_add: "Dodaj do Polubionych utworów",
    dock_favorite_remove: "Usuń z Polubionych utworów",
    dock_lyrics: "Tekst utworu",
    dock_queue: "Kolejka",
    dock_center: "Przełącz Centrum odtwarzania",
    dock_connect: "Połącz z urządzeniem",
    dock_miniplayer: "Miniodtwarzacz",
    dock_volume: "Głośność",
    dock_mute: "Wycisz",
    dock_unmute: "Wyłącz wyciszenie",
    dock_cinematic: "Otwórz tryb kinowy",
    dock_fullscreen: "Pełny ekran",
    dock_seek: "Pozycja odtwarzania",
    dock_time_toggle: "Przełącz czas całkowity / pozostały",
    dock_overflow: "Więcej akcji odtwarzania",
    dock_layout_standard: "Standardowy jednorzędowy",
    dock_layout_compact: "Kompaktowy jednorzędowy",
    // Playback Center
    center_title: "Centrum odtwarzania",
    center_artist: "Wykonawca",
    center_album: "Album",
    center_tab_now: "Teraz odtwarzane",
    center_tab_lyrics: "Tekst",
    center_tab_queue: "Kolejka",
    center_up_next: "Następny utwór",
    center_open_artist: "Przejdź do wykonawcy",
    center_open_album: "Przejdź do albumu",
    center_open_cinematic: "Rozwiń w trybie kinowym",
    center_native_fallback: "Przełącz na natywny panel Spotify",
    center_custom_return: "Wróć do Centrum odtwarzania Obsidian",
    center_insights_title: "Twoja historia utworu",
    center_insights_none: "Brak lokalnych odtworzeń tego utworu.",
    center_insights_plays: "Lokalne odtworzenia",
    center_insights_time: "Czas odsłuchu",
    center_insights_completion: "Ukończenia",
    center_insights_skips: "Pominięcia",
    center_insights_first: "Pierwszy odsłuch",
    center_insights_last: "Ostatni odsłuch",
    center_lyrics_loading: "Ładowanie tekstu…",
    center_lyrics_none: "Brak tekstu dla tego utworu.",
    center_lyrics_error: "Nie udało się pobrać tekstu ze Spotify.",
    center_lyrics_unavailable: "Tekst jest niedostępny dla tego typu multimediów.",
    center_lyrics_unsynced: "Tekst niesynchronizowany",
    center_lyrics_resume: "Wznów synchronizację",
    center_lyrics_instrumental: "Fragment instrumentalny",
    center_queue_now: "Teraz odtwarzane",
    center_queue_user: "Dodane do kolejki",
    center_queue_context: "Następne z kontekstu",
    center_queue_empty: "Kolejka jest pusta.",
    center_queue_duration: "Czas kolejki",
    center_queue_duplicates_warn: "{n} zduplikowanych utworów w kolejce",
    center_queue_recent_warn: "{n} ostatnio słuchanych w kolejce",
    center_queue_smart_btn: "Inteligentny Shuffle",
    center_queue_clear: "Wyczyść kolejkę",
    center_queue_clear_confirm: "Wyczyścić wszystkie utwory dodane ręcznie do kolejki? Tej operacji nie można cofnąć.",
    center_queue_remove: "Usuń z kolejki",
    center_queue_move_up: "Przesuń w górę",
    center_queue_move_down: "Przesuń w dół",
    center_queue_cleared: "Kolejka została wyczyszczona",
    center_queue_unsupported: "Dane kolejki są niedostępne przez Spicetify w tej wersji klienta. Użyj przełącznika natywnego panelu powyżej.",
    // Cinematic Experience
    cine_mode_tv: "Tryb TV",
    cine_mode_lyrics: "Tylko tekst",
    cine_mode_artwork: "Tylko okładka",
    cine_mode_clock: "Minimalny zegar",
    cine_mode_nowplaying: "Minimalne Teraz odtwarzane",
    cine_mode_ambient: "Immersyjny Ambient",
    cine_bg_amoled: "Czysta czerń AMOLED",
    cine_bg_static: "Jednolity kolor",
    cine_bg_gradient: "Ciemny gradient",
    cine_bg_ambient: "Ambient z okładki",
    cine_bg_blurred: "Rozmyta okładka",
    cine_bg_mono: "Minimalny monochrom",
    cine_exit: "Zamknij tryb kinowy",
    // Command Palette
    palette_placeholder: "Szukaj poleceń, presetów, ustawień lub lokalnej historii…",
    palette_empty: "Brak pasujących poleceń lub wyników.",
    palette_cat_recent: "Ostatnie",
    palette_cat_nav: "Nawigacja",
    palette_cat_playback: "Odtwarzanie",
    palette_cat_appearance: "Wygląd i układ",
    palette_cat_intelligence: "Narzędzia",
    palette_cat_history: "Lokalna historia odsłuchów",
    palette_cmd_settings: "Otwórz ustawienia Obsidian",
    palette_cmd_history: "Otwórz historię odsłuchów",
    palette_cmd_cinematic: "Otwórz tryb kinowy",
    palette_cmd_center: "Przełącz Centrum odtwarzania",
    palette_cmd_swap: "Zamień lewy i prawy panel boczny",
    palette_cmd_reset_layout: "Resetuj układ paneli bocznych",
    palette_cmd_focus: "Przełącz tryb skupienia",
    palette_cmd_sleep: "Ustaw wyłącznik czasowy",
    palette_cmd_playlist_intel: "Analizuj bieżącą playlistę",
    palette_cmd_shuffle_preview: "Podgląd Inteligentnego Shuffle",
    palette_cmd_home: "Przejdź na Stronę główną",
    palette_cmd_search: "Przejdź do Wyszukiwania",
    palette_cmd_library: "Przejdź do Biblioteki",
    palette_cmd_queue: "Przejdź do natywnej Kolejki",
    palette_cmd_perf_toggle: "Zmień tryb wydajności",
    palette_cmd_playpause: "Odtwórz / Wstrzymaj",
    palette_cmd_next: "Następny utwór",
    palette_cmd_prev: "Poprzedni utwór",
    palette_cmd_mute: "Wycisz / Odcisz",
    palette_cmd_preset: "Przełącz preset: {name}",
    palette_cmd_shuffle: "Ustaw tryb shuffle: {name}",
    palette_cmd_diagnostics: "Otwórz diagnostykę",
    palette_cmd_privacy: "Otwórz Centrum prywatności",
    // Intelligent Shuffle
    shuffle_title: "Obsidian Intelligent Shuffle",
    shuffle_mode_native: "Natywny Shuffle",
    shuffle_mode_random: "Czysta losowość",
    shuffle_mode_balanced: "Zrównoważony",
    shuffle_mode_discovery: "Odkrywanie",
    shuffle_mode_favorites: "Ulubione",
    shuffle_mode_rediscover: "Odkryj ponownie",
    shuffle_mode_flow: "Przepływ (metadane)",
    shuffle_mode_diversity: "Różnorodność wykonawców",
    shuffle_mode_album: "Podróż albumowa",
    shuffle_mode_antirepeat: "Anty-powtórzenia",
    shuffle_mode_custom: "Własny",
    shuffle_explain_native: "Korzysta z natywnego losowania Spotify bez ingerencji w kolejkę.",
    shuffle_explain_random: "Nieobciążone tasowanie Fisher–Yates po wszystkich dostępnych utworach w kontekście.",
    shuffle_explain_balanced: "Równoważy świeżość, ulubione utwory, rzadziej słuchane pozycje i separację wykonawców.",
    shuffle_explain_discovery: "Faworyzuje utwory z bieżącego kontekstu najrzadziej odtwarzane lokalnie.",
    shuffle_explain_favorites: "Faworyzuje utwory z wysokim wskaźnikiem ukończeń, liczbą odsłuchów i polubieniem.",
    shuffle_explain_rediscover: "Wydobywa utwory, których nie słuchałeś od dłuższego czasu.",
    shuffle_explain_flow: "Układa utwory według spójności albumu, wykonawcy i czasu trwania (cechy audio Spotify są niedostępne lokalnie).",
    shuffle_explain_diversity: "Maksymalizuje odstęp między utworami tego samego wykonawcy.",
    shuffle_explain_album: "Tasuje albumy, zachowując kolejność utworów wewnątrz każdego albumu.",
    shuffle_explain_antirepeat: "Omija ostatnio słuchane utwory i powtarzających się wykonawców w zadanym oknie czasu.",
    shuffle_explain_custom: "Stosuje Twoje własne wagi i ograniczenia separacji.",
    shuffle_preview_title: "Podgląd Inteligentnego Shuffle",
    shuffle_preview_desc: "Sprawdź wygenerowaną kolejność przed dodaniem do kolejki Spotify. Ręcznie dodane utwory zostaną zachowane.",
    shuffle_apply_queue: "Dodaj do kolejki ({n})",
    shuffle_applied: "Dodano {n} utworów do kolejki",
    shuffle_no_context: "Otwórz lub odtwórz playlistę albo Polubione utwory, aby wygenerować kolejkę.",
    shuffle_relaxed_note: "Ograniczenia zostały złagodzone, ponieważ zbiór źródłowy jest niewielki.",
    shuffle_regenerate: "Wygeneruj ponownie",
    // Playlist Intelligence
    pl_intel_title: "Analiza playlisty",
    pl_intel_desc: "Analiza bieżącej playlisty wyłącznie do odczytu w połączeniu z lokalną historią. Obsidian nigdy nie modyfikuje playlist automatycznie.",
    pl_intel_tracks: "Utwory",
    pl_intel_duration: "Łączny czas",
    pl_intel_diversity: "Różnorodność wykonawców",
    pl_intel_never: "Niezaobserwowane lokalnie",
    pl_intel_duplicates: "Możliwe duplikaty",
    pl_intel_no_duplicates: "Nie wykryto duplikatów.",
    pl_intel_dup_uri: "Dokładny duplikat",
    pl_intel_dup_name: "Ten sam tytuł i wykonawca",
    pl_intel_top_artists: "Rozkład wykonawców",
    pl_intel_most_played: "Najczęściej słuchane (lokalnie)",
    pl_intel_unavailable: "Otwórz playlistę, aby uruchomić jej analizę.",
    // History workspace
    hist_title: "Historia odsłuchów",
    hist_subtitle: "Przechowywana lokalnie w IndexedDB. Zawiera odsłuchy zarejestrowane podczas działania Obsidian.",
    hist_search_placeholder: "Filtruj po utworze, wykonawcy lub albumie…",
    hist_source_all: "Wszystkie źródła",
    hist_source_observed: "Zaobserwowane",
    hist_source_imported: "Zaimportowane",
    hist_empty: "Brak wpisów spełniających kryteria.",
    hist_col_track: "Utwór",
    hist_col_album: "Album",
    hist_col_listened: "Odsłuchano",
    hist_col_status: "Status",
    hist_col_when: "Kiedy",
    hist_status_completed: "Ukończony",
    hist_status_skipped: "Pominięty",
    hist_status_partial: "Częściowy",
    hist_session_label: "Sesja",
    hist_delete_all: "Usuń całą historię",
    hist_delete_confirm: "Trwale usunąć całą lokalną historię odsłuchów z IndexedDB? Tej operacji nie można cofnąć.",
    hist_deleted: "Historia odsłuchów została usunięta",
    // Sleep timer
    sleep_title: "Wyłącznik czasowy",
    sleep_off: "Wyłączony",
    sleep_active: "Wstrzymanie za {time}",
    sleep_end_track: "Po zakończeniu bieżącego utworu",
    sleep_end_queue: "Po zakończeniu ręcznej kolejki",
    sleep_end_track_active: "Wstrzymanie po bieżącym utworze",
    sleep_end_queue_active: "Wstrzymanie po ręcznej kolejce",
    sleep_started: "Wyłącznik czasowy uruchomiony",
    sleep_cancelled: "Wyłącznik czasowy anulowany",
    sleep_triggered: "Wyłącznik czasowy wstrzymał odtwarzanie",
    // Audio profiles
    audio_title: "Profile audio",
    audio_desc: "Zapisuj i przywracaj zweryfikowane ustawienia głośności Spotify. Klient Spotify Desktop nie udostępnia motywom API korektora dźwięku.",
    audio_name_placeholder: "Nazwa profilu (np. Słuchawki, Głośniki)",
    audio_save_current: "Zapisz bieżącą głośność",
    audio_empty: "Brak zapisanych profili audio.",
    audio_applied: "Zastosowano profil: {name}",
    // Presets
    preset_Obsidian: "Obsidian",
    preset_AMOLED: "AMOLED",
    preset_TokyoNight: "Tokyo Night",
    preset_Midnight: "Midnight",
    preset_Arctic: "Arctic",
    preset_Graphite: "Graphite",
    preset_Aurora: "Aurora",
    preset_Dynamic: "Dynamiczny",
    preset_name_prompt: "Nazwa presetu",
    preset_saved: "Preset zapisany",
    preset_deleted: "Preset usunięty",
    preset_imported: "Preset zaimportowany",
    preset_invalid: "Nieprawidłowy plik JSON presetu",
    // Settings categories
    settings_title: "Ustawienia Obsidian",
    settings_mode: "Tryb ustawień",
    settings_mode_basic: "Podstawowe",
    settings_mode_advanced: "Zaawansowane",
    dock_mini: "Mini odtwarzacz",
    mini_unsupported: "Mini odtwarzacz wymaga okna Picture-in-Picture w tej wersji Chromium.",
    group_personalization: "Personalizacja",
    group_spotify: "Spotify",
    group_playback: "Odtwarzanie",
    group_application: "Aplikacja",
    library_tabs: "Filtry Biblioteki",
    library_all: "Wszystko",
    layout_release_collapse: "Puść, aby zwinąć",
    layout_default: "domyślna",
    layout_fullh: "Kolumny na pełną wysokość",
    layout_fullh_desc: "Biblioteka i/lub Centrum odtwarzania sięgają do dołu okna, a dolny pasek mieści się między nimi",
    opt_fullh_none: "Wyłączone (pasek na całą szerokość)",
    opt_fullh_left: "Biblioteka",
    opt_fullh_right: "Centrum odtwarzania",
    opt_fullh_both: "Obie",
    s_customFont: "Link z Google Fonts lub nazwa czcionki",
    s_customFont_desc: "Wklej link z fonts.google.com (np. …/specimen/Poppins) albo nazwę zainstalowanej czcionki. Akceptowane są tylko linki Google Fonts. Puste = czcionka systemowa.",
    s_fontGlobal: "Zastosuj czcionkę w całym Spotify",
    s_fontGlobal_desc: "Zmienia też tekst na stronach Spotify, nie tylko w panelach Obsidian",
    opt_custom_font: "Własna",
    s_centerShowArtist: "Pokaż sekcję wykonawcy",
    s_centerShowAlbum: "Pokaż sekcję albumu",
    s_centerShowNext: "Pokaż następny utwór",
    s_centerArtMax: "Maksymalny rozmiar okładki",
    s_centerArtMax_desc: "Górny limit okładki w „Teraz odtwarzane”",
    s_focusHide: "Tryb skupienia ukrywa",
    s_focusHide_desc: "Co znika z ekranu w trybie skupienia",
    opt_focus_dim: "Tylko przyciemnij",
    opt_focus_sidebars: "Panele boczne",
    opt_focus_all: "Panele i górny pasek",
    s_focusDim: "Przyciemnienie w skupieniu",
    dock_this_device: "ten komputer",
    dock_no_devices: "Nie znaleziono urządzeń",
    dock_transfer_failed: "Nie udało się przełączyć urządzenia",
    layout_resize_v: "Zmień wysokość",
    layout_release_extend: "Puść, aby rozciągnąć do dołu",
    layout_release_retract: "Puść, aby oddać miejsce",
    layout_drag_up: "Przeciągnij w górę, aby skrócić",
    layout_drag_down: "Przeciągnij w dół, aby rozciągnąć",
    s_focusTimer: "Minutnik skupienia",
    s_focusTimer_desc: "Opcjonalny minutnik sesji skupienia",
    opt_focus_free: "Swobodny (stoper)",
    opt_focus_custom: "Własna długość",
    s_focusLength: "Długość skupienia",
    s_focusBreak: "Długość przerwy",
    focus_phase_focus: "Skupienie",
    focus_phase_break: "Przerwa",
    focus_pause: "Wstrzymaj",
    focus_resume: "Wznów",
    focus_skip: "Pomiń fazę",
    focus_break_notify: "Czas na przerwę",
    focus_back_notify: "Wracamy do skupienia",
    focus_done_notify: "Sesja skupienia zakończona",
    sleep_hint: "Wybierz czas albo zatrzymaj po bieżącym utworze lub kolejce ręcznej.",
    sleep_custom: "Własny czas",
    center_monthly: "{n} słuchaczy miesięcznie",
    center_bio: "O wykonawcy",
    center_bio_more: "Więcej",
    center_bio_less: "Mniej",
    album_type_album: "Album",
    album_type_single: "Singiel",
    album_type_compilation: "Kompilacja",
    s_cineArtSize: "Rozmiar okładki",
    s_cineArtSize_desc: "Rozmiar okładki na ekranach TV, Okładka, Teraz odtwarzane i Ambient",
    s_cineShowArtist: "Pokaż nazwę wykonawcy",
    center_drop_queue: "Upuść, aby dodać do kolejki",
    center_drop_none: "Nie ma czego dodać z tego elementu",
    center_drop_added: "Dodano do kolejki: {n}",
    center_drop_failed: "Nie udało się dodać do kolejki",
    s_typography_desc: "Każda czcionka jest pokazana tak, jak wygląda. Czcionki Google pobierają się z Google po wybraniu (albo po otwarciu tej listy, żeby pokazać podgląd).",
    fonts_group_system: "Zainstalowane na tym komputerze",
    fonts_group_google: "Google Fonts (pobierane online)",
    fonts_invalid: "Nie udało się odczytać czcionki. Użyj linku z fonts.google.com lub nazwy czcionki.",
    fonts_default: "domyślna Obsidian",
    settings_search: "Szukaj w ustawieniach…",
    settings_no_results: "Brak ustawień pasujących do wyszukiwania.",
    settings_reset_cat: "Resetuj sekcję",
    settings_reset_all: "Resetuj wszystkie ustawienia",
    settings_reset_all_confirm: "Zresetować wszystkie ustawienia Obsidian do wartości domyślnych? Najpierw zostanie zapisana kopia zapasowa.",
    settings_reset_done: "Przywrócono domyślne ustawienia",
    cat_general: "Ogólne",
    cat_appearance: "Wygląd",
    cat_presets: "Presety",
    cat_colors: "Kolory",
    cat_typography: "Typografia",
    cat_library: "Biblioteka",
    cat_home: "Strona główna",
    cat_artists: "Wykonawcy",
    cat_albums: "Albumy",
    cat_playlists: "Playlisty",
    cat_dock: "Dok odtwarzania",
    cat_center: "Centrum odtwarzania",
    cat_cinematic: "Tryb kinowy",
    cat_shuffle: "Inteligentny Shuffle",
    cat_history: "Historia odsłuchów",
    cat_audio: "Profile audio",
    cat_sleep: "Wyłącznik czasowy",
    cat_accessibility: "Dostępność",
    cat_shortcuts: "Skróty klawiszowe",
    cat_performance: "Wydajność",
    cat_privacy: "Prywatność",
    cat_storage: "Pamięć lokalna",
    cat_io: "Import i eksport",
    cat_language: "Język",
    cat_diagnostics: "Diagnostyka",
    cat_about: "O Obsidian",
    // Setting labels & descriptions
    s_artworkClick: "Kliknięcie okładki w doku",
    s_artworkClick_desc: "Akcja po kliknięciu okładki albumu w doku odtwarzania.",
    opt_navigate: "Otwórz stronę albumu",
    opt_cinematic: "Otwórz tryb kinowy",
    opt_center: "Przełącz Centrum odtwarzania",
    s_appearanceMode: "Harmonogram wyglądu",
    s_appearanceMode_desc: "Jeden stały preset, automatyczna zmiana dzień/noc lub dopasowanie do motywu systemu.",
    opt_manual: "Ręczny",
    opt_daynight: "Harmonogram dzień / noc",
    opt_system: "Zgodnie z systemem",
    s_dayPreset: "Preset dzienny / jasny",
    s_nightPreset: "Preset nocny / ciemny",
    s_dayStart: "Początek dnia (godzina)",
    s_nightStart: "Początek nocy (godzina)",
    s_radius: "Zaokrąglenie narożników",
    s_radius_desc: "Globalne zaokrąglenie kart, paneli i kontrolek.",
    s_borders: "Subtelne obramowania",
    s_borders_desc: "Wyświetlaj cienkie ramki wokół głównych powierzchni (przydatne na czystej czerni AMOLED).",
    s_ambientArtwork: "Subtelna poświata okładki",
    s_ambientArtwork_desc: "Delikatnie zabarwia tło dominującym kolorem bieżącej okładki.",
    s_accentOverride: "Własny kolor akcentu",
    s_accentOverride_desc: "Pozostaw puste, aby użyć koloru akcentu z aktywnego presetu.",
    s_dynamicAccent: "Dynamiczny akcent z okładki",
    s_dynamicAccent_desc: "Automatycznie dopasowuje kolor akcentu do okładki odtwarzanego utworu.",
    s_typography: "Krój pisma",
    opt_system_font: "Systemowy (Segoe UI Variable)",
    opt_inter: "Inter",
    opt_geometric: "Geometryczny bezszeryfowy",
    opt_mono: "Stałoszerokościowy",
    s_fontScale: "Skala tekstu",
    s_density: "Gęstość interfejsu",
    opt_compact: "Kompaktowa",
    opt_comfortable: "Komfortowa",
    opt_spacious: "Przestronna",
    s_libraryMode: "Układ biblioteki",
    opt_expanded: "Rozszerzony",
    opt_artwork: "Skupiony na okładkach",
    s_libraryArtwork: "Rozmiar okładek w bibliotece",
    s_hidePodcasts: "Ukryj sekcje podcastów",
    s_gridGap: "Odstęp siatki kart",
    s_gridGap_desc: "Spójne odstępy między kartami na Stronie głównej, w Wyszukiwaniu i u Wykonawców.",
    s_artistHeader: "Styl nagłówka wykonawcy",
    s_albumHeader: "Styl nagłówka albumu",
    s_playlistHeader: "Styl nagłówka playlisty",
    opt_hdr_cinematic: "Kinowy",
    opt_hdr_compact: "Kompaktowy",
    opt_hdr_dynamic: "Dynamiczny",
    opt_hdr_monochrome: "Monochromatyczny",
    opt_hdr_amoled: "AMOLED",
    s_playlistLayout: "Układ listy utworów",
    opt_standard: "Standardowy",
    opt_grid: "Siatka okładek",
    s_showAlbumCol: "Pokaż kolumnę Album",
    s_showDateCol: "Pokaż kolumnę Data dodania",
    s_dockEnabled: "Włącz Dok odtwarzania Obsidian",
    s_dockEnabled_desc: "Wyłącz, aby przywrócić natywny pasek odtwarzania Spotify.",
    s_dockLayout: "Gęstość doku",
    s_dockHeight: "Wysokość doku",
    s_dockArtwork: "Rozmiar okładki",
    s_progressStyle: "Styl paska postępu",
    opt_line: "Cienka linia",
    opt_thick: "Wyraźny tor",
    opt_pill: "Pigułka",
    s_timeDisplay: "Prawy licznik czasu",
    opt_total: "Całkowity czas",
    opt_remaining: "Pozostały czas",
    s_centerEnabled: "Włącz Centrum odtwarzania Obsidian",
    s_centerEnabled_desc: "Przebudowuje panel odtwarzania z zakładkami Teraz odtwarzane, Tekst i Kolejka.",
    s_centerDefaultTab: "Domyślna zakładka",
    s_centerLyricsSize: "Rozmiar czcionki tekstu w panelu",
    s_cineMode: "Domyślny tryb wyświetlania",
    s_cineBg: "Tryb tła",
    s_cineStaticColor: "Kolor jednolitego tła",
    s_cineAlign: "Wyrównanie tekstu",
    opt_left: "Do lewej",
    opt_align_center: "Wyśrodkowane",
    s_cineFontSize: "Rozmiar czcionki tekstu TV",
    s_cineLineHeight: "Interlinia tekstu",
    s_cineInactiveOpacity: "Widoczność nieaktywnych wersów",
    s_cineOffset: "Przesunięcie synchronizacji tekstu (ms)",
    s_cineIdle: "Ukrywaj kontrolki po bezczynności (s, 0 = nigdy)",
    s_cineBrightness: "Jasność tła",
    s_cineBlur: "Intensywność rozmycia okładki",
    s_cineIslandStyle: "Styl paska sterowania",
    s_cineIslandStyle_desc: "Wygląd pływającego paska na dole podczas odtwarzania",
    s_cineIslandOpacity: "Przezroczystość paska",
    s_clockFormat: "Format zegara",
    s_clock_group: "Ustawienia zegara (widoczne dla ekranu Minimalny zegar)",
    s_clockSeconds: "Pokaż sekundy",
    s_clockDate: "Pokaż datę",
    s_clockSize: "Rozmiar zegara",
    opt_island_transparent: "Przezroczysty",
    opt_island_glass: "Szkło",
    opt_island_solid: "Pełny",
    s_cineFullscreen: "Automatyczny pełny ekran",
    s_shuffleMode: "Aktywny tryb shuffle",
    s_shuffleRandom: "Losowość",
    s_shuffleDiversity: "Waga różnorodności",
    s_shuffleArtistSep: "Separacja wykonawców (utwory)",
    s_shuffleRecentHrs: "Wykluczenie ostatnio słuchanych (godz.)",
    s_shuffleSkipPen: "Kara za pominięcia",
    s_shuffleFavPref: "Preferencja ulubionych",
    s_shuffleRediscPref: "Preferencja odkrywania na nowo",
    s_shuffleQueueLen: "Długość generowanej kolejki",
    s_historyEnabled: "Zbieraj lokalną historię odsłuchów",
    s_historyEnabled_desc: "Zapisuje odtwarzania lokalnie w IndexedDB. Dane nigdy nie opuszczają urządzenia.",
    s_historyRetention: "Okres przechowywania (dni, 0 = bez limitu)",
    s_textContrast: "Kontrast tekstu",
    opt_high: "Wysoki",
    opt_soft: "Łagodny",
    s_focusRing: "Wskaźnik fokusu",
    s_scrollbar: "Styl pasków przewijania",
    opt_thin: "Cienkie",
    opt_minimal: "Minimalne",
    opt_native: "Natywne",
    s_perfMode: "Tryb wydajności",
    s_perfMode_desc: "Steruje animacjami, ekstrakcją kolorów z okładek oraz efektami wizualnymi.",
    opt_perf_balanced: "Zrównoważony",
    opt_perf_maximum: "Maksymalna wydajność",
    opt_perf_reduced: "Ograniczony ruch",
    opt_perf_full: "Pełna jakość wizualna",
    s_profiling: "Włącz profilowanie wydajności",
    s_profiling_desc: "Mierzy długie zadania, czas klatek i czasy modułów w Diagnostyce. Domyślnie wyłączone.",
    s_sc_palette: "Paleta poleceń",
    s_sc_settings: "Ustawienia Obsidian",
    s_sc_cinematic: "Tryb kinowy",
    s_sc_history: "Historia odsłuchów",
    s_sc_center: "Centrum odtwarzania",
    s_sc_focus: "Tryb skupienia",
    s_sc_shuffle: "Podgląd Inteligentnego Shuffle",
    sc_conflict_spotify: "Konflikt z wbudowanym skrótem Spotify",
    sc_conflict_action: "Powiela skrót dla: {other}",
    s_language: "Język interfejsu",
    opt_lang_auto: "Automatyczny (zgodnie ze Spotify)",
    opt_lang_en: "English (en-US)",
    opt_lang_pl: "Polski (pl-PL)",
    // Privacy & Storage
    priv_summary: "Obsidian działa w 100% lokalnie. Brak telemetrii, pikseli śledzących, zewnętrznych serwerów i zbierania danych uwierzytelniających Spotify.",
    priv_clear_caches: "Wyczyść pamięć podręczną",
    priv_caches_cleared: "Pamięć podręczna wyczyszczona",
    priv_export_all: "Eksportuj wszystkie dane lokalne (JSON)",
    priv_delete_observed: "Usuń zaobserwowaną historię",
    priv_delete_imported: "Usuń zaimportowaną historię",
    storage_records: "Wpisy w historii",
    // Import / Export config
    io_export_cfg: "Eksportuj konfigurację (JSON)",
    io_import_cfg: "Importuj konfigurację (JSON)",
    io_imported: "Konfiguracja zaimportowana i zweryfikowana",
    io_invalid: "Nieprawidłowy plik JSON konfiguracji",
    // Diagnostics
    diag_copy_report: "Kopiuj zanonimizowany raport",
    diag_version: "Wersja Obsidian",
    diag_schema: "Schemat konfiguracji",
    diag_spicetify: "Wersja Spicetify",
    diag_spotify: "Wersja Spotify",
    diag_preset: "Aktywny preset",
    diag_perf: "Tryb wydajności",
    diag_modules: "Status modułów",
    diag_caps: "Możliwości platformy",
    diag_listeners: "Nasłuchiwacze zdarzeń",
    diag_timers: "Aktywne timery",
    diag_observers: "Aktywne obserwatory",
    diag_caches: "Buforowane teksty / kolory okładek",
    diag_memory: "Pamięć sterty JS",
    diag_longtasks: "Długie zadania (>50 ms)",
    diag_timings: "Zmierzone czasy",
    diag_errors: "Ostatnie zanonimizowane błędy",
    diag_no_errors: "Brak zarejestrowanych błędów.",
    diag_profiling_off: "Włącz profilowanie w ustawieniach Wydajności, aby rejestrować metryki klatek i długich zadań.",
    // About
    about_desc: "Spójne, responsywne doświadczenie Spotify Desktop dla Spicetify z jednolitym systemem designu, Material Symbols Rounded, skalowalnymi i zamiennymi panelami bocznymi, jednorzędowym dokiem odtwarzania, Centrum odtwarzania, Inteligentnym Shuffle i trybem kinowym.",
    about_licenses: "Licencja MIT · Material Symbols Rounded by Google (Apache-2.0)"
  };

  // src/i18n/index.ts
  var DICTS = { "en-US": en, "pl-PL": pl };
  var current = "en-US";
  var missing = /* @__PURE__ */ new Set();
  function detectLocale(override, spotifyLocale, navLang) {
    if (override === "pl-PL" || override === "en-US") return override;
    const cand = (spotifyLocale || navLang || "en").toLowerCase();
    return cand.startsWith("pl") ? "pl-PL" : "en-US";
  }
  function setLocale(l) {
    current = l;
  }
  function locale() {
    return current;
  }
  function t(key, vars) {
    let s = DICTS[current][key];
    if (s === void 0) {
      missing.add(`${current}:${key}`);
      s = en[key] ?? key;
    }
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => k in vars ? String(vars[k]) : `{${k}}`);
    return s;
  }
  function tp(key, n, vars) {
    const cat = new Intl.PluralRules(current).select(n);
    const k = DICTS[current][`${key}_${cat}`] !== void 0 ? `${key}_${cat}` : `${key}_other`;
    return t(k, { n: new Intl.NumberFormat(current).format(n), ...vars });
  }

  // src/platform/selectors.ts
  var SELECTORS = {
    mainView: [".Root__main-view", "#main-view", "main"],
    globalNav: [".Root__globalNav", ".main-globalNav-globalNav", "#global-nav-bar"],
    topbarRight: [".main-globalNav-rightSection", ".main-topBar-topbarContentRight"],
    leftSidebar: [".Root__nav-bar", "#Desktop_LeftSidebar_Id", "[data-testid='left-sidebar']"],
    rightSidebar: [".Root__right-sidebar"],
    nowPlayingBar: [".Root__now-playing-bar", "[data-testid='now-playing-bar']", "footer"],
    connectButton: ["[data-testid='control-button-connect']", "[data-testid='devices-button']", ".main-nowPlayingBar-right button[aria-label*='onnect']", ".main-nowPlayingBar-right button[aria-label*='evice']", ".main-nowPlayingBar-right button[aria-label*='urządzeni']", ".main-nowPlayingBar-right button[aria-label*='Podłącz']"],
    fullscreenButton: ["[data-testid='fullscreen-mode-button']", "button[data-testid*='fullscreen']"],
    miniplayerButton: ["[data-testid='pip-toggle-button']", "button[data-testid*='pip']"],
    searchInput: ["[data-testid='search-input']", "input[role='combobox'][type='search']", "form[role='search'] input"],
    nativeNpvButton: ["[data-testid='control-button-npv']"],
    nativeQueueButton: ["[data-testid='control-button-queue']"]
  };
  function q(key, root = document) {
    for (const s of SELECTORS[key]) {
      const el = root.querySelector(s);
      if (el) return el;
    }
    return null;
  }
  function probe(key) {
    for (const s of SELECTORS[key]) if (document.querySelector(s)) return s;
    return null;
  }

  // src/core/dom.ts
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === void 0 || v === false) continue;
        if (k.startsWith("on") && typeof v === "function") {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "class") {
          el.className = String(v);
        } else if (v === true) {
          el.setAttribute(k, "");
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    for (const c of children) {
      if (c === null || c === void 0 || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }
  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }
  function setText(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  function setAttr(el, name, value) {
    if (value === null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  function sanitizeText(v, max = 500) {
    if (typeof v !== "string") return "";
    return v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);
  }
  function safeImageUrl(v) {
    if (typeof v !== "string") return "";
    if (v.startsWith("spotify:image:")) return `https://i.scdn.co/image/${v.slice(14).replace(/[^a-zA-Z0-9]/g, "")}`;
    if (/^https:\/\/[a-z0-9.-]+\.(scdn\.co|spotifycdn\.com|spotify\.com)\//i.test(v)) return v;
    return "";
  }
  var queue = /* @__PURE__ */ new Map();
  var rafId = 0;
  function scheduleWrite(key, fn) {
    queue.set(key, fn);
    if (rafId) return;
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb) => setTimeout(() => cb(0), 16);
    rafId = raf(() => {
      rafId = 0;
      const jobs = [...queue.values()];
      queue.clear();
      for (const j of jobs) {
        try {
          j();
        } catch (e) {
          console.warn("[Obsidian] write failed", e);
        }
      }
    });
  }

  // src/platform/track.ts
  function trackId(uri) {
    const parts = String(uri || "").split(":");
    return parts.length >= 3 ? parts[parts.length - 1] : "";
  }
  var num = (v) => {
    const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  function normalizeTrack(raw) {
    if (!raw || typeof raw !== "object") return null;
    const src = raw.contextTrack ?? raw;
    const uri = sanitizeText(src.uri, 200);
    if (!uri.startsWith("spotify:")) return null;
    const md = src.metadata ?? {};
    let artists = [];
    if (Array.isArray(src.artists) && src.artists.length) {
      artists = src.artists.map((a) => ({ name: sanitizeText(a?.name, 200), uri: sanitizeText(a?.uri, 200) })).filter((a) => a.name);
    } else if (md.artist_name) {
      const names = String(md.artist_name).split(", ");
      const uris = [md.artist_uri, ...Object.keys(md).filter((k) => /^artist_uri:\d+$/.test(k)).sort().map((k) => md[k])];
      artists = names.map((n, i) => ({ name: sanitizeText(n, 200), uri: sanitizeText(uris[i] ?? "", 200) }));
    }
    const album = src.album ?? {};
    const images = Array.isArray(album.images) ? album.images : Array.isArray(src.images) ? src.images : [];
    const imgCandidate = md.image_xlarge_url || md.image_large_url || md.image_url || md.image_small_url || images.sort((a, b) => num(b?.width) - num(a?.width))[0]?.url || src.image || "";
    const durationMs = num(src.duration?.milliseconds ?? src.duration_ms ?? src.durationMs ?? md.duration ?? src.duration);
    return {
      uri,
      uid: typeof src.uid === "string" ? src.uid : typeof raw.uid === "string" ? raw.uid : void 0,
      id: trackId(uri),
      title: sanitizeText(src.name ?? md.title ?? "", 300),
      artists,
      album: sanitizeText(album.name ?? md.album_title ?? "", 300),
      albumUri: sanitizeText(album.uri ?? md.album_uri ?? "", 200),
      image: safeImageUrl(imgCandidate),
      durationMs,
      isLocal: uri.startsWith("spotify:local:"),
      isEpisode: uri.startsWith("spotify:episode:") || src.type === "episode" || md.media_type === "audio" && !!md.show_name,
      provider: typeof raw.provider === "string" ? raw.provider : void 0
    };
  }
  function artistLine(t2) {
    return t2.artists.map((a) => a.name).join(", ");
  }

  // src/queue/parse.ts
  function sectionOf(t2) {
    const p = (t2.provider ?? "").toLowerCase();
    if (p === "queue") return "queue";
    if (p === "autoplay" || p === "recommendation" || p === "radio") return "autoplay";
    return "context";
  }
  function buildQueueModel(current2, rawNext, repeatMode = 0) {
    const upcoming = [];
    let dropped = 0;
    rawNext.forEach((t2, i) => {
      if (current2) {
        const sameUid = !!t2.uid && !!current2.uid && t2.uid === current2.uid;
        const uidUnknown = !t2.uid || !current2.uid;
        const headDuplicate = i === 0 && dropped === 0 && uidUnknown && t2.uri === current2.uri && repeatMode !== 2 && sectionOf(t2) !== "queue";
        if (sameUid || headDuplicate) {
          dropped++;
          return;
        }
      }
      upcoming.push(t2);
    });
    const queued = upcoming.filter((t2) => sectionOf(t2) === "queue");
    const autoplay = upcoming.filter((t2) => sectionOf(t2) === "autoplay");
    const context = upcoming.filter((t2) => sectionOf(t2) === "context");
    const sum = (a) => a.reduce((n, t2) => n + (t2.durationMs || 0), 0);
    const next = upcoming[0] ?? null;
    return {
      current: current2,
      queued,
      context,
      autoplay,
      upcoming,
      next,
      nextSection: next ? sectionOf(next) : null,
      droppedCurrent: dropped,
      totalMs: sum(upcoming),
      queuedMs: sum(queued)
    };
  }

  // src/platform/spotify.ts
  var S = () => globalThis.Spicetify;
  var safe = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  var SpotifyPlatform = class {
    events = new Emitter();
    unsubs = [];
    lyricsCache = /* @__PURE__ */ new Map();
    lyricsReq = /* @__PURE__ */ new Map();
    lastQueueSig = "";
    static isReady() {
      const s = S();
      return !!(s?.Player?.addEventListener && s?.Platform && s?.LocalStorage);
    }
    capabilities() {
      const s = S();
      const P = s?.Platform;
      return {
        player: !!s?.Player?.togglePlay,
        queueRead: !!s?.Queue || !!P?.PlayerAPI?.getQueue,
        queueAdd: typeof s?.addToQueue === "function",
        queueRemove: typeof s?.removeFromQueue === "function",
        queueClear: typeof P?.PlayerAPI?.clearQueue === "function",
        queueReorder: typeof P?.PlayerAPI?.reorderQueue === "function",
        history: typeof P?.History?.listen === "function",
        lyrics: typeof s?.CosmosAsync?.get === "function",
        playlistRead: typeof P?.PlaylistAPI?.getContents === "function",
        libraryRead: typeof P?.LibraryAPI?.getTracks === "function",
        libraryContains: typeof P?.LibraryAPI?.contains === "function",
        topbarButton: typeof s?.Topbar?.Button === "function",
        heart: typeof s?.Player?.toggleHeart === "function",
        playUri: typeof P?.PlayerAPI?.play === "function" || typeof s?.Player?.playUri === "function",
        locale: typeof s?.Locale?.getLocale === "function"
      };
    }
    /** Subscribes to native events once. Safe to call repeatedly. */
    connect() {
      if (this.unsubs.length) return;
      const s = S();
      const P = s?.Player;
      if (P?.addEventListener) {
        const song = () => {
          this.lastQueueSig = "";
          this.prefetchArtists();
          this.events.emit("song", this.snapshot());
          this.refreshQueue();
        };
        const pp = () => this.events.emit("playpause", this.snapshot());
        const prog = (e) => this.events.emit("progress", Number(e?.data) || this.progress());
        P.addEventListener("songchange", song);
        P.addEventListener("onplaypause", pp);
        P.addEventListener("onprogress", prog);
        this.unsubs.push(() => {
          P.removeEventListener?.("songchange", song);
          P.removeEventListener?.("onplaypause", pp);
          P.removeEventListener?.("onprogress", prog);
        });
      }
      this.hookLate();
      if (!this.historyHooked || !this.queueHooked) {
        let tries = 0;
        const id = setInterval(() => {
          this.hookLate();
          if (this.historyHooked && this.queueHooked || ++tries >= 60) clearInterval(id);
        }, 500);
        this.unsubs.push(() => clearInterval(id));
      }
    }
    historyHooked = false;
    queueHooked = false;
    hookLate() {
      const s = S();
      const H = s?.Platform?.History;
      if (!this.historyHooked && typeof H?.listen === "function") {
        const un = H.listen((loc) => this.events.emit("route", String(loc?.pathname ?? "")));
        this.historyHooked = true;
        if (typeof un === "function") this.unsubs.push(un);
      }
      const ev = s?.Platform?.PlayerAPI?._events;
      if (!this.queueHooked && typeof ev?.addListener === "function") {
        this.queueHooked = true;
        let timer = null;
        const onUpd = () => {
          if (timer) return;
          timer = setTimeout(() => {
            timer = null;
            this.refreshQueue();
          }, 120);
        };
        try {
          ev.addListener("queue_update", onUpd);
          ev.addListener("update", onUpd);
          this.unsubs.push(() => {
            if (timer) clearTimeout(timer);
            ev.removeListener?.("queue_update", onUpd);
            ev.removeListener?.("update", onUpd);
          });
        } catch {
        }
      }
    }
    disconnect() {
      this.historyHooked = false;
      this.queueHooked = false;
      for (const u of this.unsubs.splice(0)) {
        try {
          u();
        } catch {
        }
      }
    }
    /* ---------------- player ---------------- */
    snapshot() {
      const s = S();
      const P = s?.Player;
      const data = safe(() => P?.data, void 0) ?? {};
      const apiState = safe(() => s?.Platform?.PlayerAPI?._state, void 0) ?? {};
      const rawTrack = data.item ?? data.track ?? safe(() => s?.Queue?.track, void 0) ?? apiState.item;
      return {
        track: normalizeTrack(rawTrack),
        isPaused: data.isPaused ?? safe(() => P?.isPlaying ? !P.isPlaying() : true, true),
        shuffle: safe(() => !!P?.getShuffle?.(), false),
        repeat: safe(() => Number(P?.getRepeat?.()) || 0, 0),
        volume: safe(() => Number(P?.getVolume?.() ?? 1), 1),
        muted: safe(() => !!P?.getMute?.(), false),
        heart: safe(() => typeof P?.getHeart === "function" ? !!P.getHeart() : null, null),
        contextUri: String(data.context?.uri ?? data.context_uri ?? apiState.context?.uri ?? "")
      };
    }
    progress() {
      return safe(() => Number(S()?.Player?.getProgress?.()) || 0, 0);
    }
    duration() {
      return safe(() => Number(S()?.Player?.getDuration?.()) || 0, 0);
    }
    togglePlay() {
      safe(() => S()?.Player?.togglePlay?.(), void 0);
    }
    pause() {
      const P = S()?.Player;
      if (P?.pause) P.pause();
      else if (P?.data && !P.data.isPaused) P.togglePlay?.();
    }
    next() {
      safe(() => S()?.Player?.next?.(), void 0);
    }
    prev() {
      safe(() => S()?.Player?.back?.(), void 0);
    }
    seek(ms) {
      const P = S()?.Player;
      const d = this.duration();
      const clamped = Math.max(0, Math.min(d || ms, ms));
      if (S()?.Platform?.PlayerAPI?.seekTo) S().Platform.PlayerAPI.seekTo(clamped);
      else P?.seek?.(clamped <= 1 ? 0 : clamped);
    }
    setShuffle(v) {
      safe(() => S()?.Player?.setShuffle?.(v), void 0);
    }
    toggleShuffle() {
      safe(() => S()?.Player?.toggleShuffle?.(), void 0);
    }
    cycleRepeat() {
      const cur = safe(() => Number(S()?.Player?.getRepeat?.()) || 0, 0);
      safe(() => S()?.Player?.setRepeat?.((cur + 1) % 3), void 0);
    }
    setVolume(v) {
      safe(() => S()?.Player?.setVolume?.(Math.max(0, Math.min(1, v))), void 0);
    }
    toggleMute() {
      safe(() => S()?.Player?.toggleMute?.(), void 0);
    }
    toggleHeart() {
      safe(() => S()?.Player?.toggleHeart?.(), void 0);
    }
    /** Plays a track inside its context so Spotify keeps continuing the context natively. */
    async playInContext(contextUri, trackUri) {
      const P = S()?.Platform?.PlayerAPI;
      try {
        if (P?.play) {
          await P.play({ uri: contextUri }, {}, { skipTo: { uri: trackUri } });
          return true;
        }
        await S()?.Player?.playUri?.(trackUri);
        return true;
      } catch (e) {
        console.warn("[Obsidian] playInContext failed", e);
        return false;
      }
    }
    /* ---------------- Spotify Connect (real devices; the native popover cannot be anchored to our hidden bar) ---------------- */
    /** Devices from Platform.ConnectDevicesAPI (name, type, active, enabled). Empty when the API is unavailable. */
    async connectDevices() {
      const D = S()?.Platform?.ConnectDevicesAPI;
      if (typeof D?.getDevices !== "function") return [];
      try {
        const list = await D.getDevices() ?? [];
        return list.map((d) => ({
          id: String(d.connectStateId || d.id || ""),
          name: sanitizeText(d.name ?? "", 80) || "—",
          type: String(d.type ?? "").toLowerCase(),
          active: !!d.isActive,
          local: !!d.isLocal,
          disabled: !!d.isDisabled
        })).filter((d) => d.id);
      } catch (e) {
        console.warn("[Obsidian] getDevices failed", e);
        return [];
      }
    }
    /** Moves playback to a device (this computer: pull; others: Connect transfer). Returns false on failure. */
    async connectTransfer(dev) {
      const T = S()?.Platform?.ConnectTransferAPI;
      if (dev.active) return true;
      try {
        if (dev.local && typeof T?.pullToLocalDevice === "function") await T.pullToLocalDevice(void 0, 0);
        else if (typeof T?.transferPlayback === "function") await T.transferPlayback(dev.id, void 0);
        else return false;
        return true;
      } catch (e) {
        console.warn("[Obsidian] transfer failed", e);
        return false;
      }
    }
    /* ---------------- artist metadata ---------------- */
    artistCache = /* @__PURE__ */ new Map();
    /** Real artist portrait via Spicetify.GraphQL (queryArtistOverview, the client's own session). Bounded cache. */
    artistImage(uri) {
      const id = trackId(uri);
      const hit = this.artistCache.get(id);
      if (hit) return hit;
      const stored = this.storedArtistImages()[id];
      if (stored) {
        const ready = Promise.resolve(stored);
        this.artistCache.set(id, ready);
        return ready;
      }
      const G = S()?.GraphQL;
      const p = !id || typeof G?.Request !== "function" || !G?.Definitions?.queryArtistOverview ? Promise.resolve("") : Promise.resolve(G.Request(G.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true })).then((r) => {
        const src = r?.data?.artistUnion?.visuals?.avatarImage?.sources ?? [];
        const pick2 = [...src].sort((x, y) => (x?.width ?? 0) - (y?.width ?? 0)).find((i) => (i?.width ?? 0) >= 160) ?? src[0];
        const url = safeImageUrl(pick2?.url ?? "");
        if (url) this.rememberArtistImage(id, url);
        return url;
      }).catch(() => "");
      if (this.artistCache.size > 80) this.artistCache.delete(this.artistCache.keys().next().value);
      this.artistCache.set(id, p);
      return p;
    }
    artistInfoCache = /* @__PURE__ */ new Map();
    /** Real artist metadata from Spotify's own GraphQL (monthly listeners, followers, bio). Nothing is invented: missing fields stay null. */
    artistInfo(uri) {
      const hit = this.artistInfoCache.get(uri);
      if (hit) return hit;
      const G = S()?.GraphQL;
      const p = typeof G?.Request !== "function" || !G?.Definitions?.queryArtistOverview ? Promise.resolve(null) : Promise.resolve(G.Request(G.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true })).then((r) => {
        const a = r?.data?.artistUnion;
        if (!a) return null;
        const n = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
        const bio = typeof a.profile?.biography?.text === "string" ? sanitizeText(a.profile.biography.text.replace(/<[^>]+>/g, ""), 1200) : "";
        return { monthlyListeners: n(a.stats?.monthlyListeners), followers: n(a.stats?.followers), bio: bio || null, verified: a.profile?.verified === true };
      }).catch(() => null);
      if (this.artistInfoCache.size > 60) this.artistInfoCache.delete(this.artistInfoCache.keys().next().value);
      this.artistInfoCache.set(uri, p);
      return p;
    }
    albumInfoCache = /* @__PURE__ */ new Map();
    /** Album facts (year, type, track count, total duration of the first 50 tracks' sum when complete). */
    albumInfo(uri) {
      const hit = this.albumInfoCache.get(uri);
      if (hit) return hit;
      const G = S()?.GraphQL;
      const p = typeof G?.Request !== "function" || !G?.Definitions?.getAlbum ? Promise.resolve(null) : Promise.resolve(G.Request(G.Definitions.getAlbum, { uri, locale: "", offset: 0, limit: 50 })).then((r) => {
        const a = r?.data?.albumUnion;
        if (!a) return null;
        const total = Number(a.tracksV2?.totalCount) || 0;
        const items = a.tracksV2?.items ?? [];
        const ms = items.reduce((n, i) => n + (Number(i?.track?.duration?.totalMilliseconds) || 0), 0);
        const iso = String(a.date?.isoString ?? "");
        const year = Number(a.date?.year) || Number(iso.slice(0, 4)) || null;
        return { type: String(a.type ?? "").toUpperCase(), year, tracks: total || null, durationMs: items.length === total && ms > 0 ? ms : null };
      }).catch(() => null);
      if (this.albumInfoCache.size > 60) this.albumInfoCache.delete(this.albumInfoCache.keys().next().value);
      this.albumInfoCache.set(uri, p);
      return p;
    }
    storedArtistImages() {
      try {
        return JSON.parse(localStorage.getItem("obsidian:artist-img") || "{}") || {};
      } catch {
        return {};
      }
    }
    /** Persist image URLs (not tokens) so portraits show instantly next time; bounded to 200 entries. */
    rememberArtistImage(id, url) {
      try {
        const all = this.storedArtistImages();
        all[id] = url;
        const keys = Object.keys(all);
        for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k];
        localStorage.setItem("obsidian:artist-img", JSON.stringify(all));
      } catch {
      }
    }
    /** Warm the cache for the current track's artists so the Playback Center never waits on the network. */
    prefetchArtists() {
      for (const a of this.snapshot().track?.artists ?? []) if (a.uri) void this.artistImage(a.uri);
    }
    /* ---------------- queue ---------------- */
    queue() {
      const s = S();
      const Q = safe(() => s?.Queue, void 0);
      const map = (arr) => (Array.isArray(arr) ? arr : []).filter((x) => !x?.removed?.length && !x?.blocked?.length).map(normalizeTrack).filter((t2) => !!t2 && !t2.uri.startsWith("spotify:delimiter"));
      if (Q) {
        return this.finishQueue(normalizeTrack(safe(() => Q.track, void 0)) ?? this.snapshot().track, map(safe(() => Q.nextTracks, [])), map(safe(() => Q.prevTracks, [])));
      }
      return this.finishQueue(this.snapshot().track, [], []);
    }
    /** Strips the current occurrence from the upcoming list and builds the classified model. */
    finishQueue(current2, rawNext, prev) {
      const model = buildQueueModel(current2, rawNext, this.snapshot().repeat);
      return { current: current2, next: model.upcoming, prev, model };
    }
    /** Re-reads the queue (preferring whichever of Spicetify.Queue or PlayerAPI.getQueue actually has tracks). */
    async refreshQueue() {
      const s = S();
      let snap = this.queue();
      const api = s?.Platform?.PlayerAPI;
      if (snap.next.length === 0 && typeof api?.getQueue === "function") {
        try {
          const r = await api.getQueue();
          const map = (arr) => (Array.isArray(arr) ? arr : []).map(normalizeTrack).filter((t2) => !!t2 && !t2.uri.startsWith("spotify:delimiter"));
          const next = [...map(r?.queued), ...map(r?.nextUp)];
          const current2 = normalizeTrack(r?.current) ?? snap.current;
          if (next.length > 0 || current2) snap = this.finishQueue(current2, next, map(r?.prevTracks));
        } catch {
        }
      }
      const sig = `${snap.current?.uid ?? snap.current?.uri}|${this.snapshot().repeat}|${snap.next.map((t2) => t2.uid ?? t2.uri).join(",")}`;
      if (sig !== this.lastQueueSig) {
        this.lastQueueSig = sig;
        this.events.emit("queue", snap);
      }
      return snap;
    }
    async addToQueue(uris) {
      const s = S();
      if (typeof s?.addToQueue !== "function" || uris.length === 0) return false;
      try {
        await s.addToQueue(uris.map((uri) => ({ uri })));
        this.refreshQueue();
        return true;
      } catch (e) {
        console.warn("[Obsidian] addToQueue failed", e);
        return false;
      }
    }
    async removeFromQueue(tracks) {
      const s = S();
      if (typeof s?.removeFromQueue !== "function") return false;
      try {
        await s.removeFromQueue(tracks.map((t2) => t2.uid ? { uri: t2.uri, uid: t2.uid } : { uri: t2.uri }));
        this.refreshQueue();
        return true;
      } catch (e) {
        console.warn("[Obsidian] removeFromQueue failed", e);
        return false;
      }
    }
    async clearQueue() {
      const api = S()?.Platform?.PlayerAPI;
      if (typeof api?.clearQueue !== "function") return false;
      try {
        await api.clearQueue();
        this.refreshQueue();
        return true;
      } catch {
        return false;
      }
    }
    /** Moves a queued track before another (PlayerAPI.reorderQueue; capability-checked). */
    async moveInQueue(track, before) {
      const api = S()?.Platform?.PlayerAPI;
      if (typeof api?.reorderQueue !== "function" || !track.uid) return false;
      try {
        await api.reorderQueue([{ uri: track.uri, uid: track.uid }], before?.uid ? { before: { uri: before.uri, uid: before.uid } } : {});
        this.refreshQueue();
        return true;
      } catch (e) {
        console.warn("[Obsidian] reorderQueue failed", e);
        return false;
      }
    }
    /* ---------------- context / library ---------------- */
    async contextTracks(contextUri, limit = 5e3) {
      const P = S()?.Platform;
      try {
        if (contextUri.includes(":playlist:") && P?.PlaylistAPI?.getContents) {
          const r = await P.PlaylistAPI.getContents(contextUri, { limit });
          return (r?.items ?? []).map(normalizeTrack).filter((t2) => !!t2);
        }
        if (contextUri.endsWith(":collection") && P?.LibraryAPI?.getTracks) {
          const r = await P.LibraryAPI.getTracks({ limit, offset: 0 });
          return (r?.items ?? []).map(normalizeTrack).filter((t2) => !!t2);
        }
      } catch (e) {
        console.warn("[Obsidian] contextTracks failed", e);
      }
      return null;
    }
    async playlistMeta(uri) {
      const P = S()?.Platform?.PlaylistAPI;
      if (!P?.getMetadata) return null;
      try {
        const m = await P.getMetadata(uri);
        return { name: String(m?.name ?? ""), owner: String(m?.owner?.displayName ?? m?.owner?.name ?? ""), total: Number(m?.totalLength ?? 0) };
      } catch {
        return null;
      }
    }
    async savedStatus(uris) {
      const L = S()?.Platform?.LibraryAPI;
      if (typeof L?.contains !== "function" || !uris.length) return null;
      try {
        const r = await L.contains(...uris);
        return Array.isArray(r) ? r.map(Boolean) : null;
      } catch {
        return null;
      }
    }
    /* ---------------- lyrics ---------------- */
    async lyrics(uri) {
      const id = trackId(uri);
      if (!id || !uri.startsWith("spotify:track:")) return { status: "unavailable" };
      const cached = this.lyricsCache.get(id);
      if (cached) return cached;
      const inflight = this.lyricsReq.get(id);
      if (inflight) return inflight;
      const s = S();
      if (typeof s?.CosmosAsync?.get !== "function") return { status: "unavailable" };
      const p = (async () => {
        try {
          const res = await s.CosmosAsync.get(`https://spclient.wg.spotify.com/color-lyrics/v2/track/${id}?format=json&vocalRemoval=false&market=from_token`);
          return parseLyrics(res);
        } catch (e) {
          const code = Number(e?.status ?? e?.code);
          return code === 404 ? { status: "none" } : { status: "error" };
        }
      })();
      this.lyricsReq.set(id, p);
      const r = await p;
      this.lyricsReq.delete(id);
      if (r.status !== "error") {
        this.lyricsCache.set(id, r);
        if (this.lyricsCache.size > 60) this.lyricsCache.delete(this.lyricsCache.keys().next().value);
      }
      return r;
    }
    lyricsCacheSize() {
      return this.lyricsCache.size;
    }
    clearCaches() {
      this.lyricsCache.clear();
    }
    /* ---------------- navigation & native UI ---------------- */
    navigate(path) {
      S()?.Platform?.History?.push?.(path);
    }
    back() {
      S()?.Platform?.History?.goBack?.();
    }
    forward() {
      S()?.Platform?.History?.goForward?.();
    }
    route() {
      return String(S()?.Platform?.History?.location?.pathname ?? "");
    }
    uriToPath(uri) {
      const m = /^spotify:(artist|album|playlist|track|show|episode|user):([^:]+)/.exec(uri);
      if (!m) return null;
      return `/${m[1]}/${m[2]}`;
    }
    clickNative(key) {
      const el = q(key);
      if (!el) return false;
      el.click();
      return true;
    }
    hasNative(key) {
      return !!q(key);
    }
    notify(msg, isError = false) {
      if (!msg) return;
      safe(() => S()?.showNotification?.(String(msg), isError, 2600), void 0);
    }
    spotifyLocale() {
      try {
        return S()?.Locale?.getLocale?.() ?? null;
      } catch {
        return null;
      }
    }
    versions() {
      const s = S();
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const m = /Spotify\/([\d.]+)/.exec(ua);
      return {
        spicetify: typeof s?.Config?.version === "string" ? s.Config.version : null,
        spotify: typeof s?.Platform?.version === "string" ? s.Platform.version : m ? m[1] : null
      };
    }
    topbarButton(label, svg, onClick) {
      const T = S()?.Topbar;
      if (typeof T?.Button !== "function") return null;
      try {
        const b = new T.Button(label, svg, onClick, false, true);
        return () => b.deregister?.();
      } catch {
        return null;
      }
    }
  };
  function parseLyrics(res) {
    const ly = res?.lyrics;
    if (!ly || !Array.isArray(ly.lines) || ly.lines.length === 0) return { status: "none" };
    const synced = ly.syncType === "LINE_SYNCED" || ly.syncType === "SYLLABLE_SYNCED";
    const lines = ly.lines.map((l) => {
      const sy = Array.isArray(l.syllables) && l.syllables.length ? l.syllables.map((x) => ({ startMs: Number(x.startTimeMs) || 0, text: String(x.chars ?? x.text ?? "") })) : null;
      const end = Number(l.endTimeMs);
      return { startMs: Number(l.startTimeMs) || 0, endMs: Number.isFinite(end) && end > 0 ? end : null, text: String(l.words ?? "").replace(/[\u0000-\u001f]/g, ""), syllables: ly.syncType === "SYLLABLE_SYNCED" ? sy : null };
    });
    if (synced && lines.every((l) => l.startMs === 0)) return { status: "unsynced", lines, provider: String(ly.provider ?? "spotify") };
    return { status: synced ? "synced" : "unsynced", lines, provider: String(ly.provider ?? "spotify") };
  }

  // src/core/color.ts
  var HEX_RE = /^#[0-9a-fA-F]{6}$/;
  function normalizeHex(val, fallback) {
    if (typeof val !== "string") return fallback;
    const s = val.trim();
    const h2 = s.startsWith("#") ? s : `#${s}`;
    if (/^#[0-9a-fA-F]{3}$/.test(h2)) return `#${h2[1]}${h2[1]}${h2[2]}${h2[2]}${h2[3]}${h2[3]}`.toLowerCase();
    return HEX_RE.test(h2) ? h2.toLowerCase() : fallback;
  }
  function hexToRgb(hex) {
    const int = parseInt(normalizeHex(hex, "#000000").slice(1), 16);
    return { r: int >> 16 & 255, g: int >> 8 & 255, b: int & 255 };
  }
  function rgbToHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${c(r)}${c(g)}${c(b)}`;
  }
  function mix(a, b, t2) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x.r + (y.r - x.r) * t2, x.g + (y.g - x.g) * t2, x.b + (y.b - x.b) * t2);
  }
  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrastRatio(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function onColor(bg) {
    return contrastRatio(bg, "#0a0a0c") >= contrastRatio(bg, "#fafafa") ? "#0a0a0c" : "#fafafa";
  }
  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    let h2 = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h2 = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h2 = (bn - rn) / d + 2;
      else h2 = (rn - gn) / d + 4;
      h2 /= 6;
    }
    return { h: h2 * 360, s: s * 100, l: l * 100 };
  }
  function hslToHex(h2, s, l) {
    const sn = s / 100, ln = l / 100;
    const k = (n) => (n + h2 / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
  }
  function dominantAccent(data) {
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const { s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      const score = s * (1 - Math.abs(l - 55) / 60);
      if (score > bestScore) {
        bestScore = score;
        best = { r: data[i], g: data[i + 1], b: data[i + 2] };
      }
    }
    if (!best) return null;
    const hsl = rgbToHsl(best.r, best.g, best.b);
    if (hsl.s < 12) return hslToHex(hsl.h, 0, 72);
    return hslToHex(hsl.h, Math.max(45, Math.min(80, hsl.s)), Math.max(58, Math.min(72, hsl.l)));
  }

  // src/state/config.ts
  var VERSION = "5.3.0";
  var RELEASE_NAME = "Desktop Experience";
  var SCHEMA_VERSION = 7;
  var STORAGE_KEY = "obsidian:config:v7";
  var BACKUP_KEY = "obsidian:config:backup";
  var LEGACY_KEYS = ["obsidian:config:v6", "obsidian:config:v5", "obsidian:config:v4", "obsidian:config:v3"];
  var BUILTIN_PRESETS = {
    Obsidian: { bg: "#09090b", surface1: "#101014", surface2: "#17171c", surface3: "#202027", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" },
    AMOLED: { bg: "#000000", surface1: "#000000", surface2: "#0c0c0e", surface3: "#16161a", text: "#fafafa", subtext: "#a1a1aa", muted: "#6b6b73", accent: "#e8e8ea", border: "#1a1a1f" },
    TokyoNight: { bg: "#1a1b26", surface1: "#16161e", surface2: "#1f2335", surface3: "#292e42", text: "#c0caf5", subtext: "#9aa5ce", muted: "#565f89", accent: "#bb9af7", border: "#2a2f45" },
    Midnight: { bg: "#060a14", surface1: "#0a1020", surface2: "#0f172a", surface3: "#17223b", text: "#eef2ff", subtext: "#9aa8c0", muted: "#5d6b84", accent: "#38bdf8", border: "#1a2540" },
    Arctic: { bg: "#f4f6f9", surface1: "#ffffff", surface2: "#eceff4", surface3: "#e1e6ee", text: "#111827", subtext: "#4b5563", muted: "#8a94a6", accent: "#0b72e7", border: "#d6dbe4" },
    Graphite: { bg: "#121214", surface1: "#17171a", surface2: "#1d1d21", surface3: "#26262b", text: "#f4f4f5", subtext: "#a1a1aa", muted: "#6f6f78", accent: "#d4d4d8", border: "#2a2a30" },
    Aurora: { bg: "#0a0912", surface1: "#0f0d19", surface2: "#161325", surface3: "#1f1b34", text: "#f5f3ff", subtext: "#aaa6c2", muted: "#77729a", accent: "#a78bfa", border: "#262140" },
    Dynamic: { bg: "#09090b", surface1: "#101014", surface2: "#17171c", surface3: "#202027", text: "#f4f4f6", subtext: "#a6a6b0", muted: "#6e6e78", accent: "#8ab4ff", border: "#24242c" }
  };
  var PRESET_KEYS = ["bg", "surface1", "surface2", "surface3", "text", "subtext", "muted", "accent", "border"];
  var ENUMS = {
    language: ["auto", "en-US", "pl-PL"],
    appearanceMode: ["manual", "daynight", "system"],
    typography: ["system", "inter", "geometric", "mono", "custom"],
    focusHide: ["dim", "sidebars", "all"],
    focusTimer: ["free", "pomodoro", "custom"],
    density: ["compact", "comfortable", "spacious"],
    libraryMode: ["expanded", "compact", "artwork"],
    headerStyle: ["cinematic", "compact", "dynamic", "monochrome", "amoled"],
    playlistLayout: ["compact", "standard", "expanded", "grid"],
    dockLayout: ["standard", "compact"],
    progressStyle: ["line", "thick", "pill"],
    timeDisplay: ["total", "remaining"],
    artworkClickAction: ["navigate", "cinematic", "center"],
    centerTab: ["now", "lyrics", "queue"],
    cinematicMode: ["tv", "lyrics", "artwork", "clock", "nowplaying", "ambient"],
    cinematicBg: ["amoled", "static", "gradient", "ambient", "blurred", "mono"],
    cinematicAlign: ["left", "center"],
    sidebarFullHeight: ["none", "left", "right", "both"],
    cinematicIslandStyle: ["transparent", "glass", "solid"],
    cinematicClockFormat: ["24h", "12h"],
    shuffleMode: ["native", "random", "balanced", "discovery", "favorites", "rediscover", "flow", "diversity", "album", "antirepeat", "custom"],
    performanceMode: ["balanced", "maximum", "reduced", "full"],
    textContrast: ["standard", "high", "soft"],
    focusRing: ["normal", "high"],
    scrollbarStyle: ["thin", "minimal", "native"]
  };
  var DEFAULT_SHORTCUTS = {
    palette: "Ctrl+K",
    settings: "Alt+O",
    cinematic: "Alt+L",
    history: "Alt+H",
    center: "Alt+P",
    focus: "Alt+F",
    shuffle: "Alt+S"
  };
  var DEFAULT_WEIGHTS = {
    randomness: 0.35,
    diversity: 0.6,
    artistSeparation: 3,
    recentExclusionHours: 6,
    skipPenalty: 0.5,
    favoritePreference: 0.5,
    rediscoveryPreference: 0.5,
    queueLength: 30
  };
  var DEFAULT_CONFIG = {
    schemaVersion: SCHEMA_VERSION,
    language: "auto",
    preset: "Obsidian",
    customPresets: {},
    appearanceMode: "manual",
    dayPreset: "Arctic",
    nightPreset: "Obsidian",
    dayStartHour: 7,
    nightStartHour: 19,
    accentOverride: "",
    dynamicAccent: false,
    radius: 10,
    borders: false,
    ambientArtwork: false,
    typography: "custom",
    customFont: "",
    fontFamily: "Cascadia Code",
    fontCssUrl: "",
    fontEverywhere: true,
    focusHide: "dim",
    focusTimer: "free",
    focusLength: 25,
    focusBreak: 5,
    focusDim: 0.14,
    centerShowArtist: true,
    centerShowAlbum: true,
    centerShowNext: true,
    centerArtMax: 480,
    fontScale: 100,
    sidebarSwap: false,
    leftCollapsed: false,
    rightCollapsed: false,
    leftWidth: 280,
    rightWidth: 340,
    density: "comfortable",
    gridGap: 16,
    libraryMode: "expanded",
    libraryArtwork: 48,
    hidePodcasts: false,
    artistHeader: "cinematic",
    albumHeader: "dynamic",
    playlistHeader: "dynamic",
    playlistLayout: "standard",
    showAlbumColumn: true,
    showDateAddedColumn: true,
    dockEnabled: true,
    dockLayout: "standard",
    dockHeight: 76,
    dockArtwork: 48,
    progressStyle: "line",
    timeDisplay: "total",
    artworkClickAction: "navigate",
    centerEnabled: true,
    centerDefaultTab: "now",
    centerLyricsSize: 19,
    cinematicMode: "tv",
    cinematicBg: "amoled",
    cinematicStaticColor: "#09090b",
    cinematicAlign: "left",
    cinematicFontSize: 52,
    cinematicLineHeight: 1.35,
    cinematicInactiveOpacity: 0.32,
    cinematicOffsetMs: 0,
    cinematicIdleSec: 3,
    cinematicBrightness: 0.5,
    cinematicBlur: 48,
    cinematicFullscreen: false,
    cinematicArtSize: 400,
    cinematicShowArtist: true,
    sidebarFullHeight: "none",
    cinematicIslandStyle: "glass",
    cinematicIslandOpacity: 0.35,
    cinematicClockFormat: "24h",
    cinematicClockSeconds: false,
    cinematicClockDate: true,
    cinematicClockSize: 132,
    shuffleMode: "native",
    shuffleWeights: DEFAULT_WEIGHTS,
    historyEnabled: true,
    historyRetentionDays: 0,
    audioProfiles: [],
    textContrast: "standard",
    focusRing: "normal",
    scrollbarStyle: "thin",
    performanceMode: "balanced",
    profiling: false,
    shortcuts: DEFAULT_SHORTCUTS,
    unknown: {}
  };
  function clamp(v, min, max, fb) {
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  }
  function pick(v, allowed, fb) {
    return typeof v === "string" && allowed.includes(v) ? v : fb;
  }
  var bool = (v, fb) => typeof v === "boolean" ? v : fb;
  var str = (v, fb, max = 64) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fb;
  function sanitizePresetName(name) {
    return typeof name === "string" ? name.replace(/[^\p{L}\p{N} _\-]/gu, "").trim().slice(0, 32) : "";
  }
  function validatePreset(v, base = BUILTIN_PRESETS.Obsidian) {
    if (!v || typeof v !== "object") return null;
    const o = v;
    const out = {};
    for (const k of PRESET_KEYS) out[k] = normalizeHex(o[k], base[k]);
    return out;
  }
  function validateCustomPresets(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [k, v] of Object.entries(raw)) {
      const name = sanitizePresetName(k);
      if (!name || BUILTIN_PRESETS[name]) continue;
      const p = validatePreset(v);
      if (p) out[name] = p;
      if (Object.keys(out).length >= 50) break;
    }
    return out;
  }
  var MIGRATIONS = {
    3: (s) => ({ ...s, schemaVersion: 4 }),
    4: (s) => {
      const o = { ...s };
      if (o.animationSpeed === "smooth") o.animationSpeed = "balanced";
      if (typeof o.cinematicShortcut === "string" && !o.shortcutCinematic) o.shortcutCinematic = o.cinematicShortcut;
      if (o.cinematicAmoled === true && !o.cinematicBg) o.cinematicBg = "amoled";
      else if (o.cinematicAmbient === true && !o.cinematicBg) o.cinematicBg = "ambient";
      delete o.cinematicShortcut;
      delete o.cinematicAmoled;
      delete o.cinematicAmbient;
      o.schemaVersion = 5;
      return o;
    },
    5: (s) => {
      const o = { ...s };
      const mv = (from, to, map) => {
        if (from in o) {
          if (!(to in o)) o[to] = map ? map(o[from]) : o[from];
          delete o[from];
        }
      };
      const preset = BUILTIN_PRESETS[String(o.preset)];
      if (typeof o.accentColor === "string" && preset && normalizeHex(o.accentColor, "") === preset.accent) delete o.accentColor;
      mv("accentColor", "accentOverride");
      delete o.backgroundColor;
      delete o.surfaceBrightness;
      mv("borderRadius", "radius", (v) => clamp(v, 0, 20, 10));
      if (o.autoDayNight === true) o.appearanceMode = "daynight";
      delete o.autoDayNight;
      delete o.panelSpacing;
      delete o.glassEffects;
      delete o.glowIntensity;
      if (o.headerStyle === "dark") o.artistHeader = o.albumHeader = o.playlistHeader = "amoled";
      else if (o.headerStyle === "native") o.artistHeader = o.albumHeader = o.playlistHeader = "dynamic";
      delete o.headerStyle;
      delete o.cmdPaletteEnabled;
      if (o.sidebarStyle === "minimal") o.libraryMode = "compact";
      delete o.sidebarStyle;
      mv("rightSidebarWidth", "centerWidth", (v) => v === 0 ? 340 : v);
      delete o.npvAbout;
      delete o.npvCredits;
      delete o.npvRelated;
      mv("pcLyricsSize", "centerLyricsSize");
      mv("playerLayout", "dockLayout");
      mv("artworkSize", "dockArtwork");
      delete o.playButtonSize;
      if (o.dynamicColors === "accent" || o.dynamicColors === "both") o.dynamicAccent = true;
      delete o.dynamicColors;
      if (o.cinematicBg === "dark") o.cinematicBg = "gradient";
      delete o.cinematicWordHighlight;
      if (o.typography === "segoe") o.typography = "system";
      if ("fontSize" in o) {
        o.fontScale = clamp(Math.round(Number(o.fontSize) / 14 * 100), 85, 125, 100);
        delete o.fontSize;
      }
      if (o.scrollbarStyle === "hidden") o.scrollbarStyle = "minimal";
      if (typeof o.performanceMode === "boolean") o.performanceMode = o.performanceMode ? "maximum" : o.animationsEnabled === false ? "reduced" : "balanced";
      delete o.animationsEnabled;
      delete o.animationSpeed;
      const sc = { ...o.shortcuts };
      if (typeof o.shortcutSettings === "string") sc.settings = o.shortcutSettings;
      if (typeof o.shortcutCinematic === "string") sc.cinematic = o.shortcutCinematic;
      if (typeof o.shortcutCommand === "string") sc.palette = o.shortcutCommand;
      delete o.shortcutSettings;
      delete o.shortcutCinematic;
      delete o.shortcutCommand;
      o.shortcuts = sc;
      o.schemaVersion = 6;
      return o;
    },
    6: (s) => {
      const o = { ...s };
      if (typeof o.sidebarWidth === "number" && o.sidebarWidth >= 220) o.leftWidth = o.sidebarWidth;
      delete o.sidebarWidth;
      if (typeof o.centerWidth === "number" && o.centerWidth >= 280) o.rightWidth = o.centerWidth;
      delete o.centerWidth;
      if (o.dockLayout === "compact" || o.dockLayout === "minimal") o.dockLayout = "compact";
      else o.dockLayout = "standard";
      if (typeof o.dockHeight === "number") o.dockHeight = clamp(o.dockHeight, 64, 92, 76);
      if (typeof o.dockArtwork === "number") o.dockArtwork = clamp(o.dockArtwork, 40, 64, 48);
      for (const k of [
        "goalsEnabled",
        "goalDailyMin",
        "goalWeeklyMin",
        "goalWeeklyNewArtists",
        "hideHomeRecommendations",
        "dockControlScale",
        "dockRadius",
        "dockBackground",
        "dockShowAlbum",
        "dockShowLyrics",
        "dockShowQueue",
        "dockShowConnect",
        "dockShowCinematic",
        "dockShowFullscreen"
      ]) delete o[k];
      if (o.shortcuts && typeof o.shortcuts === "object") {
        const sc = { ...o.shortcuts };
        delete sc.analytics;
        o.shortcuts = sc;
      }
      o.schemaVersion = 7;
      return o;
    }
  };
  function migrate(raw) {
    let o = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
    let v = typeof o.schemaVersion === "number" ? o.schemaVersion : 3;
    const from = v;
    if (v > SCHEMA_VERSION) v = SCHEMA_VERSION;
    while (v < SCHEMA_VERSION && MIGRATIONS[v]) {
      o = MIGRATIONS[v](o);
      v = typeof o.schemaVersion === "number" ? o.schemaVersion : v + 1;
    }
    return { data: o, from };
  }
  var KNOWN = new Set(Object.keys(DEFAULT_CONFIG));
  function validateConfig(raw) {
    const { data: s } = migrate(raw);
    const d = DEFAULT_CONFIG;
    const customPresets = validateCustomPresets(s.customPresets);
    const names = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(customPresets)];
    const w = s.shuffleWeights && typeof s.shuffleWeights === "object" ? s.shuffleWeights : {};
    const sc = s.shortcuts && typeof s.shortcuts === "object" ? s.shortcuts : {};
    const shortcuts = {};
    for (const k of Object.keys(DEFAULT_SHORTCUTS)) {
      shortcuts[k] = typeof sc[k] === "string" ? String(sc[k]).trim().slice(0, 32) : DEFAULT_SHORTCUTS[k];
    }
    const profiles = Array.isArray(s.audioProfiles) ? s.audioProfiles.filter((p) => !!p && typeof p === "object").map((p) => ({ name: str(p.name, "", 40), volume: clamp(p.volume, 0, 1, 0.7) })).filter((p) => p.name).slice(0, 20) : [];
    const unknown = { ...s.unknown && typeof s.unknown === "object" ? s.unknown : {} };
    for (const [k, v] of Object.entries(s)) {
      if (!KNOWN.has(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) unknown[k] = v;
    }
    const accent = s.accentOverride === "" ? "" : normalizeHex(s.accentOverride, "");
    return {
      schemaVersion: SCHEMA_VERSION,
      language: pick(s.language, ENUMS.language, d.language),
      preset: pick(s.preset, names, d.preset),
      customPresets,
      appearanceMode: pick(s.appearanceMode, ENUMS.appearanceMode, d.appearanceMode),
      dayPreset: pick(s.dayPreset, names, d.dayPreset),
      nightPreset: pick(s.nightPreset, names, d.nightPreset),
      dayStartHour: Math.round(clamp(s.dayStartHour, 0, 23, d.dayStartHour)),
      nightStartHour: Math.round(clamp(s.nightStartHour, 0, 23, d.nightStartHour)),
      accentOverride: accent,
      dynamicAccent: bool(s.dynamicAccent, d.dynamicAccent),
      radius: clamp(s.radius, 0, 20, d.radius),
      borders: bool(s.borders, d.borders),
      ambientArtwork: bool(s.ambientArtwork, d.ambientArtwork),
      typography: pick(s.typography, ENUMS.typography, d.typography),
      customFont: typeof s.customFont === "string" ? s.customFont.replace(/[^\p{L}\p{N} _.-]/gu, "").slice(0, 60) : d.customFont,
      fontFamily: typeof s.fontFamily === "string" ? s.fontFamily.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80) : d.fontFamily,
      fontCssUrl: typeof s.fontCssUrl === "string" && /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=&:;@+,.%_-]{1,2000}$/.test(s.fontCssUrl) ? s.fontCssUrl : "",
      fontEverywhere: bool(s.fontEverywhere, d.fontEverywhere),
      focusHide: pick(s.focusHide, ENUMS.focusHide, d.focusHide),
      focusTimer: pick(s.focusTimer, ENUMS.focusTimer, d.focusTimer),
      focusLength: Math.round(clamp(s.focusLength, 5, 180, d.focusLength)),
      focusBreak: Math.round(clamp(s.focusBreak, 1, 30, d.focusBreak)),
      focusDim: clamp(s.focusDim, 0.02, 0.6, d.focusDim),
      centerShowArtist: bool(s.centerShowArtist, d.centerShowArtist),
      centerShowAlbum: bool(s.centerShowAlbum, d.centerShowAlbum),
      centerShowNext: bool(s.centerShowNext, d.centerShowNext),
      centerArtMax: Math.round(clamp(s.centerArtMax, 200, 480, d.centerArtMax)),
      fontScale: clamp(s.fontScale, 85, 125, d.fontScale),
      sidebarSwap: bool(s.sidebarSwap, d.sidebarSwap),
      leftCollapsed: bool(s.leftCollapsed, d.leftCollapsed),
      rightCollapsed: bool(s.rightCollapsed, d.rightCollapsed),
      leftWidth: Math.round(clamp(s.leftWidth, 220, 460, d.leftWidth)),
      rightWidth: Math.round(clamp(s.rightWidth, 280, 480, d.rightWidth)),
      density: pick(s.density, ENUMS.density, d.density),
      gridGap: clamp(s.gridGap, 12, 24, d.gridGap),
      libraryMode: pick(s.libraryMode, ENUMS.libraryMode, d.libraryMode),
      libraryArtwork: clamp(s.libraryArtwork, 32, 64, d.libraryArtwork),
      hidePodcasts: bool(s.hidePodcasts, d.hidePodcasts),
      artistHeader: pick(s.artistHeader, ENUMS.headerStyle, d.artistHeader),
      albumHeader: pick(s.albumHeader, ENUMS.headerStyle, d.albumHeader),
      playlistHeader: pick(s.playlistHeader, ENUMS.headerStyle, d.playlistHeader),
      playlistLayout: pick(s.playlistLayout, ENUMS.playlistLayout, d.playlistLayout),
      showAlbumColumn: bool(s.showAlbumColumn, d.showAlbumColumn),
      showDateAddedColumn: bool(s.showDateAddedColumn, d.showDateAddedColumn),
      dockEnabled: bool(s.dockEnabled, d.dockEnabled),
      dockLayout: pick(s.dockLayout, ENUMS.dockLayout, d.dockLayout),
      dockHeight: Math.round(clamp(s.dockHeight, 64, 92, d.dockHeight)),
      dockArtwork: Math.round(clamp(s.dockArtwork, 40, 64, d.dockArtwork)),
      progressStyle: pick(s.progressStyle, ENUMS.progressStyle, d.progressStyle),
      timeDisplay: pick(s.timeDisplay, ENUMS.timeDisplay, d.timeDisplay),
      artworkClickAction: pick(s.artworkClickAction === "fullscreen" ? "cinematic" : s.artworkClickAction, ENUMS.artworkClickAction, d.artworkClickAction),
      centerEnabled: bool(s.centerEnabled, d.centerEnabled),
      centerDefaultTab: pick(s.centerDefaultTab, ENUMS.centerTab, d.centerDefaultTab),
      centerLyricsSize: clamp(s.centerLyricsSize, 14, 30, d.centerLyricsSize),
      cinematicMode: pick(s.cinematicMode, ENUMS.cinematicMode, d.cinematicMode),
      cinematicBg: pick(s.cinematicBg, ENUMS.cinematicBg, d.cinematicBg),
      cinematicStaticColor: normalizeHex(s.cinematicStaticColor, d.cinematicStaticColor),
      cinematicAlign: pick(s.cinematicAlign, ENUMS.cinematicAlign, d.cinematicAlign),
      cinematicFontSize: clamp(s.cinematicFontSize, 28, 96, d.cinematicFontSize),
      cinematicLineHeight: clamp(s.cinematicLineHeight, 1.1, 1.9, d.cinematicLineHeight),
      cinematicInactiveOpacity: clamp(s.cinematicInactiveOpacity, 0.1, 0.7, d.cinematicInactiveOpacity),
      cinematicOffsetMs: Math.round(clamp(s.cinematicOffsetMs, -3e3, 3e3, d.cinematicOffsetMs)),
      cinematicIdleSec: clamp(s.cinematicIdleSec, 0, 30, d.cinematicIdleSec),
      cinematicBrightness: clamp(s.cinematicBrightness, 0.15, 1, d.cinematicBrightness),
      cinematicBlur: clamp(s.cinematicBlur, 0, 120, d.cinematicBlur),
      cinematicFullscreen: bool(s.cinematicFullscreen, d.cinematicFullscreen),
      cinematicArtSize: Math.round(clamp(s.cinematicArtSize, 160, 560, d.cinematicArtSize)),
      cinematicShowArtist: bool(s.cinematicShowArtist, d.cinematicShowArtist),
      sidebarFullHeight: pick(s.sidebarFullHeight, ENUMS.sidebarFullHeight, d.sidebarFullHeight),
      cinematicIslandStyle: pick(s.cinematicIslandStyle, ENUMS.cinematicIslandStyle, d.cinematicIslandStyle),
      cinematicIslandOpacity: clamp(s.cinematicIslandOpacity, 0.05, 0.95, d.cinematicIslandOpacity),
      cinematicClockFormat: pick(s.cinematicClockFormat, ENUMS.cinematicClockFormat, d.cinematicClockFormat),
      cinematicClockSeconds: bool(s.cinematicClockSeconds, d.cinematicClockSeconds),
      cinematicClockDate: bool(s.cinematicClockDate, d.cinematicClockDate),
      cinematicClockSize: Math.round(clamp(s.cinematicClockSize, 56, 280, d.cinematicClockSize)),
      shuffleMode: pick(s.shuffleMode, ENUMS.shuffleMode, d.shuffleMode),
      shuffleWeights: {
        randomness: clamp(w.randomness, 0, 1, DEFAULT_WEIGHTS.randomness),
        diversity: clamp(w.diversity, 0, 1, DEFAULT_WEIGHTS.diversity),
        artistSeparation: Math.round(clamp(w.artistSeparation, 0, 10, DEFAULT_WEIGHTS.artistSeparation)),
        recentExclusionHours: clamp(w.recentExclusionHours, 0, 168, DEFAULT_WEIGHTS.recentExclusionHours),
        skipPenalty: clamp(w.skipPenalty, 0, 1, DEFAULT_WEIGHTS.skipPenalty),
        favoritePreference: clamp(w.favoritePreference, 0, 1, DEFAULT_WEIGHTS.favoritePreference),
        rediscoveryPreference: clamp(w.rediscoveryPreference, 0, 1, DEFAULT_WEIGHTS.rediscoveryPreference),
        queueLength: Math.round(clamp(w.queueLength, 5, 100, DEFAULT_WEIGHTS.queueLength))
      },
      historyEnabled: bool(s.historyEnabled, d.historyEnabled),
      historyRetentionDays: Math.round(clamp(s.historyRetentionDays, 0, 3650, d.historyRetentionDays)),
      audioProfiles: profiles,
      textContrast: pick(s.textContrast, ENUMS.textContrast, d.textContrast),
      focusRing: pick(s.focusRing, ENUMS.focusRing, d.focusRing),
      scrollbarStyle: pick(s.scrollbarStyle, ENUMS.scrollbarStyle, d.scrollbarStyle),
      performanceMode: pick(s.performanceMode, ENUMS.performanceMode, d.performanceMode),
      profiling: bool(s.profiling, d.profiling),
      shortcuts,
      unknown
    };
  }
  var CATEGORY_KEYS = {
    general: ["artworkClickAction"],
    layout: ["sidebarSwap", "leftCollapsed", "rightCollapsed", "leftWidth", "rightWidth", "sidebarFullHeight"],
    appearance: ["preset", "appearanceMode", "dayPreset", "nightPreset", "dayStartHour", "nightStartHour", "radius", "borders", "ambientArtwork"],
    colors: ["accentOverride", "dynamicAccent"],
    typography: ["typography", "fontScale", "customFont", "fontEverywhere", "fontFamily", "fontCssUrl"],
    library: ["libraryMode", "libraryArtwork", "hidePodcasts", "density"],
    home: ["gridGap"],
    artists: ["artistHeader"],
    albums: ["albumHeader"],
    playlists: ["playlistHeader", "playlistLayout", "showAlbumColumn", "showDateAddedColumn"],
    dock: ["dockEnabled", "dockLayout", "dockHeight", "dockArtwork", "progressStyle", "timeDisplay"],
    center: ["centerEnabled", "centerDefaultTab", "centerLyricsSize"],
    cinematic: ["cinematicMode", "cinematicBg", "cinematicStaticColor", "cinematicAlign", "cinematicFontSize", "cinematicLineHeight", "cinematicInactiveOpacity", "cinematicOffsetMs", "cinematicIdleSec", "cinematicBrightness", "cinematicBlur", "cinematicFullscreen", "cinematicIslandStyle", "cinematicIslandOpacity", "cinematicClockFormat", "cinematicClockSeconds", "cinematicClockDate", "cinematicClockSize", "cinematicArtSize", "cinematicShowArtist"],
    shuffle: ["shuffleMode", "shuffleWeights"],
    history: ["historyEnabled", "historyRetentionDays"],
    accessibility: ["textContrast", "focusRing", "scrollbarStyle"],
    shortcuts: ["shortcuts"],
    performance: ["performanceMode", "profiling"],
    language: ["language"]
  };
  function resetCategory(cfg, cat) {
    const keys = CATEGORY_KEYS[cat];
    if (!keys) return cfg;
    const next = { ...cfg };
    for (const k of keys) next[k] = vClone(DEFAULT_CONFIG[k]);
    return validateConfig(next);
  }
  function vClone(v) {
    return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;
  }
  function resolvePreset(cfg, name = cfg.preset) {
    return BUILTIN_PRESETS[name] || cfg.customPresets[name] || BUILTIN_PRESETS.Obsidian;
  }
  function effectivePresetName(cfg, hour, prefersLight) {
    if (cfg.appearanceMode === "daynight") {
      const { dayStartHour: a, nightStartHour: b } = cfg;
      const isDay = a < b ? hour >= a && hour < b : hour >= a || hour < b;
      return isDay ? cfg.dayPreset : cfg.nightPreset;
    }
    if (cfg.appearanceMode === "system" && prefersLight !== null) return prefersLight ? cfg.dayPreset : cfg.nightPreset;
    return cfg.preset;
  }

  // src/state/store.ts
  function defaultKV() {
    const S2 = globalThis.Spicetify;
    if (S2?.LocalStorage) {
      return {
        get: (k) => S2.LocalStorage.get(k),
        set: (k, v) => S2.LocalStorage.set(k, v),
        remove: (k) => S2.LocalStorage.remove?.(k) ?? globalThis.localStorage?.removeItem(k)
      };
    }
    const ls = globalThis.localStorage;
    return {
      get: (k) => ls?.getItem(k) ?? null,
      set: (k, v) => ls?.setItem(k, v),
      remove: (k) => ls?.removeItem(k)
    };
  }
  function loadConfig(kv) {
    const tryParse = (raw) => {
      if (!raw) return void 0;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    };
    const current2 = tryParse(kv.get(STORAGE_KEY));
    if (current2 && typeof current2 === "object") {
      return { config: validateConfig(current2), source: "current", migratedFrom: null, error: null };
    }
    let error = current2 === null ? "corrupted-current" : null;
    for (const key of LEGACY_KEYS) {
      const rawStr = kv.get(key);
      const raw = tryParse(rawStr);
      if (raw && typeof raw === "object") {
        const { from } = migrate(raw);
        if (rawStr && !kv.get(BACKUP_KEY)) safeSet(kv, BACKUP_KEY, rawStr);
        const config = validateConfig(raw);
        safeSet(kv, STORAGE_KEY, JSON.stringify(config));
        return { config, source: "legacy", migratedFrom: from, error };
      }
    }
    const backup = tryParse(kv.get(BACKUP_KEY));
    if (backup && typeof backup === "object") {
      return { config: validateConfig(backup), source: "recovered", migratedFrom: null, error: error ?? "restored-backup" };
    }
    return { config: validateConfig({}), source: "default", migratedFrom: null, error };
  }
  function safeSet(kv, k, v) {
    try {
      kv.set(k, v);
      return true;
    } catch {
      return false;
    }
  }
  var ConfigStore = class {
    state;
    kv;
    saveTimer = null;
    events = new Emitter();
    constructor(initial, kv) {
      this.state = initial;
      this.kv = kv;
    }
    get() {
      return this.state;
    }
    update(patch) {
      const prev = this.state;
      const p = typeof patch === "function" ? patch(prev) : patch;
      const next = validateConfig({ ...prev, ...p });
      const keys = Object.keys(next).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
      if (keys.length === 0) return;
      this.state = next;
      this.events.emit("change", { prev, next, keys });
      this.scheduleSave();
    }
    replace(next) {
      const prev = this.state;
      this.state = validateConfig(next);
      const keys = Object.keys(this.state).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(this.state[k]));
      if (keys.length) this.events.emit("change", { prev, next: this.state, keys });
      this.flush();
    }
    /** Writes a backup of the current config (used before destructive resets/imports). */
    backup() {
      safeSet(this.kv, BACKUP_KEY, JSON.stringify(this.state));
    }
    scheduleSave() {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.flush(), 250);
    }
    flush() {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      safeSet(this.kv, STORAGE_KEY, JSON.stringify(this.state));
    }
  };

  // src/design-system/fonts.ts
  var FONT_SYSTEM = '"Segoe UI Variable Text", "Segoe UI", sans-serif';
  var INSTALLED_FONTS = [
    "Segoe UI",
    "Arial",
    "Verdana",
    "Tahoma",
    "Trebuchet MS",
    "Calibri",
    "Candara",
    "Corbel",
    "Georgia",
    "Cambria",
    "Times New Roman",
    "Palatino Linotype",
    "Consolas",
    "Cascadia Code",
    "Courier New"
  ].map((f) => ({ id: f, label: f, family: f }));
  var GOOGLE_FONTS = [
    "Inter",
    "Roboto",
    "Open Sans",
    "Lato",
    "Montserrat",
    "Poppins",
    "Nunito",
    "Outfit",
    "DM Sans",
    "Manrope",
    "Plus Jakarta Sans",
    "Space Grotesk",
    "Raleway",
    "Work Sans",
    "IBM Plex Sans",
    "Source Sans 3",
    "Playfair Display",
    "Merriweather",
    "JetBrains Mono",
    "Fira Code"
  ].map((f) => ({ id: f, label: f, family: f, google: true }));
  var CSS_URL_RE = /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=&:;@+,.%_-]{1,2000}$/;
  var enc = (f) => encodeURIComponent(f).replace(/%20/g, "+");
  function googleCssUrl(families) {
    return `https://fonts.googleapis.com/css2?${families.map((f) => `family=${enc(f)}:wght@400;700`).join("&")}&display=swap`;
  }
  function cleanFamily(v) {
    return v.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80);
  }
  function parseFontInput(input) {
    const raw = input.trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) {
      let u;
      try {
        u = new URL(raw);
      } catch {
        return null;
      }
      if (u.protocol !== "https:") return null;
      if (u.hostname === "fonts.google.com") {
        const m = /\/specimen\/([^/?#]+)/.exec(u.pathname);
        const fam2 = m ? cleanFamily(decodeURIComponent(m[1]).replace(/\+/g, " ")) : "";
        return fam2 ? { family: fam2, cssUrl: googleCssUrl([fam2]) } : null;
      }
      if (u.hostname === "fonts.googleapis.com") {
        const first = u.searchParams.get("family");
        const fam2 = first ? cleanFamily(first.split(":")[0].replace(/\+/g, " ")) : "";
        return fam2 ? { family: fam2, cssUrl: googleCssUrl([fam2]) } : null;
      }
      return null;
    }
    const fam = cleanFamily(raw);
    return fam ? { family: fam, cssUrl: "" } : null;
  }
  function setManagedCss(id, url) {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return;
    let el = document.getElementById?.(id) ?? document.querySelector?.(`#${id}`) ?? null;
    if (!url || !CSS_URL_RE.test(url)) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement("link");
      el.id = id;
      el.rel = "stylesheet";
      document.head?.append(el);
    }
    if (el.getAttribute("href") !== url) el.setAttribute("href", url);
  }
  function loadGooglePreviews() {
    setManagedCss("ob-font-previews", googleCssUrl(GOOGLE_FONTS.map((f) => f.family)));
  }

  // src/design-system/theme.ts
  var FONT_STACKS = {
    system: '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
    inter: '"Inter", "Segoe UI Variable", -apple-system, BlinkMacSystemFont, sans-serif',
    geometric: '"SF Pro Display", "Segoe UI Variable Display", "Plus Jakarta Sans", "Segoe UI", sans-serif',
    mono: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
    custom: '"Segoe UI Variable Text", "Segoe UI", sans-serif'
  };
  var CASCADIA_FALLBACK = '"Cascadia Mono", Consolas, "Courier New", monospace';
  var MAX_COLOR_CACHE = 80;
  var ThemeEngine = class {
    lastVars = /* @__PURE__ */ new Map();
    colorCache = /* @__PURE__ */ new Map();
    dynamicHex = null;
    reqSeq = 0;
    prefersLight = null;
    setSystemLight(light) {
      this.prefersLight = light;
    }
    cacheSize() {
      return this.colorCache.size;
    }
    clearCache() {
      this.colorCache.clear();
    }
    extractArtworkColor(url, cfg, onDone) {
      const needed = cfg.preset === "Dynamic" || cfg.dynamicAccent || cfg.ambientArtwork || cfg.cinematicBg === "ambient";
      if (!url || !needed || cfg.performanceMode === "maximum") {
        this.dynamicHex = null;
        onDone(null);
        return;
      }
      const cached = this.colorCache.get(url);
      if (cached) {
        this.dynamicHex = cached;
        onDone(cached);
        return;
      }
      if (typeof Image === "undefined" || typeof document === "undefined") {
        onDone(null);
        return;
      }
      const seq = ++this.reqSeq;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (seq !== this.reqSeq) return;
        try {
          const c = document.createElement("canvas");
          c.width = 24;
          c.height = 24;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          if (!ctx) return onDone(null);
          ctx.drawImage(img, 0, 0, 24, 24);
          const hex = dominantAccent(ctx.getImageData(0, 0, 24, 24).data);
          if (hex) {
            this.colorCache.set(url, hex);
            if (this.colorCache.size > MAX_COLOR_CACHE) {
              this.colorCache.delete(this.colorCache.keys().next().value);
            }
          }
          this.dynamicHex = hex;
          onDone(hex);
        } catch {
          onDone(null);
        }
      };
      img.onerror = () => {
        if (seq === this.reqSeq) onDone(null);
      };
      img.src = url;
    }
    apply(cfg, immediate = false) {
      const run = () => this.applyNow(cfg);
      if (immediate) run();
      else scheduleWrite("theme-tokens", run);
    }
    applyNow(cfg) {
      if (typeof document === "undefined") return;
      const root = document.documentElement;
      const activeName = effectivePresetName(cfg, (/* @__PURE__ */ new Date()).getHours(), this.prefersLight);
      const p = resolvePreset(cfg, activeName);
      const isAmoled = activeName === "AMOLED";
      const perfMax = cfg.performanceMode === "maximum";
      const reduced = cfg.performanceMode === "reduced" || perfMax;
      const useDynAccent = !perfMax && !!this.dynamicHex && (activeName === "Dynamic" || cfg.dynamicAccent);
      const rawAccent = cfg.accentOverride || (useDynAccent ? this.dynamicHex : p.accent);
      let accent = rawAccent;
      for (let i = 0; i < 12 && contrastRatio(accent, p.surface1) < 3; i++) accent = mix(accent, luminance(p.surface1) > 0.5 ? "#000000" : "#ffffff", 0.18);
      const accentRgb = hexToRgb(accent);
      const accentHover = mix(accent, "#ffffff", 0.16);
      const accentFg = onColor(accent);
      const ambientHex = !perfMax && cfg.ambientArtwork && this.dynamicHex ? this.dynamicHex : accent;
      const ambientRgb = hexToRgb(ambientHex);
      const bgRgb = hexToRgb(p.bg);
      const s1Rgb = hexToRgb(p.surface1);
      const text = cfg.textContrast === "high" ? p.bg === "#f4f6f9" ? "#000000" : "#ffffff" : cfg.textContrast === "soft" ? mix(p.text, p.subtext, 0.25) : p.text;
      const subtext = cfg.textContrast === "high" ? mix(p.subtext, text, 0.35) : p.subtext;
      const durFast = reduced ? "0ms" : cfg.performanceMode === "full" ? "140ms" : "100ms";
      const durNorm = reduced ? "0ms" : cfg.performanceMode === "full" ? "200ms" : "150ms";
      const durSlow = reduced ? "0ms" : cfg.performanceMode === "full" ? "300ms" : "220ms";
      const vars = {
        "--ob-bg": p.bg,
        "--ob-bg-rgb": `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
        "--ob-surface-1": p.surface1,
        "--ob-surface-1-rgb": `${s1Rgb.r}, ${s1Rgb.g}, ${s1Rgb.b}`,
        "--ob-surface-2": p.surface2,
        "--ob-surface-3": p.surface3,
        "--ob-text": text,
        "--ob-subtext": subtext,
        "--ob-muted": p.muted,
        "--ob-accent": accent,
        "--ob-accent-rgb": `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`,
        "--ob-accent-hover": accentHover,
        "--ob-accent-fg": accentFg,
        "--ob-accent-soft": `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.14)`,
        "--ob-ambient-rgb": `${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b}`,
        "--ob-border": cfg.borders ? p.border : "transparent",
        "--ob-border-subtle": p.border,
        "--ob-border-strong": mix(p.border, text, 0.14),
        "--ob-radius": `${cfg.radius}px`,
        "--ob-radius-sm": `${Math.max(4, Math.round(cfg.radius * 0.6))}px`,
        "--ob-radius-lg": `${Math.min(20, Math.round(cfg.radius * 1.4))}px`,
        "--ob-font": cfg.fontFamily ? `"${cfg.fontFamily}", ${cfg.fontFamily === "Cascadia Code" ? CASCADIA_FALLBACK : FONT_STACKS.system}` : cfg.typography === "custom" && cfg.customFont ? `"${cfg.customFont}", ${FONT_STACKS.system}` : FONT_STACKS[cfg.typography === "custom" ? "system" : cfg.typography],
        "--ob-focus-dim": `${cfg.focusDim}`,
        "--ob-center-art-max": `${cfg.centerArtMax}px`,
        "--ob-font-scale": `${cfg.fontScale / 100}`,
        "--ob-grid-gap": `${cfg.gridGap}px`,
        "--ob-lib-art": `${cfg.libraryArtwork}px`,
        "--ob-dock-height": `${cfg.dockHeight}px`,
        "--ob-dock-art": `${cfg.dockArtwork}px`,
        "--ob-center-lyrics-size": `${cfg.centerLyricsSize}px`,
        "--ob-cine-font": `${cfg.cinematicFontSize}px`,
        "--ob-cine-art": `${cfg.cinematicArtSize}px`,
        "--ob-cine-island-alpha": `${cfg.cinematicIslandOpacity}`,
        "--ob-cine-clock-size": `${cfg.cinematicClockSize}px`,
        "--ob-cine-lh": `${cfg.cinematicLineHeight}`,
        "--ob-cine-inactive": `${cfg.cinematicInactiveOpacity}`,
        "--ob-cine-static": cfg.cinematicStaticColor,
        "--ob-cine-brightness": `${cfg.cinematicBrightness}`,
        "--ob-cine-blur": `${cfg.cinematicBlur}px`,
        "--ob-dur-fast": durFast,
        "--ob-dur-norm": durNorm,
        "--ob-dur-slow": durSlow,
        // Synchronize Spotify native spice tokens
        "--spice-main": p.bg,
        "--spice-main-elevated": p.surface1,
        "--spice-sidebar": isAmoled ? "#000000" : p.surface1,
        "--spice-player": p.surface1,
        "--spice-card": p.surface2,
        "--spice-highlight": p.surface2,
        "--spice-highlight-elevated": p.surface3,
        "--spice-text": text,
        "--spice-subtext": subtext,
        "--spice-button": accent,
        "--spice-button-active": accentHover,
        "--spice-misc": p.muted
      };
      for (const [k, v] of Object.entries(vars)) {
        if (this.lastVars.get(k) !== v) {
          root.style.setProperty(k, v);
          this.lastVars.set(k, v);
        }
      }
      setAttr(root, "data-ob-preset", activeName);
      setAttr(root, "data-ob-amoled", isAmoled ? "true" : "false");
      setAttr(root, "data-ob-perf", cfg.performanceMode);
      setAttr(root, "data-ob-density", cfg.density);
      setAttr(root, "data-ob-library", cfg.libraryMode);
      setAttr(root, "data-ob-hide-podcasts", cfg.hidePodcasts ? "true" : "false");
      setAttr(root, "data-ob-artist-hdr", cfg.artistHeader);
      setAttr(root, "data-ob-album-hdr", cfg.albumHeader);
      setAttr(root, "data-ob-playlist-hdr", cfg.playlistHeader);
      setAttr(root, "data-ob-playlist-layout", cfg.playlistLayout);
      setAttr(root, "data-ob-col-album", cfg.showAlbumColumn ? "true" : "false");
      setAttr(root, "data-ob-col-date", cfg.showDateAddedColumn ? "true" : "false");
      setAttr(root, "data-ob-cine-island", cfg.cinematicIslandStyle);
      setAttr(root, "data-ob-fullh", cfg.sidebarFullHeight);
      setManagedCss("ob-font-css", cfg.fontCssUrl);
      setAttr(root, "data-ob-cine-artist", cfg.cinematicShowArtist ? "true" : "false");
      setAttr(root, "data-ob-scheme", luminance(p.bg) > 0.5 ? "light" : "dark");
      setAttr(root, "data-ob-font-global", cfg.fontEverywhere && (cfg.fontFamily !== "" || cfg.typography !== "system") ? "true" : "false");
      setAttr(root, "data-ob-focus", cfg.focusHide);
      setAttr(root, "data-ob-dock", cfg.dockEnabled ? cfg.dockLayout : "native");
      setAttr(root, "data-ob-progress", cfg.progressStyle);
      setAttr(root, "data-ob-center", cfg.centerEnabled ? "true" : "false");
      setAttr(root, "data-ob-focus-ring", cfg.focusRing);
      setAttr(root, "data-ob-scrollbar", cfg.scrollbarStyle);
      setAttr(root, "data-ob-ambient", cfg.ambientArtwork && !perfMax ? "true" : "false");
    }
  };

  // src/layout/geometry.ts
  var LAYOUT_BOUNDS = {
    LEFT_MIN: 220,
    LEFT_DEFAULT: 280,
    LEFT_MAX: 460,
    LEFT_MAXIMIZED: 520,
    RIGHT_MIN: 280,
    RIGHT_DEFAULT: 340,
    RIGHT_MAX: 480,
    RIGHT_MAXIMIZED: 560,
    MIN_MAIN: 440,
    ICON_ONLY: 72,
    PANEL_GAP: 8,
    OUTER_PAD: 8
  };
  var clampNum = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)));
  function computeLayoutGeometry(input) {
    const vw = Math.max(360, Math.round(input.viewportWidth));
    const usable = Math.max(320, vw - LAYOUT_BOUNDS.OUTER_PAD * 2);
    const gap = LAYOUT_BOUNDS.PANEL_GAP;
    let leftState = input.leftState;
    let rightState = input.rightState;
    let autoCollapsedRight = false;
    let autoCollapsedLeft = false;
    const desiredLeft = () => leftState === "collapsed" ? 0 : input.leftIconOnly && leftState === "expanded" ? LAYOUT_BOUNDS.ICON_ONLY : leftState === "maximized" ? Math.min(LAYOUT_BOUNDS.LEFT_MAXIMIZED, Math.floor(usable * 0.42)) : clampNum(input.leftWidth, LAYOUT_BOUNDS.LEFT_MIN, LAYOUT_BOUNDS.LEFT_MAX);
    const desiredRight = () => rightState === "collapsed" ? 0 : rightState === "maximized" ? Math.min(LAYOUT_BOUNDS.RIGHT_MAXIMIZED, Math.floor(usable * 0.44)) : clampNum(input.rightWidth, LAYOUT_BOUNDS.RIGHT_MIN, LAYOUT_BOUNDS.RIGHT_MAX);
    let lw = desiredLeft();
    let rw = desiredRight();
    const totalGaps = () => (lw > 0 ? gap : 0) + (rw > 0 ? gap : 0);
    let mainW = usable - lw - rw - totalGaps();
    if (mainW < LAYOUT_BOUNDS.MIN_MAIN) {
      const deficit = LAYOUT_BOUNDS.MIN_MAIN - mainW;
      const shrinkR = rw > 0 ? Math.min(deficit, Math.max(0, rw - LAYOUT_BOUNDS.RIGHT_MIN)) : 0;
      rw -= shrinkR;
      const rem1 = deficit - shrinkR;
      const shrinkL = lw > 0 && !input.leftIconOnly ? Math.min(rem1, Math.max(0, lw - LAYOUT_BOUNDS.LEFT_MIN)) : 0;
      lw -= shrinkL;
      mainW = usable - lw - rw - totalGaps();
    }
    if (mainW < LAYOUT_BOUNDS.MIN_MAIN && rw > 0) {
      rightState = "collapsed";
      rw = 0;
      autoCollapsedRight = true;
      mainW = usable - lw - rw - totalGaps();
    }
    if (mainW < LAYOUT_BOUNDS.MIN_MAIN && lw > 0) {
      leftState = "collapsed";
      lw = 0;
      autoCollapsedLeft = true;
      mainW = usable - lw - rw - totalGaps();
    }
    const leftGap = lw > 0 ? gap : 0;
    const rightGap = rw > 0 ? gap : 0;
    const firstW = input.swap ? rw : lw;
    const firstGap = input.swap ? rightGap : leftGap;
    const lastW = input.swap ? lw : rw;
    const lastGap = input.swap ? leftGap : rightGap;
    const x0 = LAYOUT_BOUNDS.OUTER_PAD;
    const firstRect = { x: x0, w: firstW };
    const mainRect = { x: x0 + firstW + firstGap, w: mainW };
    const lastRect = { x: mainRect.x + mainW + lastGap, w: lastW };
    return {
      viewportWidth: vw,
      swap: input.swap,
      leftState,
      rightState,
      leftWidth: lw,
      rightWidth: rw,
      mainWidth: mainW,
      leftGap,
      rightGap,
      autoCollapsedRight,
      autoCollapsedLeft,
      columns: input.swap ? { left: lastRect, main: mainRect, right: firstRect } : { left: firstRect, main: mainRect, right: lastRect }
    };
  }

  // src/layout/engine.ts
  var LayoutEngine = class {
    events = new Emitter();
    scope = new Scope("layout-engine");
    store;
    leftHandle = null;
    rightHandle = null;
    viewportWidth = 1280;
    leftMax = false;
    rightMax = false;
    lastGeom = null;
    nativeIconOnly = false;
    vtResolve = null;
    vtActive = false;
    vLeft = null;
    vRight = null;
    constructor(store) {
      this.store = store;
    }
    init() {
      this.viewportWidth = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
      this.apply();
      this.mountHandles();
      this.scope.add(this.store.events.on("change", ({ keys }) => {
        const discrete = keys.some((k) => k === "sidebarSwap" || k === "leftCollapsed" || k === "rightCollapsed" || k === "sidebarFullHeight");
        if (discrete) this.transition(() => {
          this.apply();
        });
        else if (keys.some((k) => k === "leftWidth" || k === "rightWidth")) this.apply();
      }));
      this.scope.on(document, "click", (e) => {
        const b = e.target?.closest?.(".main-yourLibraryX-header button");
        if (!b || b.matches('[aria-label="Utwórz"], [aria-label="Create"]')) return;
        this.transition(() => new Promise((res) => {
          this.vtResolve = res;
          this.scope.timeout(res, 700);
        }));
      }, true);
      if (typeof window !== "undefined") {
        let raf = 0;
        const onResize = () => {
          if (raf) return;
          raf = requestAnimationFrame(() => {
            raf = 0;
            const w = window.innerWidth || 1280;
            if (w !== this.viewportWidth) {
              this.viewportWidth = w;
              this.apply();
            }
          });
        };
        this.scope.on(window, "resize", onResize);
        this.scope.add(() => {
          if (raf) cancelAnimationFrame(raf);
        });
      }
      const top = typeof document !== "undefined" ? document.querySelector(".Root__top-container") : null;
      if (top) {
        this.scope.resize(top, (entries) => {
          const w = Math.round(entries[0]?.contentRect?.width ?? 0);
          if (w > 0 && Math.abs(w - this.viewportWidth) >= 2) {
            this.viewportWidth = w;
            this.apply();
          }
        });
      }
      this.watchNativeCollapse();
      if (!this.leftHandle || !this.rightHandle) {
        let tries = 0;
        const stop = this.scope.interval(() => {
          this.mountHandles();
          tries++;
          if (this.leftHandle && this.rightHandle && this.vLeft && this.vRight || tries >= 20) stop();
        }, 400);
      }
    }
    /** Runs a discrete layout change inside a View Transition (single cross-fade) when supported and motion is allowed. */
    transition(run) {
      const doc = document;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || /reduced|maximum/.test(document.documentElement.getAttribute("data-ob-perf") ?? "");
      if (!doc.startViewTransition || reduced || this.vtActive) {
        void run();
        return;
      }
      this.vtActive = true;
      try {
        const vt = doc.startViewTransition(run);
        Promise.resolve(vt.finished).catch(() => {
        }).finally(() => {
          this.vtActive = false;
        });
      } catch {
        this.vtActive = false;
        void run();
      }
    }
    /** Follow Spotify's own "collapse library" rail so the grid track shrinks with it (no dead 400px column). */
    watchNativeCollapse() {
      if (typeof document === "undefined") return;
      let tries = 0;
      const hook = () => {
        const lib = document.querySelector(".main-yourLibraryX-libraryContainer");
        if (!lib) return false;
        const EXPANDED = /zwi[ńn]|collapse|minimi|cerrar|schlie|r[ée]duire|riduci|свернуть|fechar|colaps/i;
        const RAIL = /otw[óo]rz|open|abrir|[öo]ffnen|ouvrir|apri|развернуть|rozwi|expand/i;
        const read = () => {
          const label = document.querySelector(".main-yourLibraryX-collapseButton button")?.getAttribute("aria-label") ?? "";
          const collapsed = EXPANDED.test(label) ? false : RAIL.test(label) ? true : this.nativeIconOnly;
          if (collapsed !== this.nativeIconOnly) {
            this.nativeIconOnly = collapsed;
            document.documentElement.toggleAttribute("data-ob-left-icons", collapsed);
            this.apply();
          }
        };
        read();
        let rq = 0;
        const header = lib.closest(".Root__nav-bar") ?? lib;
        this.scope.observe(header, { subtree: true, attributes: true, attributeFilter: ["aria-label"] }, () => {
          if (rq) return;
          rq = requestAnimationFrame(() => {
            rq = 0;
            read();
          });
        });
        const nav = lib.closest(".Root__nav-bar");
        if (nav) {
          this.scope.resize(nav, () => {
            const wide = nav.getBoundingClientRect().width > this.geometry.leftWidth + 40 && this.geometry.leftWidth > 0;
            document.documentElement.toggleAttribute("data-ob-left-wide", wide);
          });
        }
        return true;
      };
      if (hook()) return;
      const stop = this.scope.interval(() => {
        tries++;
        if (hook() || tries > 40) stop();
      }, 400);
    }
    effective() {
      const c = this.store.get();
      const leftState = c.leftCollapsed ? "collapsed" : this.leftMax ? "maximized" : "expanded";
      const rightState = c.rightCollapsed ? "collapsed" : this.rightMax ? "maximized" : "expanded";
      return computeLayoutGeometry({
        viewportWidth: this.viewportWidth,
        swap: c.sidebarSwap,
        leftState,
        rightState,
        leftWidth: c.leftWidth,
        rightWidth: c.rightWidth,
        leftIconOnly: this.nativeIconOnly
      });
    }
    apply(override) {
      const c = this.store.get();
      const leftState = c.leftCollapsed ? "collapsed" : this.leftMax ? "maximized" : "expanded";
      const rightState = c.rightCollapsed ? "collapsed" : this.rightMax ? "maximized" : "expanded";
      const g = computeLayoutGeometry({
        viewportWidth: this.viewportWidth,
        swap: c.sidebarSwap,
        leftState,
        rightState,
        leftWidth: override?.leftWidth ?? c.leftWidth,
        rightWidth: override?.rightWidth ?? c.rightWidth,
        leftIconOnly: this.nativeIconOnly
      });
      this.lastGeom = g;
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        const top = document.querySelector(".Root__top-container");
        const setVar = (k, v) => {
          root.style.setProperty(k, v);
          top?.style.setProperty(k, v);
        };
        setVar("--ob-left-w", `${g.leftWidth}px`);
        setVar("--ob-right-w", `${g.rightWidth}px`);
        setVar("--ob-left-gap", `${g.leftGap}px`);
        setVar("--ob-right-gap", `${g.rightGap}px`);
        setVar("--left-sidebar-width", `${g.leftWidth}px`);
        setVar("--right-sidebar-width", `${g.rightWidth}px`);
        setAttr(root, "data-ob-swap", g.swap ? "true" : "false");
        setAttr(root, "data-ob-fullh", c.sidebarFullHeight);
        setAttr(root, "data-ob-left-collapsed", g.leftState === "collapsed" ? "true" : "false");
        setAttr(root, "data-ob-right-collapsed", g.rightState === "collapsed" ? "true" : "false");
        setAttr(root, "data-ob-left-max", g.leftState === "maximized" ? "true" : "false");
        setAttr(root, "data-ob-right-max", g.rightState === "maximized" ? "true" : "false");
      }
      this.events.emit("change", g);
      if (this.vtResolve) {
        const r = this.vtResolve;
        this.vtResolve = null;
        requestAnimationFrame(() => r());
      }
      return g;
    }
    /** Measured (DOM) vs expected (model) panel rectangles, plus overlap detection. For diagnostics. */
    measure() {
      if (typeof document === "undefined") return { available: false };
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const left = rect(".Root__nav-bar");
      const main = rect(".Root__main-view");
      const right = rect(".Root__right-sidebar");
      const cols = [left, main, right].filter((r) => !!r && r.w > 0).sort((a, b) => a.x - b.x);
      const overlaps = [];
      for (let i = 1; i < cols.length; i++) {
        const prevEnd = cols[i - 1].x + cols[i - 1].w;
        if (cols[i].x < prevEnd - 1) overlaps.push(`columns ${i - 1}/${i} overlap by ${prevEnd - cols[i].x}px`);
      }
      const g = this.geometry;
      const drift = [];
      if (left && g.leftWidth > 0 && Math.abs(left.w - g.leftWidth) > 2) drift.push(`left measured ${left.w} expected ${g.leftWidth}`);
      if (right && g.rightWidth > 0 && Math.abs(right.w - g.rightWidth) > 2) drift.push(`right measured ${right.w} expected ${g.rightWidth}`);
      if (main && Math.abs(main.w - g.mainWidth) > 2) drift.push(`main measured ${main.w} expected ${g.mainWidth}`);
      return { viewportWidth: this.viewportWidth, state: { left: g.leftState, right: g.rightState, swap: g.swap }, measured: { left, main, right }, overlaps, drift, consistent: overlaps.length === 0 && drift.length === 0 };
    }
    get geometry() {
      return this.lastGeom ?? this.effective();
    }
    /** Native "Collapse Your Library" toggle (rail <-> full). */
    clickNativeLibraryToggle() {
      document.querySelector(".main-yourLibraryX-collapseButton button")?.click();
    }
    /**
     * One collapse control for the Library: expanded -> icon rail (Spotify's own collapse) -> hidden -> expanded.
     * (Before, the top-bar button and Spotify's header button were two unrelated collapses.)
     */
    cycleLeft() {
      this.leftMax = false;
      if (this.store.get().leftCollapsed) {
        this.store.update({ leftCollapsed: false });
        if (this.nativeIconOnly) this.clickNativeLibraryToggle();
      } else if (this.nativeIconOnly) {
        this.store.update({ leftCollapsed: true });
      } else {
        this.clickNativeLibraryToggle();
      }
    }
    toggleLeft() {
      this.leftMax = false;
      this.store.update({ leftCollapsed: !this.store.get().leftCollapsed });
    }
    toggleRight() {
      this.rightMax = false;
      this.store.update({ rightCollapsed: !this.store.get().rightCollapsed });
    }
    toggleMaximize(side) {
      if (side === "left") {
        this.leftMax = !this.leftMax;
        if (this.store.get().leftCollapsed) this.store.update({ leftCollapsed: false });
        else this.apply();
      } else {
        this.rightMax = !this.rightMax;
        if (this.store.get().rightCollapsed) this.store.update({ rightCollapsed: false });
        else this.apply();
      }
    }
    swapSidebars() {
      this.store.update({ sidebarSwap: !this.store.get().sidebarSwap });
    }
    setSide(panel, targetSide) {
      const wantSwap = panel !== targetSide;
      if (this.store.get().sidebarSwap !== wantSwap) this.store.update({ sidebarSwap: wantSwap });
    }
    resetLayout() {
      this.leftMax = false;
      this.rightMax = false;
      this.store.update({
        sidebarSwap: DEFAULT_CONFIG.sidebarSwap,
        leftCollapsed: DEFAULT_CONFIG.leftCollapsed,
        rightCollapsed: DEFAULT_CONFIG.rightCollapsed,
        leftWidth: DEFAULT_CONFIG.leftWidth,
        rightWidth: DEFAULT_CONFIG.rightWidth
      });
    }
    /**
     * Starts a drag-to-dock gesture from a panel header (e.g. Playback Center header).
     * Displays visual Left/Right docking targets and drop preview; updates swap on drop.
     */
    startHeaderDockDrag(panel, startEv) {
      if (startEv.button !== 0) return;
      const target = startEv.target;
      if (target?.closest("button, input, a, [role='tab']")) return;
      startEv.preventDefault();
      const startX = startEv.clientX;
      let active = false;
      let chosenSide = null;
      let overlay = null;
      let leftZone = null;
      let rightZone = null;
      const showOverlay = () => {
        leftZone = h("div", { class: "ob-dock-zone is-left" }, h("span", null, t("opt_left")));
        rightZone = h("div", { class: "ob-dock-zone is-right" }, h("span", null, t("layout_swap")));
        overlay = h("div", { class: "ob-dock-overlay", "aria-hidden": "true" }, leftZone, rightZone);
        document.body.append(overlay);
      };
      const onMove = (ev) => {
        if (!active && Math.abs(ev.clientX - startX) > 14) {
          active = true;
          showOverlay();
        }
        if (!active) return;
        const vw = window.innerWidth || 1280;
        chosenSide = ev.clientX < vw * 0.4 ? "left" : ev.clientX > vw * 0.6 ? "right" : null;
        leftZone?.classList.toggle("is-hot", chosenSide === "left");
        rightZone?.classList.toggle("is-hot", chosenSide === "right");
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        overlay?.remove();
        if (active && chosenSide) this.setSide(panel, chosenSide);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }
    mountHandles() {
      if (typeof document === "undefined") return;
      const leftHost = q("leftSidebar");
      if (leftHost && (!this.leftHandle || !this.leftHandle.isConnected)) {
        this.leftHandle?.remove();
        this.leftHandle = this.makeHandle("left");
        leftHost.append(this.leftHandle);
      }
      if (leftHost && (!this.vLeft || !this.vLeft.isConnected)) {
        this.vLeft?.remove();
        this.vLeft = this.makeVHandle("left");
        leftHost.append(this.vLeft);
      }
      const rightHost = q("rightSidebar");
      if (rightHost && (!this.vRight || !this.vRight.isConnected)) {
        this.vRight?.remove();
        this.vRight = this.makeVHandle("right");
        rightHost.append(this.vRight);
      }
      if (rightHost && (!this.rightHandle || !this.rightHandle.isConnected)) {
        this.rightHandle?.remove();
        this.rightHandle = this.makeHandle("right");
        rightHost.append(this.rightHandle);
      }
    }
    /** Is this panel currently running down to the window edge (data-ob-fullh)? */
    isFull(side) {
      const v = this.store.get().sidebarFullHeight;
      return v === "both" || v === side;
    }
    setFull(side, on) {
      const l = side === "left" ? on : this.isFull("left");
      const r = side === "right" ? on : this.isFull("right");
      this.store.update({ sidebarFullHeight: l && r ? "both" : l ? "left" : r ? "right" : "none" });
    }
    /**
     * Bottom-edge handle: drag DOWN past a threshold to let the column run to the window edge (dock fits between),
     * drag UP to give the space back. Same interaction model as the side handles: pointer capture, live tooltip,
     * magnetic threshold, Escape cancels, keyboard Arrow Up/Down.
     */
    makeVHandle(side) {
      const el = h("div", {
        class: `ob-resize-handle-v is-${side}`,
        role: "separator",
        "aria-orientation": "horizontal",
        "aria-label": t("layout_resize_v"),
        tabindex: "0"
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          this.setFull(side, true);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          this.setFull(side, false);
        }
      });
      el.addEventListener("dblclick", (e) => {
        e.preventDefault();
        this.setFull(side, !this.isFull(side));
      });
      el.addEventListener("pointerdown", (startEv) => {
        if (startEv.button !== 0) return;
        startEv.preventDefault();
        startEv.stopPropagation();
        el.setPointerCapture?.(startEv.pointerId);
        const startY = startEv.clientY;
        const startFull = this.isFull(side);
        const THRESH = 36;
        let want = startFull;
        el.classList.add("is-dragging");
        document.documentElement.classList.add("ob-is-resizing-v");
        const tip = h("div", { class: "ob-resize-tip", "aria-hidden": "true" });
        document.body.append(tip);
        const onMove = (ev) => {
          const dy = ev.clientY - startY;
          want = startFull ? !(dy < -THRESH) : dy > THRESH;
          el.classList.toggle("is-armed", want !== startFull);
          tip.textContent = want !== startFull ? want ? t("layout_release_extend") : t("layout_release_retract") : t(startFull ? "layout_drag_up" : "layout_drag_down");
          tip.style.left = `${ev.clientX + 14}px`;
          tip.style.top = `${ev.clientY + 14}px`;
        };
        const finish = (ev) => {
          el.releasePointerCapture?.(startEv.pointerId);
          tip.remove();
          el.classList.remove("is-dragging", "is-armed");
          document.documentElement.classList.remove("ob-is-resizing-v");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", finish);
          window.removeEventListener("pointercancel", finish);
          window.removeEventListener("keydown", onKey, true);
          if (ev.type !== "pointercancel" && want !== startFull) this.setFull(side, want);
        };
        const onKey = (ke) => {
          if (ke.key === "Escape") {
            want = startFull;
            finish(new Event("pointercancel"));
          }
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
        window.addEventListener("keydown", onKey, true);
      });
      return el;
    }
    makeHandle(side) {
      const el = h("div", {
        class: `ob-resize-handle is-${side}`,
        role: "separator",
        "aria-orientation": "vertical",
        "aria-label": t("layout_resize"),
        tabindex: "0"
      });
      el.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (side === "left") {
          this.leftMax = false;
          this.store.update({ leftWidth: LAYOUT_BOUNDS.LEFT_DEFAULT, leftCollapsed: false });
        } else {
          this.rightMax = false;
          this.store.update({ rightWidth: LAYOUT_BOUNDS.RIGHT_DEFAULT, rightCollapsed: false });
        }
      });
      el.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 32 : 16;
        const swap = this.store.get().sidebarSwap;
        const isOnLeft = side === "left" !== swap;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const delta = (e.key === "ArrowRight" ? 1 : -1) * (isOnLeft ? step : -step);
          if (side === "left") {
            this.leftMax = false;
            this.store.update({ leftWidth: clamp(this.store.get().leftWidth + delta, LAYOUT_BOUNDS.LEFT_MIN, LAYOUT_BOUNDS.LEFT_MAX, LAYOUT_BOUNDS.LEFT_DEFAULT), leftCollapsed: false });
          } else {
            this.rightMax = false;
            this.store.update({ rightWidth: clamp(this.store.get().rightWidth + delta, LAYOUT_BOUNDS.RIGHT_MIN, LAYOUT_BOUNDS.RIGHT_MAX, LAYOUT_BOUNDS.RIGHT_DEFAULT), rightCollapsed: false });
          }
        }
      });
      el.addEventListener("pointerdown", (startEv) => {
        if (startEv.button !== 0) return;
        startEv.preventDefault();
        startEv.stopPropagation();
        el.setPointerCapture?.(startEv.pointerId);
        el.classList.add("is-dragging");
        document.documentElement.classList.add("ob-is-resizing");
        const startX = startEv.clientX;
        const startW = side === "left" ? this.geometry.leftWidth || this.store.get().leftWidth : this.geometry.rightWidth || this.store.get().rightWidth;
        const swap = this.store.get().sidebarSwap;
        const dir = side === "left" !== swap ? 1 : -1;
        let latestW = startW;
        let raf = 0;
        const min = side === "left" ? LAYOUT_BOUNDS.LEFT_MIN : LAYOUT_BOUNDS.RIGHT_MIN;
        const max = side === "left" ? LAYOUT_BOUNDS.LEFT_MAX : LAYOUT_BOUNDS.RIGHT_MAX;
        const def = side === "left" ? LAYOUT_BOUNDS.LEFT_DEFAULT : LAYOUT_BOUNDS.RIGHT_DEFAULT;
        let rawW = startW;
        const tip = h("div", { class: "ob-resize-tip", "aria-hidden": "true" });
        document.body.append(tip);
        const onMove = (ev) => {
          rawW = startW + (ev.clientX - startX) * dir;
          const snapped = Math.abs(rawW - def) <= 10 ? def : rawW;
          latestW = Math.min(max, Math.max(min, snapped));
          const willCollapse = rawW < min - 60;
          el.classList.toggle("is-collapsing", willCollapse);
          tip.textContent = willCollapse ? t("layout_release_collapse") : `${Math.round(latestW)}px${latestW === def ? " · " + t("layout_default") : ""}`;
          tip.style.left = `${ev.clientX + 14}px`;
          tip.style.top = `${ev.clientY + 14}px`;
          if (!raf) {
            raf = requestAnimationFrame(() => {
              raf = 0;
              this.apply(side === "left" ? { leftWidth: latestW } : { rightWidth: latestW });
            });
          }
        };
        const finish = () => {
          if (raf) cancelAnimationFrame(raf);
          tip.remove();
          el.classList.remove("is-dragging", "is-collapsing");
          document.documentElement.classList.remove("ob-is-resizing");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", finish);
          window.removeEventListener("pointercancel", finish);
          if (rawW < min - 60) {
            if (side === "left") this.store.update({ leftCollapsed: true });
            else this.store.update({ rightCollapsed: true });
            return;
          }
          if (side === "left") {
            this.leftMax = false;
            this.store.update({ leftWidth: Math.round(latestW), leftCollapsed: false });
          } else {
            this.rightMax = false;
            this.store.update({ rightWidth: Math.round(latestW), rightCollapsed: false });
          }
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
      });
      return el;
    }
    dispose() {
      this.leftHandle?.remove();
      this.rightHandle?.remove();
      this.leftHandle = null;
      this.rightHandle = null;
      this.vLeft?.remove();
      this.vRight?.remove();
      this.vLeft = this.vRight = null;
      document.documentElement.classList.remove("ob-is-resizing", "ob-is-resizing-v");
      this.scope.dispose();
    }
  };

  // src/performance/profiler.ts
  var SECRET_RE = /(Bearer\s+[A-Za-z0-9._\-]+|AQ[A-Za-z0-9_\-]{20,}|sp_dc=[^;\s]+|token=[^&\s]+)/gi;
  function sanitizeError(err) {
    const s = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? "Unknown error");
    return s.replace(SECRET_RE, "[REDACTED]").slice(0, 240);
  }
  var Profiler = class {
    modules = /* @__PURE__ */ new Map();
    timings = /* @__PURE__ */ new Map();
    errors = [];
    longTasks = 0;
    avgFrameMs = null;
    profScope = null;
    recordModule(name, status, initMs, err) {
      const error = err ? sanitizeError(err) : void 0;
      this.modules.set(name, { name, status, initMs: Math.round(initMs * 10) / 10, error });
      if (error) this.recordError(name, err);
    }
    recordError(where, err) {
      this.errors.unshift({ ts: Date.now(), where, msg: sanitizeError(err) });
      if (this.errors.length > 30) this.errors.length = 30;
    }
    measure(label, fn) {
      const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        return fn();
      } finally {
        const dt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
        this.timings.set(label, Math.round(dt * 10) / 10);
      }
    }
    setEnabled(enabled) {
      if (enabled && !this.profScope) {
        this.profScope = new Scope("profiler");
        this.longTasks = 0;
        if (typeof PerformanceObserver !== "undefined") {
          try {
            const po = new PerformanceObserver((list) => {
              this.longTasks += list.getEntries().length;
            });
            po.observe({ entryTypes: ["longtask"] });
            this.profScope.add(() => po.disconnect());
          } catch {
          }
        }
        let last = performance.now();
        let samples = [];
        let raf = 0;
        const tick = (now) => {
          const dt = now - last;
          last = now;
          if (dt > 0 && dt < 250) samples.push(dt);
          if (samples.length >= 60) {
            this.avgFrameMs = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length * 10) / 10;
            samples = [];
          }
          raf = requestAnimationFrame(tick);
        };
        if (typeof requestAnimationFrame === "function") {
          raf = requestAnimationFrame(tick);
          this.profScope.add(() => cancelAnimationFrame(raf));
        }
      } else if (!enabled && this.profScope) {
        this.profScope.dispose();
        this.profScope = null;
        this.avgFrameMs = null;
      }
    }
    memoryMB() {
      const m = performance?.memory;
      if (!m) return null;
      return { used: Math.round(m.usedJSHeapSize / 1048576), limit: Math.round(m.jsHeapSizeLimit / 1048576) };
    }
    dispose() {
      this.setEnabled(false);
    }
  };

  // src/history/db.ts
  var DB_NAME = "obsidian-history";
  var STORE = "events";
  var HistoryDB = class {
    dbp = null;
    idb;
    constructor(idb = globalThis.indexedDB) {
      this.idb = idb;
    }
    get supported() {
      return !!this.idb;
    }
    open() {
      if (this.dbp) return this.dbp;
      this.dbp = new Promise((resolve, reject) => {
        if (!this.idb) return reject(new Error("IndexedDB unavailable"));
        const req = this.idb.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const s = db.createObjectStore(STORE, { keyPath: "id" });
            s.createIndex("endTs", "endTs");
            s.createIndex("uri", "uri");
            s.createIndex("source", "source");
            s.createIndex("sessionId", "sessionId");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return this.dbp;
    }
    async put(events) {
      if (!events.length) return 0;
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const st = tx.objectStore(STORE);
        for (const e of events) st.put(e);
        tx.oncomplete = () => resolve(events.length);
        tx.onerror = () => reject(tx.error);
      });
    }
    /** Returns ids that already exist (duplicate prevention for imports). */
    async existing(ids) {
      const db = await this.open();
      const out = /* @__PURE__ */ new Set();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const st = tx.objectStore(STORE);
        for (const id of ids) {
          const r = st.getKey(id);
          r.onsuccess = () => {
            if (r.result !== void 0) out.add(id);
          };
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return out;
    }
    async query(q2 = {}) {
      const db = await this.open();
      const range = q2.from !== void 0 || q2.to !== void 0 ? IDBKeyRange.bound(q2.from ?? 0, q2.to ?? Number.MAX_SAFE_INTEGER) : void 0;
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const idx = tx.objectStore(STORE).index("endTs");
        const out = [];
        const req = idx.openCursor(range, "prev");
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur || q2.limit && out.length >= q2.limit) return resolve(out);
          const v = cur.value;
          if (!q2.source || v.source === q2.source) out.push(v);
          cur.continue();
        };
        req.onerror = () => reject(req.error);
      });
    }
    async count() {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const r = db.transaction(STORE, "readonly").objectStore(STORE).count();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    async earliest() {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const r = db.transaction(STORE, "readonly").objectStore(STORE).index("endTs").openCursor(void 0, "next");
        r.onsuccess = () => resolve(r.result ? r.result.value.endTs : null);
        r.onerror = () => reject(r.error);
      });
    }
    async deleteBefore(ts) {
      const db = await this.open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const req = tx.objectStore(STORE).index("endTs").openCursor(IDBKeyRange.upperBound(ts, true));
        req.onsuccess = () => {
          const c = req.result;
          if (c) {
            c.delete();
            c.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    async deleteSource(source) {
      const db = await this.open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const st = tx.objectStore(STORE);
        if (source === "all") st.clear();
        else {
          const req = st.index("source").openCursor(IDBKeyRange.only(source));
          req.onsuccess = () => {
            const c = req.result;
            if (c) {
              c.delete();
              c.continue();
            }
          };
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  };

  // src/history/tracker.ts
  var HISTORY_SCHEMA = 1;
  var SESSION_GAP = 30 * 6e4;
  var MIN_RECORD_MS = 5e3;
  var ListenTracker = class {
    cur = null;
    lastUri = "";
    lastEndTs = 0;
    sessionId = "";
    emitEvent;
    newId;
    constructor(emitEvent, newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36)) {
      this.emitEvent = emitEvent;
      this.newId = newId;
    }
    get pending() {
      return this.cur;
    }
    restore(p) {
      this.cur = p;
      if (p) this.sessionId = p.sessionId;
    }
    /** New track began (or first observation on startup). */
    start(info, progressMs, playing, now) {
      if (this.cur) this.finish("trackchange", now);
      if (!this.sessionId || now - this.lastEndTs > SESSION_GAP) this.sessionId = this.newId();
      this.cur = {
        info,
        sessionId: this.sessionId,
        startTs: now,
        lastTs: now,
        listenedMs: 0,
        lastProgress: progressMs,
        lastWall: now,
        maxProgress: progressMs,
        playing,
        seeks: 0,
        pauses: 0
      };
    }
    progress(progressMs, now) {
      const c = this.cur;
      if (!c) return;
      const wall = now - c.lastWall;
      const delta = progressMs - c.lastProgress;
      if (c.playing && delta > 0 && delta <= wall + 1500 && delta < 5e3) {
        c.listenedMs += delta;
      } else if (Math.abs(delta - (c.playing ? wall : 0)) > 2500) {
        c.seeks++;
      }
      c.lastProgress = progressMs;
      c.lastWall = now;
      c.lastTs = now;
      if (progressMs > c.maxProgress) c.maxProgress = progressMs;
    }
    playState(playing, progressMs, now) {
      const c = this.cur;
      if (!c) return;
      this.progress(progressMs, now);
      if (c.playing && !playing) c.pauses++;
      c.playing = playing;
      c.lastWall = now;
    }
    /** Finalize current session. Returns the event if one was recorded. */
    finish(reason, now) {
      const c = this.cur;
      this.cur = null;
      if (!c) return null;
      const d = c.info.durationMs;
      const completed = d > 0 ? c.listenedMs >= d * 0.8 || c.maxProgress >= d - 8e3 && c.listenedMs >= Math.min(d * 0.5, 3e4) : false;
      const skipped = !completed && reason === "trackchange" && c.listenedMs < (d > 0 ? Math.min(d * 0.5, 3e4) : 3e4);
      const replay = c.info.uri === this.lastUri;
      this.lastEndTs = c.lastTs;
      if (c.listenedMs < MIN_RECORD_MS && !skipped) return null;
      this.lastUri = c.info.uri;
      const ev = {
        id: `${c.info.uri}@${c.startTs}`,
        uri: c.info.uri,
        trackId: c.info.trackId,
        title: c.info.title,
        artists: c.info.artists,
        album: c.info.album,
        albumUri: c.info.albumUri,
        contextUri: c.info.contextUri,
        durationMs: d,
        sessionId: c.sessionId,
        startTs: c.startTs,
        endTs: reason === "interrupted" ? c.lastTs : now,
        listenedMs: Math.round(c.listenedMs),
        completed,
        skipped,
        replay,
        seeks: c.seeks,
        pauses: c.pauses,
        endReason: reason,
        source: "observed",
        kind: c.info.kind,
        schema: HISTORY_SCHEMA
      };
      this.emitEvent(ev);
      return ev;
    }
  };

  // src/history/utils.ts
  function trackSignals(events) {
    const m = /* @__PURE__ */ new Map();
    for (const e of events) {
      let s = m.get(e.uri);
      if (!s) m.set(e.uri, s = { plays: 0, completed: 0, skips: 0, listenedMs: 0, lastPlayed: null, firstPlayed: e.endTs });
      s.plays++;
      if (e.completed) s.completed++;
      if (e.skipped) s.skips++;
      s.listenedMs += e.listenedMs;
      s.lastPlayed = Math.max(s.lastPlayed ?? 0, e.endTs);
      s.firstPlayed = Math.min(s.firstPlayed, e.endTs);
    }
    return m;
  }
  function toCSV(events) {
    const cols = ["endTs", "startTs", "uri", "title", "artists", "album", "listenedMs", "durationMs", "completed", "skipped", "source", "contextUri"];
    const esc = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = events.map(
      (e) => [new Date(e.endTs).toISOString(), new Date(e.startTs).toISOString(), e.uri, e.title, e.artists.map((a) => a.name).join("; "), e.album, e.listenedMs, e.durationMs, e.completed, e.skipped, e.source, e.contextUri].map(esc).join(",")
    );
    return [cols.join(","), ...rows].join("\r\n");
  }
  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }

  // src/history/service.ts
  var PENDING_KEY = "obsidian:history:pending";
  var HistoryService = class {
    db;
    tracker;
    events = new Emitter();
    signalsCache = null;
    scope = new Scope("history-service");
    platform;
    store;
    constructor(platform, store, db) {
      this.platform = platform;
      this.store = store;
      this.db = db ?? new HistoryDB();
      this.tracker = new ListenTracker((ev) => this.onEvent(ev));
    }
    init() {
      try {
        const raw = globalThis.localStorage?.getItem(PENDING_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p?.info?.uri) {
            this.tracker.restore(p);
            this.tracker.finish("interrupted", Date.now());
          }
          globalThis.localStorage?.removeItem(PENDING_KEY);
        }
      } catch {
      }
      const syncTrack = (snap) => {
        if (!this.store.get().historyEnabled) return;
        if (!snap.track) {
          this.tracker.finish("stopped", Date.now());
          return;
        }
        const info = {
          uri: snap.track.uri,
          trackId: snap.track.id,
          title: snap.track.title,
          artists: snap.track.artists,
          album: snap.track.album,
          albumUri: snap.track.albumUri,
          contextUri: snap.contextUri,
          durationMs: snap.track.durationMs || this.platform.duration(),
          kind: snap.track.isEpisode ? "episode" : snap.track.isLocal ? "local" : "music"
        };
        this.tracker.start(info, this.platform.progress(), !snap.isPaused, Date.now());
        this.savePending();
      };
      this.scope.add(this.platform.events.on("song", syncTrack));
      this.scope.add(this.platform.events.on("playpause", (snap) => {
        if (!this.store.get().historyEnabled) return;
        if (!this.tracker.pending && snap.track) syncTrack(snap);
        else this.tracker.playState(!snap.isPaused, this.platform.progress(), Date.now());
        this.savePending();
      }));
      this.scope.add(this.platform.events.on("progress", (ms) => {
        if (!this.store.get().historyEnabled) return;
        this.tracker.progress(ms, Date.now());
      }));
      const initial = this.platform.snapshot();
      if (initial.track && this.store.get().historyEnabled) syncTrack(initial);
      const ret = this.store.get().historyRetentionDays;
      if (ret > 0 && this.db.supported) {
        this.db.deleteBefore(Date.now() - ret * 864e5).catch(() => {
        });
      }
    }
    savePending() {
      try {
        const p = this.tracker.pending;
        if (p) globalThis.localStorage?.setItem(PENDING_KEY, JSON.stringify(p));
        else globalThis.localStorage?.removeItem(PENDING_KEY);
      } catch {
      }
    }
    onEvent(ev) {
      this.savePending();
      if (this.signalsCache) {
        const s = this.signalsCache.get(ev.uri) ?? { plays: 0, completed: 0, skips: 0, listenedMs: 0, lastPlayed: null, firstPlayed: ev.endTs };
        s.plays++;
        if (ev.completed) s.completed++;
        if (ev.skipped) s.skips++;
        s.listenedMs += ev.listenedMs;
        s.lastPlayed = Math.max(s.lastPlayed ?? 0, ev.endTs);
        this.signalsCache.set(ev.uri, s);
      }
      if (this.db.supported) {
        this.db.put([ev]).catch((e) => console.warn("[Obsidian] history put failed", e));
      }
      this.events.emit("recorded", ev);
      this.events.emit("changed", void 0);
    }
    async getSignals() {
      if (this.signalsCache) return this.signalsCache;
      if (!this.db.supported) return /* @__PURE__ */ new Map();
      const all = await this.db.query();
      this.signalsCache = trackSignals(all);
      return this.signalsCache;
    }
    invalidateSignals() {
      this.signalsCache = null;
      this.events.emit("changed", void 0);
    }
    dispose() {
      this.tracker.finish("stopped", Date.now());
      try {
        globalThis.localStorage?.removeItem(PENDING_KEY);
      } catch {
      }
      this.scope.dispose();
    }
  };

  // src/playback/sleepTimer.ts
  var SleepTimer = class {
    events = new Emitter();
    state = { mode: "off", endsAt: null };
    scope = new Scope("sleep-timer");
    stopTick = null;
    startTrackUri = "";
    total = 0;
    platform;
    constructor(platform) {
      this.platform = platform;
      this.scope.add(this.platform.events.on("song", (snap) => {
        if (this.state.mode === "end_track" && snap.track?.uri && snap.track.uri !== this.startTrackUri) {
          this.trigger();
        } else if (this.state.mode === "end_queue") {
          const manual = this.platform.queue().next.filter((x) => x.provider === "queue");
          if (manual.length === 0) this.trigger();
        }
      }));
    }
    get() {
      return this.state;
    }
    /** Length of the running duration timer (for progress rings). */
    totalMs() {
      return this.state.mode === "duration" ? this.total : 0;
    }
    remainingMs(now = Date.now()) {
      return this.state.mode === "duration" && this.state.endsAt ? Math.max(0, this.state.endsAt - now) : 0;
    }
    startMinutes(minutes) {
      this.cancel(false);
      const ms = Math.max(1, minutes) * 6e4;
      this.total = ms;
      this.state = { mode: "duration", endsAt: Date.now() + ms };
      this.stopTick = this.scope.interval(() => {
        if (this.remainingMs() <= 0) this.trigger();
        else this.events.emit("change", this.state);
      }, 1e3);
      this.events.emit("change", this.state);
      this.platform.notify(t("sleep_started"));
    }
    startEndOfTrack() {
      this.cancel(false);
      this.startTrackUri = this.platform.snapshot().track?.uri ?? "";
      this.state = { mode: "end_track", endsAt: null };
      this.events.emit("change", this.state);
      this.platform.notify(t("sleep_started"));
    }
    startEndOfQueue() {
      this.cancel(false);
      this.state = { mode: "end_queue", endsAt: null };
      this.events.emit("change", this.state);
      this.platform.notify(t("sleep_started"));
    }
    cancel(notify = true) {
      const wasActive = this.state.mode !== "off";
      this.stopTick?.();
      this.stopTick = null;
      this.state = { mode: "off", endsAt: null };
      this.events.emit("change", this.state);
      if (notify && wasActive) this.platform.notify(t("sleep_cancelled"));
    }
    trigger() {
      this.cancel(false);
      this.platform.pause();
      this.platform.notify(t("sleep_triggered"));
    }
    dispose() {
      this.cancel(false);
      this.scope.dispose();
    }
  };

  // src/icons/generated.ts
  var ICON_PATHS = { "home": ["M220-180h150v-220q0-12.75 8.63-21.38Q387.25-430 400-430h160q12.75 0 21.38 8.62Q590-412.75 590-400v220h150v-390L480-765 220-570v390Zm-60 0v-390q0-14.25 6.38-27 6.37-12.75 17.62-21l260-195q15.68-12 35.84-12Q500-825 516-813l260 195q11.25 8.25 17.63 21 6.37 12.75 6.37 27v390q0 24.75-17.62 42.37Q764.75-120 740-120H560q-12.75 0-21.37-8.63Q530-137.25 530-150v-220H430v220q0 12.75-8.62 21.37Q412.75-120 400-120H220q-24.75 0-42.37-17.63Q160-155.25 160-180Zm320-293Z", "M160-180v-390q0-14.25 6.38-27 6.37-12.75 17.62-21l260-195q15.68-12 35.84-12Q500-825 516-813l260 195q11.25 8.25 17.63 21 6.37 12.75 6.37 27v390q0 24.75-17.62 42.37Q764.75-120 740-120H590q-12.75 0-21.37-8.63Q560-137.25 560-150v-220q0-12.75-8.62-21.38Q542.75-400 530-400H430q-12.75 0-21.37 8.62Q400-382.75 400-370v220q0 12.75-8.62 21.37Q382.75-120 370-120H220q-24.75 0-42.37-17.63Q160-155.25 160-180Z"], "search": ["M378-329q-108.16 0-183.08-75Q120-479 120-585t75-181q75-75 181.5-75t181 75Q632-691 632-584.85 632-542 618-502q-14 40-42 75l242 240q9 8.56 9 21.78T818-143q-9 9-22.22 9-13.22 0-21.78-9L533-384q-30 26-69.96 40.5Q423.08-329 378-329Zm-1-60q81.25 0 138.13-57.5Q572-504 572-585t-56.87-138.5Q458.25-781 377-781q-82.08 0-139.54 57.5Q180-666 180-585t57.46 138.5Q294.92-389 377-389Z", "M378-329q-108.16 0-183.08-75Q120-479 120-585t75-181q75-75 181.5-75t181 75Q632-691 632-584.85 632-542 618-502q-14 40-42 75l242 240q9 8.56 9 21.78T818-143q-9 9-22.22 9-13.22 0-21.78-9L533-384q-30 26-69.96 40.5Q423.08-329 378-329Zm-1-60q81.25 0 138.13-57.5Q572-504 572-585t-56.87-138.5Q458.25-781 377-781q-82.08 0-139.54 57.5Q180-666 180-585t57.46 138.5Q294.92-389 377-389Z"], "back": ["m274-450 227 227q9 9 9 21t-9 21q-9 9-21 9t-21-9L181-459q-5-5-7-10t-2-11q0-6 2-11t7-10l278-278q9-9 21-9t21 9q9 9 9 21t-9 21L274-510h496q13 0 21.5 8.5T800-480q0 13-8.5 21.5T770-450H274Z", "m274-450 227 227q9 9 9 21t-9 21q-9 9-21 9t-21-9L181-459q-5-5-7-10t-2-11q0-6 2-11t7-10l278-278q9-9 21-9t21 9q9 9 9 21t-9 21L274-510h496q13 0 21.5 8.5T800-480q0 13-8.5 21.5T770-450H274Z"], "forward": ["M686-450H190q-13 0-21.5-8.5T160-480q0-13 8.5-21.5T190-510h496L459-737q-9-9-9-21t9-21q9-9 21-9t21 9l278 278q5 5 7 10t2 11q0 6-2 11t-7 10L501-181q-9 9-21 9t-21-9q-9-9-9-21t9-21l227-227Z", "M686-450H190q-13 0-21.5-8.5T160-480q0-13 8.5-21.5T190-510h496L459-737q-9-9-9-21t9-21q9-9 21-9t21 9l278 278q5 5 7 10t2 11q0 6-2 11t-7 10L501-181q-9 9-21 9t-21-9q-9-9-9-21t9-21l227-227Z"], "library": ["M486-333q41 0 70-28.42T585-431v-252h86q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5h-96q-12.75 0-21.37 8.62Q545-725.75 545-713v207q-11-9-26.32-14T486-525q-39.06 0-66.03 27.37-26.97 27.36-26.97 67Q393-391 419.97-362q26.97 29 66.03 29ZM260-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h560q24 0 42 18t18 42v560q0 24-18 42t-42 18H260Zm0-60h560v-560H260v560ZM140-80q-24 0-42-18t-18-42v-590q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v590h590q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32Q742.75-80 730-80H140Zm120-740v560-560Z", "M486-333q41 0 70-28.42T585-431v-252h86q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5h-96q-12.75 0-21.37 8.62Q545-725.75 545-713v207q-11-9-26.32-14T486-525q-39.06 0-66.03 27.37-26.97 27.36-26.97 67Q393-391 419.97-362q26.97 29 66.03 29ZM260-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h560q24 0 42 18t18 42v560q0 24-18 42t-42 18H260ZM140-80q-24 0-42-18t-18-42v-590q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v590h590q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32Q742.75-80 730-80H140Z"], "settings": ["M421-80q-14 0-25-9t-13-23l-15-94q-19-7-40-19t-37-25l-86 40q-14 6-28 1.5T155-226L97-330q-8-13-4.5-27t15.5-23l80-59q-2-9-2.5-20.5T185-480q0-9 .5-20.5T188-521l-80-59q-12-9-15.5-23t4.5-27l58-104q8-13 22-17.5t28 1.5l86 40q16-13 37-25t40-18l15-95q2-14 13-23t25-9h118q14 0 25 9t13 23l15 94q19 7 40.5 18.5T669-710l86-40q14-6 27.5-1.5T804-734l59 104q8 13 4.5 27.5T852-580l-80 57q2 10 2.5 21.5t.5 21.5q0 10-.5 21t-2.5 21l80 58q12 8 15.5 22.5T863-330l-58 104q-8 13-22 17.5t-28-1.5l-86-40q-16 13-36.5 25.5T592-206l-15 94q-2 14-13 23t-25 9H421Zm15-60h88l14-112q33-8 62.5-25t53.5-41l106 46 40-72-94-69q4-17 6.5-33.5T715-480q0-17-2-33.5t-7-33.5l94-69-40-72-106 46q-23-26-52-43.5T538-708l-14-112h-88l-14 112q-34 7-63.5 24T306-642l-106-46-40 72 94 69q-4 17-6.5 33.5T245-480q0 17 2.5 33.5T254-413l-94 69 40 72 106-46q24 24 53.5 41t62.5 25l14 112Zm44-210q54 0 92-38t38-92q0-54-38-92t-92-38q-54 0-92 38t-38 92q0 54 38 92t92 38Zm0-130Z", "M421-80q-14 0-25-9t-13-23l-15-94q-19-7-40-19t-37-25l-86 40q-14 6-28 1.5T155-226L97-330q-8-13-4.5-27t15.5-23l80-59q-2-9-2.5-20.5T185-480q0-9 .5-20.5T188-521l-80-59q-12-9-15.5-23t4.5-27l58-104q8-13 22-17.5t28 1.5l86 40q16-13 37-25t40-18l15-95q2-14 13-23t25-9h118q14 0 25 9t13 23l15 94q19 7 40.5 18.5T669-710l86-40q14-6 27.5-1.5T804-734l59 104q8 13 4.5 27.5T852-580l-80 57q2 10 2.5 21.5t.5 21.5q0 10-.5 21t-2.5 21l80 58q12 8 15.5 22.5T863-330l-58 104q-8 13-22 17.5t-28-1.5l-86-40q-16 13-36.5 25.5T592-206l-15 94q-2 14-13 23t-25 9H421Zm59-270q54 0 92-38t38-92q0-54-38-92t-92-38q-54 0-92 38t-38 92q0 54 38 92t92 38Z"], "palette": ["M249.9-120q-53.9 0-91.9-38.1-38-38.1-38-92t38.07-91.9q38.07-38 91.93-38h70v-200h-70q-53.86 0-91.93-38.1-38.07-38.1-38.07-92t38.1-91.9q38.1-38 92-38t91.9 38.07q38 38.07 38 91.93v70h200v-70q0-53.86 38.1-91.93 38.1-38.07 92-38.07t91.9 38.1q38 38.1 38 92T801.93-618q-38.07 38-91.93 38h-70v200h70q53.86 0 91.93 38.1 38.07 38.1 38.07 92T801.9-158q-38.1 38-92 38T618-158.07q-38-38.07-38-91.93v-70H380v70q0 53.86-38.1 91.93-38.1 38.07-92 38.07Zm-.02-60q29.12 0 49.62-20.42Q320-220.83 320-250v-70h-70q-29.17 0-49.58 20.38Q180-279.24 180-250.12t20.38 49.62q20.38 20.5 49.5 20.5Zm460 0q29.12 0 49.62-20.38 20.5-20.38 20.5-49.5t-20.42-49.62Q739.17-320 710-320h-70v70q0 29.17 20.38 49.58Q680.76-180 709.88-180ZM380-380h200v-200H380v200ZM250-640h70v-70q0-29.17-20.38-49.58Q279.24-780 250.12-780t-49.62 20.38q-20.5 20.38-20.5 49.5t20.42 49.62Q220.83-640 250-640Zm390 0h70q29.17 0 49.58-20.38Q780-680.76 780-709.88t-20.38-49.62q-20.38-20.5-49.5-20.5t-49.62 20.42Q640-739.17 640-710v70Z", "M249.9-120q-53.9 0-91.9-38.1-38-38.1-38-92t38.07-91.9q38.07-38 91.93-38h70v-200h-70q-53.86 0-91.93-38.1-38.07-38.1-38.07-92t38.1-91.9q38.1-38 92-38t91.9 38.07q38 38.07 38 91.93v70h200v-70q0-53.86 38.1-91.93 38.1-38.07 92-38.07t91.9 38.1q38 38.1 38 92T801.93-618q-38.07 38-91.93 38h-70v200h70q53.86 0 91.93 38.1 38.07 38.1 38.07 92T801.9-158q-38.1 38-92 38T618-158.07q-38-38.07-38-91.93v-70H380v70q0 53.86-38.1 91.93-38.1 38.07-92 38.07Zm-.02-60q29.12 0 49.62-20.42Q320-220.83 320-250v-70h-70q-29.17 0-49.58 20.38Q180-279.24 180-250.12t20.38 49.62q20.38 20.5 49.5 20.5Zm460 0q29.12 0 49.62-20.38 20.5-20.38 20.5-49.5t-20.42-49.62Q739.17-320 710-320h-70v70q0 29.17 20.38 49.58Q680.76-180 709.88-180ZM380-380h200v-200H380v200ZM250-640h70v-70q0-29.17-20.38-49.58Q279.24-780 250.12-780t-49.62 20.38q-20.5 20.38-20.5 49.5t20.42 49.62Q220.83-640 250-640Zm390 0h70q29.17 0 49.58-20.38Q780-680.76 780-709.88t-20.38-49.62q-20.38-20.5-49.5-20.5t-49.62 20.42Q640-739.17 640-710v70Z"], "play": ["M320-258v-450q0-14 9-22t21-8q4 0 8 1t8 3l354 226q7 5 10.5 11t3.5 14q0 8-3.5 14T720-458L366-232q-4 2-8 3t-8 1q-12 0-21-8t-9-22Zm60-225Zm0 171 269-171-269-171v342Z", "M320-258v-450q0-14 9-22t21-8q4 0 8 1t8 3l354 226q7 5 10.5 11t3.5 14q0 8-3.5 14T720-458L366-232q-4 2-8 3t-8 1q-12 0-21-8t-9-22Z"], "pause": ["M585-200q-24.75 0-42.37-17.63Q525-235.25 525-260v-440q0-24.75 17.63-42.38Q560.25-760 585-760h115q24.75 0 42.38 17.62Q760-724.75 760-700v440q0 24.75-17.62 42.37Q724.75-200 700-200H585Zm-325 0q-24.75 0-42.37-17.63Q200-235.25 200-260v-440q0-24.75 17.63-42.38Q235.25-760 260-760h115q24.75 0 42.38 17.62Q435-724.75 435-700v440q0 24.75-17.62 42.37Q399.75-200 375-200H260Zm325-60h115v-440H585v440Zm-325 0h115v-440H260v440Zm0-440v440-440Zm325 0v440-440Z", "M615-200q-24.75 0-42.37-17.63Q555-235.25 555-260v-440q0-24.75 17.63-42.38Q590.25-760 615-760h55q24.75 0 42.38 17.62Q730-724.75 730-700v440q0 24.75-17.62 42.37Q694.75-200 670-200h-55Zm-325 0q-24.75 0-42.37-17.63Q230-235.25 230-260v-440q0-24.75 17.63-42.38Q265.25-760 290-760h55q24.75 0 42.38 17.62Q405-724.75 405-700v440q0 24.75-17.62 42.37Q369.75-200 345-200h-55Z"], "mini": ["M140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm0-60h680v-520H140v520Zm0 0v-520 520Zm336-45h275q12.75 0 21.38-8.63Q781-282.25 781-295v-197q0-12.75-8.62-21.38Q763.75-522 751-522H476q-12.75 0-21.37 8.62Q446-504.75 446-492v197q0 12.75 8.63 21.37Q463.25-265 476-265Zm30-60v-137h215v137H506Z", "M140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm336-105h275q13 0 21.5-8.5T781-295v-197q0-13-8.5-21.5T751-522H476q-13 0-21.5 8.5T446-492v197q0 13 8.5 21.5T476-265Zm138-129Z"], "prev": ["M220-270v-420q0-13 8.5-21.5T250-720q13 0 21.5 8.5T280-690v420q0 13-8.5 21.5T250-240q-13 0-21.5-8.5T220-270Zm473-3L430-455q-7-5-10-11.5t-3-13.5q0-7 3-13.5t10-11.5l263-182q4-3 8-4.5t9-1.5q12 0 21 8t9 22v366q0 14-9 22t-21 8q-5 0-9-1.5t-8-4.5Zm-13-207Zm0 125v-250L499-480l181 125Z", "M220-270v-420q0-13 8.5-21.5T250-720q13 0 21.5 8.5T280-690v420q0 13-8.5 21.5T250-240q-13 0-21.5-8.5T220-270Zm473-3L430-455q-7-5-10-11.5t-3-13.5q0-7 3-13.5t10-11.5l263-182q4-3 8-4.5t9-1.5q12 0 21 8t9 22v366q0 14-9 22t-21 8q-5 0-9-1.5t-8-4.5Z"], "next": ["M680-270v-420q0-13 8.5-21.5T710-720q13 0 21.5 8.5T740-690v420q0 13-8.5 21.5T710-240q-13 0-21.5-8.5T680-270Zm-460-27v-366q0-14 9-22t21-8q5 0 9 1.5t8 4.5l263 182q7 5 10 11.5t3 13.5q0 7-3 13.5T530-455L267-273q-4 3-8 4.5t-9 1.5q-12 0-21-8t-9-22Zm60-183Zm0 125 181-125-181-125v250Z", "M680-270v-420q0-13 8.5-21.5T710-720q13 0 21.5 8.5T740-690v420q0 13-8.5 21.5T710-240q-13 0-21.5-8.5T680-270Zm-460-27v-366q0-14 9-22t21-8q5 0 9 1.5t8 4.5l263 182q7 5 10 11.5t3 13.5q0 7-3 13.5T530-455L267-273q-4 3-8 4.5t-9 1.5q-12 0-21-8t-9-22Z"], "shuffle": ["M606-160q-13 0-21.5-8.5T576-190q0-13 8.5-21.5T606-220h90L543-372q-9-9-9-21t9-21q9-9 21.5-9.5T586-415l154 153v-91q0-13 8.5-21.5T770-383q13 0 21.5 8.5T800-353v163q0 13-8.5 21.5T770-160H606Zm-436-10q-9-9-9-21t9-21l528-528h-92q-13 0-21.5-8.5T576-770q0-13 8.5-21.5T606-800h164q13 0 21.5 8.5T800-770v163q0 13-8.5 21.5T770-577q-13 0-21.5-8.5T740-607v-90L212-169q-9 9-21 8.5t-21-9.5Zm-1-579q-9-9-9-21.5t9-21.5q9-9 21-9t21 9l205 205q9 9 9.5 21t-8.5 21q-9 9-21.5 9t-21.5-9L169-749Z", "M606-160q-13 0-21.5-8.5T576-190q0-13 8.5-21.5T606-220h90L543-372q-9-9-9-21t9-21q9-9 21.5-9.5T586-415l154 153v-91q0-13 8.5-21.5T770-383q13 0 21.5 8.5T800-353v163q0 13-8.5 21.5T770-160H606Zm-436-10q-9-9-9-21t9-21l528-528h-92q-13 0-21.5-8.5T576-770q0-13 8.5-21.5T606-800h164q13 0 21.5 8.5T800-770v163q0 13-8.5 21.5T770-577q-13 0-21.5-8.5T740-607v-90L212-169q-9 9-21 8.5t-21-9.5Zm-1-579q-9-9-9-21.5t9-21.5q9-9 21-9t21 9l205 205q9 9 9.5 21t-8.5 21q-9 9-21.5 9t-21.5-9L169-749Z"], "smartShuffle": ["m654-454-91 147q-8 13-22.5 10T522-314l-33-133-306 305q-9 9-21 9t-21-9q-9-9-9-21t9-21l305-305-133-33q-14-4-17-18.5t10-22.5l147-92-12-172q-1-15 12.5-22t24.5 3l132 111 160-64q14-5 24 5t5 24l-65 160 111 132q10 11 3.5 24.5T827-441l-173-13ZM131-721q-5-5-5-11t5-11l46-46q5-5 11-5t11 5l45 45q5 5 5 11t-5 11l-46 46q-5 5-11 5t-11-5l-45-45Zm428 307 63-102 120 9-78-92 45-111-111 45-92-78 9 120-102 64 117 29 29 116Zm163 283-46-46q-5-5-4.5-11t5.5-11l45-45q5-5 11-5t11 5l46 46q5 5 4.5 11t-5.5 11l-45 45q-5 5-11 5t-11-5ZM578-579Z", "m654-454-91 147q-8 13-22.5 10T522-314l-33-133-306 305q-9 9-21 9t-21-9q-9-9-9-21t9-21l305-305-133-33q-14-4-17-18.5t10-22.5l147-92-12-172q-1-15 12.5-22t24.5 3l132 111 160-64q14-5 24 5t5 24l-65 160 111 132q10 11 3.5 24.5T827-441l-173-13ZM131-721q-5-5-5-11t5-11l46-46q5-5 11-5t11 5l45 45q5 5 5 11t-5 11l-46 46q-5 5-11 5t-11-5l-45-45Zm591 590-46-46q-5-5-4.5-11t5.5-11l45-45q5-5 11-5t11 5l46 46q5 5 4.5 11t-5.5 11l-45 45q-5 5-11 5t-11-5Z"], "repeat": ["m236-210 65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z", "m236-210 65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z"], "repeatOne": ["M466-551h-32q-10.4 0-17.2-7.12-6.8-7.11-6.8-18 0-10.88 7.08-17.38 7.09-6.5 17.92-6.5h50q12.75 0 21.38 8.62Q515-582.75 515-570v184q0 10.4-6.5 17.2-6.5 6.8-17.38 6.8-10.89 0-18-7.08Q466-376.17 466-387v-164ZM236-210l65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z", "M466-551h-32q-10.4 0-17.2-7.12-6.8-7.11-6.8-18 0-10.88 7.08-17.38 7.09-6.5 17.92-6.5h50q12.75 0 21.38 8.62Q515-582.75 515-570v184q0 10.4-6.5 17.2-6.5 6.8-17.38 6.8-10.89 0-18-7.08Q466-376.17 466-387v-164ZM236-210l65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z"], "queue": ["M642.94-160q-47.94 0-81.44-33.56t-33.5-81.5q0-47.94 32.67-81.44Q593.33-390 640-390q15.97 0 30.48 3Q685-384 698-377v-308q0-14.88 10.35-24.94T734-720h111q14.88 0 24.94 10.29t10.06 25.5Q880-669 869.94-659T845-649h-87v375q0 47.5-33.56 80.75T642.94-160ZM150-320q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h246q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-170q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-170q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z", "M642.94-160q-47.94 0-81.44-33.56t-33.5-81.5q0-47.94 32.67-81.44Q593.33-390 640-390q15.97 0 30.48 3Q685-384 698-377v-308q0-14.88 10.35-24.94T734-720h111q14.88 0 24.94 10.29t10.06 25.5Q880-669 869.94-659T845-649h-87v375q0 47.5-33.56 80.75T642.94-160ZM150-320q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h246q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-170q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-170q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z"], "lyrics": ["M270-410h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm489.88-80Q714-490 682-522.12q-32-32.12-32-78T682.06-678q32.06-32 77.86-32 10.08 0 22.58 3 12.5 3 27.5 8v-191q0-12.75 8.63-21.38Q827.25-920 840-920h90q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-60v260q0 45.83-32.12 77.92-32.12 32.08-78 32.08ZM270-530h220q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm0-120h220q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm350 410H240L131-131q-5 5-10.5 7t-10.83 2Q99-122 89.5-130q-9.5-8-9.5-22v-668q0-24.75 17.63-42.38Q115.25-880 140-880h480q24.75 0 42.38 17.62Q680-844.75 680-820v59q-17 9-32.36 21-15.35 12-27.64 27v-107H140v596l74-76h406v-187q12.29 15 27.64 27Q663-448 680-439v139q0 24.75-17.62 42.37Q644.75-240 620-240Zm-480-60v-520 520Z", "M270-410h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm489.88-80Q714-490 682-522.12q-32-32.12-32-78T682.06-678q32.06-32 77.86-32 10.08 0 22.58 3 12.5 3 27.5 8v-191q0-12.75 8.63-21.38Q827.25-920 840-920h90q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-60v260q0 45.83-32.12 77.92-32.12 32.08-78 32.08ZM270-530h220q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm0-120h220q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H270q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm-30 410L131-131q-5 5-10.5 7t-10.83 2Q99-122 89.5-130q-9.5-8-9.5-22v-668q0-24.75 17.63-42.38Q115.25-880 140-880h480q31 0 53.5 21t22.5 52q0 17-8.4 31.41-8.39 14.42-22.6 23.59-39 25-62 65.18-23 40.18-23 86.61 0 48.21 23.5 88.71Q627-471 668-446q25.67 15.79 40.83 41.89Q724-378 724-348q0 45-30 76.5T620-240H240Z"], "volume": ["M780-481q0-94-52.5-169T590-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 131T840-481q0 111-61.5 201T616-149q-13 5-25.5.5T573-165q-5-11 0-22t17-16q85-34 137.5-109T780-481ZM280-360H150q-13 0-21.5-8.5T120-390v-180q0-13 8.5-21.5T150-600h130l149-149q14-14 32.5-6.5T480-728v496q0 20-18.5 27.5T429-211L280-360Zm380-120q0 52-26 94t-73 64q-8 4-14.5-1t-6.5-13v-289q0-8 6.5-13t14.5-1q47 22 73 65t26 94ZM420-648 307-540H180v120h127l113 109v-337ZM298-480Z", "M780-481q0-94-52.5-169T590-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 131T840-481q0 111-61.5 201T616-149q-13 5-25.5.5T573-165q-5-11 0-22t17-16q85-34 137.5-109T780-481ZM280-360H150q-13 0-21.5-8.5T120-390v-180q0-13 8.5-21.5T150-600h130l149-149q14-14 32.5-6.5T480-728v496q0 20-18.5 27.5T429-211L280-360Zm380-120q0 52-26 94t-73 64q-8 4-14.5-1t-6.5-13v-289q0-8 6.5-13t14.5-1q47 22 73 65t26 94Z"], "volumeLow": ["M360-360H230q-13 0-21.5-8.5T200-390v-180q0-13 8.5-21.5T230-600h130l149-149q14-14 32.5-6.5T560-728v496q0 20-18.5 27.5T509-211L360-360Zm380-120q0 52-26 94t-73 64q-8 4-14.5-1t-6.5-13v-289q0-8 6.5-13t14.5-1q47 22 73 65t26 94ZM500-648 387-540H260v120h127l113 109v-337ZM378-480Z", "M360-360H230q-13 0-21.5-8.5T200-390v-180q0-13 8.5-21.5T230-600h130l149-149q14-14 32.5-6.5T560-728v496q0 20-18.5 27.5T509-211L360-360Zm380-120q0 52-26 94t-73 64q-8 4-14.5-1t-6.5-13v-289q0-8 6.5-13t14.5-1q47 22 73 65t26 94Z"], "mute": ["M681-188q-17 12-35.5 22T607-148q-12 5-24.5 0T565-165q-5-11 .5-22t17.5-16q15-5 28.5-12t26.5-17L473-397v165q0 20-18.5 27.5T422-211L273-360H143q-13 0-21.5-8.5T113-390v-180q0-13 8.5-21.5T143-600h126L70-799q-9-9-8.5-21.5T71-842q9-9 21.5-9t21.5 9l721 721q9 9 9 21.5T835-78q-9 9-22 9t-22-9L681-188Zm92-293q0-93-52.5-168.5T583-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 130.5T833-481q0 38-7.5 75T802-334q-8 17-19.5 20.5T760-315q-11-5-16.5-14.5t.5-20.5q15-30 22-63t7-68ZM576-628q38 23 57.5 63.5T653-480v15q0 7-2 15-2 10-11 13t-17-5l-61-61q-5-5-7-10t-2-11v-91q0-9 7.5-13.5t15.5.5Zm-196-57q-5-5-5-11t5-11l42-42q14-14 32.5-6.5T473-728v100q0 10-9.5 13.5T447-618l-67-67Zm33 379v-150l-84-84H173v120h126l114 114Zm-42-192Z", "M681-188q-17 12-35.5 22T607-148q-12 5-24.5 0T565-165q-5-11 .5-22t17.5-16q15-5 28.5-12t26.5-17L473-397v165q0 20-18.5 27.5T422-211L273-360H143q-13 0-21.5-8.5T113-390v-180q0-13 8.5-21.5T143-600h126L70-799q-9-9-8.5-21.5T71-842q9-9 21.5-9t21.5 9l721 721q9 9 9 21.5T835-78q-9 9-22 9t-22-9L681-188Zm92-293q0-93-52.5-168.5T583-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 130.5T833-481q0 38-7.5 75T802-334q-8 17-19.5 20.5T760-315q-11-5-16.5-14.5t.5-20.5q15-30 22-63t7-68ZM576-628q38 23 57.5 63.5T653-480v15q0 7-2 15-2 10-11 13t-17-5l-61-61q-5-5-7-10t-2-11v-91q0-9 7.5-13.5t15.5.5Zm-196-57q-5-5-5-11t5-11l42-42q14-14 32.5-6.5T473-728v100q0 10-9.5 13.5T447-618l-67-67Z"], "connect": ["M501-540Zm-30 380H110q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32Q97.25-220 110-220h361q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5ZM180-280q-24 0-42-18t-18-42v-400q0-24 18-42t42-18h630q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180v400h291q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180Zm640 60v-400H621v400h199Zm-214 60q-18 0-31.5-13.5T561-205v-430q0-18 13.5-31.5T606-680h229q18 0 31.5 13.5T880-635v430q0 18-13.5 31.5T835-160H606Zm115-360q12 0 21-9t9-21q0-12-9-21t-21.48-9Q709-580 700-571t-9 21.48q0 11.52 9 20.52t21 9Zm0 100Z", "M471-160H110q-13 0-21.5-8.5T80-190q0-13 8.5-21.5T110-220h361q13 0 21.5 8.5T501-190q0 13-8.5 21.5T471-160ZM180-280q-24 0-42-18t-18-42v-400q0-24 18-42t42-18h600q24 0 42 18t18 42H606q-42 0-73.5 31.5T501-635v325q0 13-8.5 21.5T471-280H180Zm426 120q-18 0-31.5-13.5T561-205v-430q0-18 13.5-31.5T606-680h229q18 0 31.5 13.5T880-635v430q0 18-13.5 31.5T835-160H606Zm115-360q12 0 21-9t9-21q0-12-9-21t-21-9q-12 0-21 9t-9 21q0 12 9 21t21 9Z"], "fullscreen": ["M180-180h103q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150q-12.75 0-21.37-8.63Q120-137.25 120-150v-133q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v103Zm600 0v-103q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v133q0 12.75-8.62 21.37Q822.75-120 810-120H677q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h103ZM180-780v103q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-133q0-12.75 8.63-21.38Q137.25-840 150-840h133q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180Zm600 0H677q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h133q12.75 0 21.38 8.62Q840-822.75 840-810v133q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-103Z", "M180-180h103q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150q-12.75 0-21.37-8.63Q120-137.25 120-150v-133q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v103Zm600 0v-103q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v133q0 12.75-8.62 21.37Q822.75-120 810-120H677q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h103ZM180-780v103q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-133q0-12.75 8.63-21.38Q137.25-840 150-840h133q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180Zm600 0H677q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h133q12.75 0 21.38 8.62Q840-822.75 840-810v133q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-103Z"], "fullscreenExit": ["M253-253H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h133q12.75 0 21.38 8.62Q313-295.75 313-283v133q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-103Zm454 0v103q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-133q0-12.75 8.63-21.38Q664.25-313 677-313h133q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H707ZM253-707v-103q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v133q0 12.75-8.62 21.37Q295.75-647 283-647H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h103Zm454 0h103q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H677q-12.75 0-21.37-8.63Q647-664.25 647-677v-133q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v103Z", "M253-253H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h133q12.75 0 21.38 8.62Q313-295.75 313-283v133q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-103Zm454 0v103q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-133q0-12.75 8.63-21.38Q664.25-313 677-313h133q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H707ZM253-707v-103q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v133q0 12.75-8.62 21.37Q295.75-647 283-647H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h103Zm454 0h103q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H677q-12.75 0-21.37-8.63Q647-664.25 647-677v-133q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v103Z"], "cinematic": ["M140-200q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H630v50q0 12.75-8.62 21.37Q612.75-120 600-120H360q-12.75 0-21.37-8.63Q330-137.25 330-150v-50H140Zm0-60h680v-520H140v520Zm0 0v-520 520Z", "M140-200q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H630v50q0 13-8.5 21.5T600-120H360q-13 0-21.5-8.5T330-150v-50H140Z"], "favorite": ["M458.19-144Q447-148 439-156l-53-49Q262-320 171-424.5T80-643q0-90.15 60.5-150.58Q201-854 290-854q51 0 101 24.5t89 80.5q44-56 91-80.5t99-24.5q89 0 149.5 60.42Q880-733.15 880-643q0 114-91 218.5T574-205l-53 49q-8.25 8.38-19.12 12.19Q491-140 480.19-140q-10.8 0-22-4ZM454-683q-27-49-71-80t-93-31q-66 0-108 42.5t-42 108.93q0 57.57 38.88 121.22 38.88 63.66 93 123.5Q326-338 384-286.5q58 51.5 96 86.5 38-34 96-86t112-112.5q54-60.5 93-124.19T820-643q0-66-42.5-108.5T670-794q-50 0-93.5 30.5T504-683q-5 8-11 11.5t-14 3.5q-8 0-14.5-3.5T454-683Zm26 186Z", "M458-144q-11-4-19-12l-53-49Q262-320 171-424.5T80-643q0-90 60.5-150.5T290-854q51 0 101 24.5t89 80.5q44-56 91-80.5t99-24.5q89 0 149.5 60.5T880-643q0 114-91 218.5T574-205l-53 49q-8 8-19 12t-22 4q-11 0-22-4Z"], "download": ["M469-327q-5-2-10-7L308-485q-9-9.27-8.5-21.64.5-12.36 9.11-21.36 9.39-9 21.89-9t21.5 9l98 99v-341q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v341l99-99q8.8-9 20.9-8.5 12.1.5 21.49 9.5 8.61 9 8.61 21.5t-9 21.5L501-334q-5 5-10.13 7-5.14 2-11 2-5.87 0-10.87-2ZM220-160q-24 0-42-18t-18-42v-113q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v113h520v-113q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v113q0 24-18 42t-42 18H220Z", "M469-327q-5-2-10-7L308-485q-9-9.27-8.5-21.64.5-12.36 9.11-21.36 9.39-9 21.89-9t21.5 9l98 99v-341q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v341l99-99q8.8-9 20.9-8.5 12.1.5 21.49 9.5 8.61 9 8.61 21.5t-9 21.5L501-334q-5 5-10.13 7-5.14 2-11 2-5.87 0-10.87-2ZM220-160q-24 0-42-18t-18-42v-113q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v113h520v-113q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v113q0 24-18 42t-42 18H220Z"], "share": ["M686-80q-47.5 0-80.75-33.25T572-194q0-8 5-34L278-403q-16.28 17.34-37.64 27.17Q219-366 194-366q-47.5 0-80.75-33T80-480q0-48 33.25-81T194-594q24 0 45 9.3 21 9.29 37 25.7l301-173q-2-8-3.5-16.5T572-766q0-47.5 33.25-80.75T686-880q47.5 0 80.75 33.25T800-766q0 47.5-33.25 80.75T686-652q-23.27 0-43.64-9Q622-670 606-685L302-516q3 8 4.5 17.5t1.5 18q0 8.5-1 16t-3 15.5l303 173q16-15 36.09-23.5 20.1-8.5 43.07-8.5Q734-308 767-274.75T800-194q0 47.5-33.25 80.75T686-80Zm.04-60q22.96 0 38.46-15.54 15.5-15.53 15.5-38.5 0-22.96-15.54-38.46-15.53-15.5-38.5-15.5-22.96 0-38.46 15.54-15.5 15.53-15.5 38.5 0 22.96 15.54 38.46 15.53 15.5 38.5 15.5Zm-492-286q22.96 0 38.46-15.54 15.5-15.53 15.5-38.5 0-22.96-15.54-38.46-15.53-15.5-38.5-15.5-22.96 0-38.46 15.54-15.5 15.53-15.5 38.5 0 22.96 15.54 38.46 15.53 15.5 38.5 15.5ZM724.5-727.54q15.5-15.53 15.5-38.5 0-22.96-15.54-38.46-15.53-15.5-38.5-15.5-22.96 0-38.46 15.54-15.5 15.53-15.5 38.5 0 22.96 15.54 38.46 15.53 15.5 38.5 15.5 22.96 0 38.46-15.54ZM686-194ZM194-480Zm492-286Z", "M686-80q-47.5 0-80.75-33.25T572-194q0-8 5-34L278-403q-16.28 17.34-37.64 27.17Q219-366 194-366q-47.5 0-80.75-33T80-480q0-48 33.25-81T194-594q24 0 45 9.3 21 9.29 37 25.7l301-173q-2-8-3.5-16.5T572-766q0-47.5 33.25-80.75T686-880q47.5 0 80.75 33.25T800-766q0 47.5-33.25 80.75T686-652q-23.27 0-43.64-9Q622-670 606-685L302-516q3 8 4.5 17.5t1.5 18q0 8.5-1 16t-3 15.5l303 173q16-15 36.09-23.5 20.1-8.5 43.07-8.5Q734-308 767-274.75T800-194q0 47.5-33.25 80.75T686-80Z"], "add": ["M450-450H230q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h220v-220q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v220h220q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H510v220q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-220Z", "M450-450H230q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h220v-220q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v220h220q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H510v220q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-220Z"], "minus": ["M230-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h500q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H230Z", "M230-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h500q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H230Z"], "remove": ["M230-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h500q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H230Z", "M230-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h500q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H230Z"], "edit": ["M180-180h44l472-471-44-44-472 471v44Zm-30 60q-13 0-21.5-8.5T120-150v-73q0-12 5-23.5t13-19.5l557-556q8-8 19-12.5t23-4.5q11 0 22 4.5t20 12.5l44 44q9 9 13 20t4 22q0 11-4.5 22.5T823-694L266-138q-8 8-19.5 13t-23.5 5h-73Zm629-617-41-41 41 41Zm-105 64-22-22 44 44-22-22Z", "M150-120q-13 0-21.5-8.5T120-150v-73q0-12 5-23.5t13-19.5l557-556q8-8 19-12.5t23-4.5q11 0 22 4.5t20 12.5l44 44q9 9 13 20t4 22q0 11-4.5 22.5T823-694L266-138q-8 8-19.5 13t-23.5 5h-73Zm589-577 40-40-41-41-40 40 41 41Z"], "close": ["M480-438 270-228q-9 9-21 9t-21-9q-9-9-9-21t9-21l210-210-210-210q-9-9-9-21t9-21q9-9 21-9t21 9l210 210 210-210q9-9 21-9t21 9q9 9 9 21t-9 21L522-480l210 210q9 9 9 21t-9 21q-9 9-21 9t-21-9L480-438Z", "M480-438 270-228q-9 9-21 9t-21-9q-9-9-9-21t9-21l210-210-210-210q-9-9-9-21t9-21q9-9 21-9t21 9l210 210 210-210q9-9 21-9t21 9q9 9 9 21t-9 21L522-480l210 210q9 9 9 21t-9 21q-9 9-21 9t-21-9L480-438Z"], "expand": ["M469-358q-5-2-10-7L261-563q-9-9-8.5-21.5T262-606q9-9 21.5-9t21.5 9l175 176 176-176q9-9 21-8.5t21 9.5q9 9 9 21.5t-9 21.5L501-365q-5 5-10 7t-11 2q-6 0-11-2Z", "M469-358q-5-2-10-7L261-563q-9-9-8.5-21.5T262-606q9-9 21.5-9t21.5 9l175 176 176-176q9-9 21-8.5t21 9.5q9 9 9 21.5t-9 21.5L501-365q-5 5-10 7t-11 2q-6 0-11-2Z"], "collapse": ["M480-554 304-378q-9 9-21 8.5t-21-9.5q-9-9-9-21.5t9-21.5l197-197q9-9 21-9t21 9l198 198q9 9 9 21t-9 21q-9 9-21.5 9t-21.5-9L480-554Z", "M480-554 304-378q-9 9-21 8.5t-21-9.5q-9-9-9-21.5t9-21.5l197-197q9-9 21-9t21 9l198 198q9 9 9 21t-9 21q-9 9-21.5 9t-21.5-9L480-554Z"], "sort": ["M150-240q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h180q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-210q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h420q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-210q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h660q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z", "M150-240q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h180q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-210q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h420q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-210q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h660q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z"], "filter": ["M430-240q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h100q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H430ZM270-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h420q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H270ZM150-660q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h660q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z", "M430-240q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h100q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H430ZM270-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h420q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H270ZM150-660q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h660q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z"], "grid": ["M180-510q-24.75 0-42.37-17.63Q120-545.25 120-570v-210q0-24.75 17.63-42.38Q155.25-840 180-840h210q24.75 0 42.38 17.62Q450-804.75 450-780v210q0 24.75-17.62 42.37Q414.75-510 390-510H180Zm0 390q-24.75 0-42.37-17.63Q120-155.25 120-180v-210q0-24.75 17.63-42.38Q155.25-450 180-450h210q24.75 0 42.38 17.62Q450-414.75 450-390v210q0 24.75-17.62 42.37Q414.75-120 390-120H180Zm390-390q-24.75 0-42.37-17.63Q510-545.25 510-570v-210q0-24.75 17.63-42.38Q545.25-840 570-840h210q24.75 0 42.38 17.62Q840-804.75 840-780v210q0 24.75-17.62 42.37Q804.75-510 780-510H570Zm0 390q-24.75 0-42.37-17.63Q510-155.25 510-180v-210q0-24.75 17.63-42.38Q545.25-450 570-450h210q24.75 0 42.38 17.62Q840-414.75 840-390v210q0 24.75-17.62 42.37Q804.75-120 780-120H570ZM180-570h210v-210H180v210Zm390 0h210v-210H570v210Zm0 390h210v-210H570v210Zm-390 0h210v-210H180v210Zm390-390Zm0 180Zm-180 0Zm0-180Z", "M180-510q-24.75 0-42.37-17.63Q120-545.25 120-570v-210q0-24.75 17.63-42.38Q155.25-840 180-840h210q24.75 0 42.38 17.62Q450-804.75 450-780v210q0 24.75-17.62 42.37Q414.75-510 390-510H180Zm0 390q-24.75 0-42.37-17.63Q120-155.25 120-180v-210q0-24.75 17.63-42.38Q155.25-450 180-450h210q24.75 0 42.38 17.62Q450-414.75 450-390v210q0 24.75-17.62 42.37Q414.75-120 390-120H180Zm390-390q-24.75 0-42.37-17.63Q510-545.25 510-570v-210q0-24.75 17.63-42.38Q545.25-840 570-840h210q24.75 0 42.38 17.62Q840-804.75 840-780v210q0 24.75-17.62 42.37Q804.75-510 780-510H570Zm0 390q-24.75 0-42.37-17.63Q510-155.25 510-180v-210q0-24.75 17.63-42.38Q545.25-450 570-450h210q24.75 0 42.38 17.62Q840-414.75 840-390v210q0 24.75-17.62 42.37Q804.75-120 780-120H570Z"], "list": ["M350-220h470v-137H350v137ZM140-603h150v-137H140v137Zm0 187h150v-127H140v127Zm0 196h150v-137H140v137Zm210-196h470v-127H350v127Zm0-187h470v-137H350v137ZM140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Z", "M380-160q-12.75 0-21.37-8.63Q350-177.25 350-190v-114q0-12.75 8.63-21.38Q367.25-334 380-334h470q12.75 0 21.38 8.62Q880-316.75 880-304v114q0 12.75-8.62 21.37Q862.75-160 850-160H380ZM110-626q-12.75 0-21.37-8.63Q80-643.25 80-656v-114q0-12.75 8.63-21.38Q97.25-800 110-800h150q12.75 0 21.38 8.62Q290-782.75 290-770v114q0 12.75-8.62 21.37Q272.75-626 260-626H110Zm0 233q-12.75 0-21.37-8.63Q80-410.25 80-423v-113q0-12.75 8.63-21.38Q97.25-566 110-566h150q12.75 0 21.38 8.62Q290-548.75 290-536v113q0 12.75-8.62 21.37Q272.75-393 260-393H110Zm0 233q-12.75 0-21.37-8.63Q80-177.25 80-190v-114q0-12.75 8.63-21.38Q97.25-334 110-334h150q12.75 0 21.38 8.62Q290-316.75 290-304v114q0 12.75-8.62 21.37Q272.75-160 260-160H110Zm270-233q-12.75 0-21.37-8.63Q350-410.25 350-423v-113q0-12.75 8.63-21.38Q367.25-566 380-566h470q12.75 0 21.38 8.62Q880-548.75 880-536v113q0 12.75-8.62 21.37Q862.75-393 850-393H380Zm0-233q-12.75 0-21.37-8.63Q350-643.25 350-656v-114q0-12.75 8.63-21.38Q367.25-800 380-800h470q12.75 0 21.38 8.62Q880-782.75 880-770v114q0 12.75-8.62 21.37Q862.75-626 850-626H380Z"], "stats": ["M128.5-128.63Q120-137.25 120-150v-46q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v46q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q285-137.25 285-150v-206q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v206q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q450-137.25 450-150v-146q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v146q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q615-137.25 615-150v-246q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v246q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q780-137.25 780-150v-366q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v366q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM559.5-499q-11.5 0-22.46-4.7-10.97-4.69-20.04-13.3L400-634 172-407q-9.07 9-21.53 8.5-12.47-.5-21.34-9.5-8.13-9-8.63-21t8.5-21l229-227q9.07-8.87 20.04-12.93Q389-694 400-694t22.34 4.07Q433.68-685.87 442-677l118 118 229-229q9-9 21-9t20.87 9q8.13 9 8.63 21t-8.5 21L602-517q-8 9-19.5 13.5t-23 4.5Z", "M128.5-128.63Q120-137.25 120-150v-46q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v46q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q285-137.25 285-150v-206q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v206q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q450-137.25 450-150v-146q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v146q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q615-137.25 615-150v-246q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v246q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm165 0Q780-137.25 780-150v-366q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v366q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM559.5-499q-11.5 0-22.46-4.7-10.97-4.69-20.04-13.3L400-634 172-407q-9.07 9-21.53 8.5-12.47-.5-21.34-9.5-8.13-9-8.63-21t8.5-21l229-227q9.07-8.87 20.04-12.93Q389-694 400-694t22.34 4.07Q433.68-685.87 442-677l118 118 229-229q9-9 21-9t20.87 9q8.13 9 8.63 21t-8.5 21L602-517q-8 9-19.5 13.5t-23 4.5Z"], "history": ["M477-120q-142 0-243.5-95.5T121-451q-1-12 7.5-21t21.5-9q12 0 20.5 8.5T181-451q11 115 95 193t201 78q127 0 215-89t88-216q0-124-89-209.5T477-780q-68 0-127.5 31T246-667h75q13 0 21.5 8.5T351-637q0 13-8.5 21.5T321-607H172q-13 0-21.5-8.5T142-637v-148q0-13 8.5-21.5T172-815q13 0 21.5 8.5T202-785v76q52-61 123.5-96T477-840q75 0 141 28t115.5 76.5Q783-687 811.5-622T840-482q0 75-28.5 141t-78 115Q684-177 618-148.5T477-120Zm34-374 115 113q9 9 9 21.5t-9 21.5q-9 9-21 9t-21-9L460-460q-5-5-7-10.5t-2-11.5v-171q0-13 8.5-21.5T481-683q13 0 21.5 8.5T511-653v159Z", "M477-120q-142 0-243.5-95.5T121-451q-1-12 7.5-21t21.5-9q12 0 20.5 8.5T181-451q11 115 95 193t201 78q127 0 215-89t88-216q0-124-89-209.5T477-780q-68 0-127.5 31T246-667h75q13 0 21.5 8.5T351-637q0 13-8.5 21.5T321-607H172q-13 0-21.5-8.5T142-637v-148q0-13 8.5-21.5T172-815q13 0 21.5 8.5T202-785v76q52-61 123.5-96T477-840q75 0 141 28t115.5 76.5Q783-687 811.5-622T840-482q0 75-28.5 141t-78 115Q684-177 618-148.5T477-120Zm34-374 115 113q9 9 9 21.5t-9 21.5q-9 9-21 9t-21-9L460-460q-5-5-7-10.5t-2-11.5v-171q0-13 8.5-21.5T481-683q13 0 21.5 8.5T511-653v159Z"], "timer": ["M484-80q-84 0-157.5-32t-128-86.5Q144-253 112-326.5T80-484q0-132 77.5-238T361-868q17-5 31 5t12 27q-7 88 23.5 169.5T521-522q63 63 145 94t170 24q17-2 26.5 13t4.5 32q-40 125-145.5 202T484-80Zm0-60q100 0 182-57t132-145q-90-8-173-41.5T478.5-480Q415-543 382-625.5T341-797q-88 48-144.5 130.5T140-484q0 143.33 100.33 243.67Q340.67-140 484-140Zm-6-340Z", "M484-80q-84 0-157.5-32t-128-86.5Q144-253 112-326.5T80-484q0-132 77.5-238T361-868q17-5 31 5t12 27q-7 88 23.5 169.5T521-522q63 63 145 94t170 24q17-2 26.5 13t4.5 32q-40 125-145.5 202T484-80Z"], "performance": ["M473.5-303.5Q517-305 537-336l179-280q7-11-1.5-19.5T695-637L418-456q-30 20-32 64t21 67q23 23 66.5 21.5ZM478-799q45 0 94.5 12t97.5 39q11 7 15 19.31 4 12.31-4 23.5t-20.5 12.69Q648-691 636-697q-41-22-83.5-32T478-739q-140.48 0-239.24 100.22Q140-538.57 140-396.02 140-351 152.5-305q12.5 46 35.5 85h579q22-36 35-84t13-94q0-35-9-75.5T776-551q-7-11-5.5-24t12.5-20q10.64-8 23.32-4T825-583q23 45 35.5 89.5T875-404q2 60-12 113t-41 98q-12 23-25.5 28t-33.5 5H192q-17 0-33.5-8.5T134-193q-26-48-40-97.5T80-396q0-83 31.5-156.5t85.5-128Q251-735 323.68-767T478-799Zm-9 331Z", "M418-340q25 25 63 23.5t55-27.5l180-271q7-11-1.5-19.5T695-636L424-456q-26 18-28.5 54.5T418-340ZM192-160q-18 0-34-8.5T134-193q-26-48-40-100T80-399q0-83 31.5-156T197-682.5q54-54.5 126.5-86T478-800q83 0 156.5 31.5t128 86Q817-628 848.5-555T880-399q0 54-13 106.5T827-193q-9 16-25 24.5t-34 8.5H192Z"], "privacy": ["M470.12-85q-4.56-1-9.12-3-139-47-220-168.5t-81-266.61V-719q0-19.26 10.88-34.66Q181.75-769.07 199-776l260-97q11-4 21-4t21 4l260 97q17.25 6.93 28.13 22.34Q800-738.26 800-719v195.89Q800-378 719-256.5T499-88q-4.56 2-9.12 3T480-84q-5.32 0-9.88-1Zm9.88-58q115-38 187.5-143.5T740-523v-196l-260-98-260 98v196q0 131 72.5 236.5T480-143Zm0-337Z", "M470.5-85q-4.5-1-9.5-3-139-47-220-168.5T160-523v-196q0-19 11-34.5t28-22.5l260-97q11-4 21-4t21 4l260 97q17 7 28 22.5t11 34.5v196q0 145-81 266.5T499-88q-5 2-9.5 3t-9.5 1q-5 0-9.5-1Z"], "import": ["M452-403v171q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63 8.5-8.62 8.5-21.37v-171l61 61q3 3 15-2t22.5-9q10.5-4 14.5-3.5T615-342q9-9 8.5-21t-9.5-21L501-494q-5-5-10.13-7-5.14-2-11-2-5.87 0-10.87 2-5 2-10 7L347-382q-9 9-9 21t9 21.39q9 8.61 21 8.61t21-9l63-63ZM220-80q-24 0-42-18t-18-42v-680q0-24 18-42t42-18h336q12.44 0 23.72 5T599-862l183 183q8 8 13 19.28 5 11.28 5 23.72v496q0 24-18 42t-42 18H220Zm331-584v-156H220v680h520v-494H581q-12.75 0-21.37-8.63Q551-651.25 551-664ZM220-820v186-186 680-680Z", "M452-403v171q0 13 8.5 21.5T482-202q13 0 21.5-8.5T512-232v-171l61 61q3 3 15-2t22.5-9q10.5-4 14.5-3.5T615-342q9-9 8.5-21t-9.5-21L501-494q-5-5-10-7t-11-2q-6 0-11 2t-10 7L347-382q-9 9-9 21t9 21q9 9 21 9t21-9l63-63ZM220-80q-24 0-42-18t-18-42v-680q0-24 18-42t42-18h336q12 0 23.5 5t19.5 13l183 183q8 8 13 19.5t5 23.5v496q0 24-18 42t-42 18H220Zm331-584q0 13 8.5 21.5T581-634h159L551-820v156Z"], "export": ["m700-238-53-53q-9-9-21-9t-21 9q-9 9-9 21t9 21l104 104q9 9 21 9t21-9l104-104q9-9 9-21t-9-21q-9-9-21-9t-21 9l-53 53v-151q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v151ZM610-60h240q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5Q880-17 871.38-8.5 862.75 0 850 0H610q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32Q597.25-60 610-60ZM220-160q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h281q12.44 0 23.72 5T544-862l198 198q8 8 13 19.28 5 11.28 5 23.72v112q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-111H545q-18.75 0-31.87-13.13Q500-646.25 500-665v-155H220v600h270q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H220Zm0-60v-600 600Z", "M709-145 605-249q-9-9-9-21t9-21q9-9 21-9t21 9l53 53v-151q0-13 8.5-21.5T730-419q13 0 21.5 8.5T760-389v151l53-53q9-9 21-9t21 9q9 9 9 21t-9 21L751-145q-9 9-21 9t-21-9ZM610 0q-13 0-21.5-8.5T580-30q0-13 8.5-21.5T610-60h240q13 0 21.5 8.5T880-30q0 13-8.5 21.5T850 0H610ZM220-160q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h281q12 0 23.5 5t19.5 13l198 198q8 8 13 19.5t5 23.5v112q0 13-8.5 21.5T730-479H580q-25 0-42.5 17.5T520-419v229q0 13-8.5 21.5T490-160H220Zm325-460h155L500-820l200 200-200-200v155q0 19 13 32t32 13Z"], "reset": ["M418-126q-111-21-184.5-109T160-439q0-71 30-134t85-107q8-6 19-5.5t19 8.5q10 10 9 23t-13 23q-42 35-65.5 85.5T220-439q0 94 58 163.5T425-186q11 2 18.5 11t7.5 20q0 14-10 22.5t-23 6.5Zm126 0q-13 2-23-6.5T511-155q0-11 7.5-20t18.5-11q90-20 147-89.5T741-439q0-109-75.5-184.5T481-699h-20l39 39q8 8 8 21t-8 21q-9 9-22 9t-21-9l-91-90q-5-5-7-10t-2-11q0-6 2-11t7-10l91-91q8-8 21-8t22 8q8 9 8 22t-8 21l-39 39h20q134 0 227 93.5T801-439q0 116-73 204T544-126Z", "M418-126q-111-21-184.5-109T160-439q0-71 30-134t85-107q8-6 19-5.5t19 8.5q10 10 9 23t-13 23q-42 35-65.5 85.5T220-439q0 94 58 163.5T425-186q11 2 18.5 11t7.5 20q0 14-10 22.5t-23 6.5Zm126 0q-13 2-23-6.5T511-155q0-11 7.5-20t18.5-11q90-20 147-89.5T741-439q0-109-75.5-184.5T481-699h-20l39 39q8 8 8 21t-8 21q-9 9-22 9t-21-9l-91-90q-5-5-7-10t-2-11q0-6 2-11t7-10l91-91q8-8 21-8t22 8q8 9 8 22t-8 21l-39 39h20q134 0 227 93.5T801-439q0 116-73 204T544-126Z"], "help": ["M511-258.03q11-11.03 11-27T510.97-312q-11.03-11-27-11T457-311.97q-11 11.03-11 27T457.03-258q11.03 11 27 11T511-258.03ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.23-60Q622-140 721-239.5t99-241Q820-622 721.19-721T480-820q-141 0-240.5 98.81T140-480q0 141 99.5 240.5t241 99.5Zm-.5-340Zm2.77-180Q513-660 536-641.5q23 18.5 23 47.2 0 26.3-15.65 45.73Q527.7-529.14 508-512q-23 19-40 42.38-17 23.39-17 52.62 0 11 8.4 17.5T479-393q12 0 19.88-8 7.87-8 10.12-20 3-21 16-38t30.23-30.78Q580-510 596-537q16-27 16-58.61 0-50.39-37.5-83.89T485.55-713Q450-713 417-698t-54 44q-7 10-6.5 21.5t9.47 18.5q11.41 8 23.65 5 12.23-3 20.38-14 12.75-17.9 31.88-27.45Q461-660 482.77-660Z", "M511-258.03q11-11.03 11-27T510.97-312q-11.03-11-27-11T457-311.97q-11 11.03-11 27T457.03-258q11.03 11 27 11T511-258.03ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm2.5-580Q513-660 536-641.5q23 18.5 23 47.2 0 26.3-15.65 45.73Q527.7-529.14 508-512q-23 19-40 42.38-17 23.39-17 52.62 0 11 8.4 17.5T479-393q12 0 19.88-8 7.87-8 10.12-20 3-21 16-38t30.23-30.78Q580-510 596-537q16-27 16-58.61 0-50.39-37.5-83.89T485.55-713Q450-713 417-698t-54 44q-7 10-6.5 21.5t9.47 18.5q11.41 8 23.65 5 12.23-3 20.38-14 12.75-17.9 31.88-27.45Q461-660 482.77-660Z"], "diagnostics": ["M480-120q-65.37 0-121.18-31Q303-182 276-240h-86q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h62q-7-26-7-52.67V-406h-56q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h56q0-29 .5-57.5T254-580h-64q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h90q14-28 37-49t51-35l-57-56q-8-8-8-19.79 0-11.78 8.42-20.35 7.72-7.86 19.65-7.86t19.93 8l74 74q27.67-10 56.34-10Q510-756 538-746l74-74q8-8 19.79-8 11.78 0 20.35 8.42 7.86 7.72 7.86 19.65T652-780l-56 56q28 14 49.4 35.67Q666.8-666.67 683-640h88q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-65q9 28 8.5 56.67-.5 28.66-.5 57.33h57q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-57q0 27 .5 53.5T708-300h63q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-86q-26 59-82.45 89.5Q546.11-120 480-120Zm.16-60Q552-180 603-230.5T654-353v-167q0-72-51.16-122.5t-123-50.5Q408-693 357-642.5T306-520v167q0 72 51.16 122.5t123 50.5ZM430-320h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H430q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm0-173h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H430q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm50.5 57h-.5.5-.5.5-.5.5-.5.5Z", "M480-120q-65.37 0-121.18-31Q303-182 276-240h-86q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h62q-7-26-7-52.67V-406h-56q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h56q0-29 .5-57.5T254-580h-64q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h90q14-28 37-49t51-35l-57-56q-8-8-8-19.79 0-11.78 8.42-20.35 7.72-7.86 19.65-7.86t19.93 8l74 74q27.67-10 56.34-10Q510-756 538-746l74-74q8-8 19.79-8 11.78 0 20.35 8.42 7.86 7.72 7.86 19.65T652-780l-56 56q28 14 49.4 35.67Q666.8-666.67 683-640h88q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-65q9 28 8.5 56.67-.5 28.66-.5 57.33h57q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-57q0 27 .5 53.5T708-300h63q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-86q-26 59-82.45 89.5Q546.11-120 480-120Zm-50-200h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H430q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm0-173h100q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H430q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Z"], "colors": ["M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-85 32-158t87.5-127q55.5-54 130-84.5T489-880q79 0 150 26.5T763.5-780q53.5 47 85 111.5T880-527q0 108-63 170.5T650-294h-75q-18 0-31 14t-13 31q0 27 14.5 46t14.5 44q0 38-21 58.5T480-80Zm0-400Zm-198 11q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm126-170q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm214 0q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm131 170q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15ZM480-140q11 0 15.5-4.5T500-159q0-14-14.5-26T471-238q0-46 30-81t76-35h73q76 0 123-44.5T820-527q0-132-100-212.5T489-820q-146 0-247.5 98.5T140-480q0 141 99.5 240.5T480-140Z", "M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-84 32-157t87.5-127q55.5-54 130-85T489-880q79 0 150 26.5T763.5-780q53.5 47 85 111.5T880-527q0 108-63 170.5T650-294h-75q-18 0-31 14t-13 31q0 20 14.5 38t14.5 43q0 26-24.5 57T480-80ZM282-469q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm126-170q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm214 0q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Zm131 170q15-15 15-35t-15-35q-15-15-35-15t-35 15q-15 15-15 35t15 35q15 15 35 15t35-15Z"], "typography": ["M304.5-174.58Q290-189.17 290-210v-490H130q-20.83 0-35.42-14.62Q80-729.24 80-750.12 80-771 94.58-785.5 109.17-800 130-800h420q20.83 0 35.42 14.62Q600-770.76 600-749.88q0 20.88-14.58 35.38Q570.83-700 550-700H390v490q0 20.83-14.62 35.42Q360.76-160 339.88-160q-20.88 0-35.38-14.58Zm360 0Q650-189.17 650-210v-290h-80q-20.83 0-35.42-14.62Q520-529.24 520-550.12q0-20.88 14.58-35.38Q549.17-600 570-600h260q20.83 0 35.42 14.62Q880-570.76 880-549.88q0 20.88-14.58 35.38Q850.83-500 830-500h-80v290q0 20.83-14.62 35.42Q720.76-160 699.88-160q-20.88 0-35.38-14.58Z", "M304.5-174.58Q290-189.17 290-210v-490H130q-20.83 0-35.42-14.62Q80-729.24 80-750.12 80-771 94.58-785.5 109.17-800 130-800h420q20.83 0 35.42 14.62Q600-770.76 600-749.88q0 20.88-14.58 35.38Q570.83-700 550-700H390v490q0 20.83-14.62 35.42Q360.76-160 339.88-160q-20.88 0-35.38-14.58Zm360 0Q650-189.17 650-210v-290h-80q-20.83 0-35.42-14.62Q520-529.24 520-550.12q0-20.88 14.58-35.38Q549.17-600 570-600h260q20.83 0 35.42 14.62Q880-570.76 880-549.88q0 20.88-14.58 35.38Q850.83-500 830-500h-80v290q0 20.83-14.62 35.42Q720.76-160 699.88-160q-20.88 0-35.38-14.58Z"], "navigation": ["m330-311 213-66q14-5 24-15t15-24l66-213q3-8.64-3.5-15.32T629-648l-213 66q-14 5-24 15t-15 24l-66 213q-3 8.64 3.5 15.32T330-311Zm149.76-129q-16.76 0-28.26-11.74-11.5-11.73-11.5-28.5 0-16.76 11.74-28.26 11.73-11.5 28.5-11.5 16.76 0 28.26 11.74 11.5 11.73 11.5 28.5 0 16.76-11.74 28.26-11.73 11.5-28.5 11.5Zm.51 360q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.22-60Q622-140 721-239.49q99-99.48 99-241Q820-622 721-721t-240.51-99q-141.52 0-241 99Q140-622 140-480.49q0 141.52 99.49 241 99.48 99.49 241 99.49ZM480-480Z", "m330-311 213-66q14-5 24-15t15-24l66-213q3-9-3.5-15.5T629-648l-213 66q-14 5-24 15t-15 24l-66 213q-3 9 3.5 15.5T330-311Zm150-129q-17 0-28.5-11.5T440-480q0-17 11.5-28.5T480-520q17 0 28.5 11.5T520-480q0 17-11.5 28.5T480-440Zm0 360q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 31.5-156t86-127Q252-817 325-848.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 82-31.5 155T763-197.5q-54 54.5-127 86T480-80Z"], "album": ["M480-316q70 0 120-47.5T650-480q0-71-49.5-120.5T480-650q-69 0-116.5 50T316-480q0 69 47.5 116.5T480-316Zm-28.5-135.5Q440-463 440-480t11.5-28.5Q463-520 480-520t28.5 11.5Q520-497 520-480t-11.5 28.5Q497-440 480-440t-28.5-11.5ZM480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 31.5-156t86-127Q252-817 325-848.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 82-31.5 155T763-197.5q-54 54.5-127 86T480-80Zm0-60q142 0 241-99.5T820-480q0-142-99-241t-241-99q-141 0-240.5 99T140-480q0 141 99.5 240.5T480-140Zm0-340Z", "M480-316q70 0 120-47.5T650-480q0-71-49.5-120.5T480-650q-69 0-116.5 50T316-480q0 69 47.5 116.5T480-316Zm-28.5-135.5Q440-463 440-480t11.5-28.5Q463-520 480-520t28.5 11.5Q520-497 520-480t-11.5 28.5Q497-440 480-440t-28.5-11.5ZM480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 31.5-156t86-127Q252-817 325-848.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 82-31.5 155T763-197.5q-54 54.5-127 86T480-80Z"], "artist": ["M616-189q-29-29-29-76t29-76q29-29 76-29 17 0 31 4t25 12v-176q0-12.75 8.63-21.38Q765.25-560 778-560h72q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-53v235q0 47-29 76t-76 29q-47 0-76-29Zm-506 29q-12.75 0-21.37-8.63Q80-177.25 80-190v-64q0-32 17-61.5t51-44.5q75-33 133.39-46.5Q339.78-420 400-420q35 0 68.5 4.5T537-402q16 5 21 15.38t3 21.5Q559-354 550-347q-9 7-22 3-29-8-61.21-12-32.22-4-66.79-4-58 0-109 11t-119 43q-16 8-24 22.5t-8 29.5v34h372q15 0 22.5 9.32t7.5 20.5q0 11.18-7.75 20.68T511-160H110Zm182-363q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42Zm172.5-43.5Q490-592 490-631t-25.5-64.5Q439-721 400-721t-64.5 25.5Q310-670 310-631t25.5 64.5Q361-541 400-541t64.5-25.5ZM400-631Zm0 411Z", "M616-189q-29-29-29-76t29-76q29-29 76-29 17 0 31 4t25 12v-176q0-13 8.5-21.5T778-560h72q13 0 21.5 8.5T880-530q0 13-8.5 21.5T850-500h-53v235q0 47-29 76t-76 29q-47 0-76-29ZM292-523q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42ZM110-160q-13 0-21.5-8.5T80-190v-64q0-32 17-61.5t51-44.5q75-33 133.5-46.5T400-420q37 0 72 4.5t71 15.5q13 4 16.5 17t-5.5 24q-17 23-25.5 48.5T520-259q0 16 3 32.5t11 30.5q6 13 0 24.5T515-160H110Z"], "playlist": ["M267-454h301q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H267q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm0-129h301q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H267q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5ZM140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm0-60h680v-520H140v520Zm0 0v-520 520Z", "M267-454h301q13 0 21.5-8.5T598-484q0-13-8.5-21.5T568-514H267q-13 0-21.5 8.5T237-484q0 13 8.5 21.5T267-454Zm0-129h301q13 0 21.5-8.5T598-613q0-13-8.5-21.5T568-643H267q-13 0-21.5 8.5T237-613q0 13 8.5 21.5T267-583ZM140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Z"], "homePage": ["M180-120q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h600q24 0 42 18t18 42v600q0 24-18 42t-42 18H180Zm0-60h270v-600H180v600Zm330 0h270v-301H510v301Zm0-361h270v-239H510v239Z", "M180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h210q24.75 0 42.38 17.62Q450-804.75 450-780v600q0 24.75-17.62 42.37Q414.75-120 390-120H180Zm390 0q-24.75 0-42.37-17.63Q510-155.25 510-180v-241q0-24.75 17.63-42.38Q545.25-481 570-481h210q24.75 0 42.38 17.62Q840-445.75 840-421v241q0 24.75-17.62 42.37Q804.75-120 780-120H570Zm0-421q-24.75 0-42.37-17.63Q510-576.25 510-601v-179q0-24.75 17.63-42.38Q545.25-840 570-840h210q24.75 0 42.38 17.62Q840-804.75 840-780v179q0 24.75-17.62 42.37Q804.75-541 780-541H570Z"], "dock": ["M180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm0-207v147h600v-147H180Zm0-60h600v-393H180v393Zm0 60v147-147Z", "M180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm0-267h600v-393H180v393Z"], "center": ["M180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm453-60h147v-600H633v600Zm-60 0v-600H180v600h393Zm60 0h147-147Z", "M180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm393-60v-600H180v600h393Z"], "accessibility": ["M428.5-755.5Q407-777 407-807t21.5-51.5Q450-880 480-880t51.5 21.5Q553-837 553-807t-21.5 51.5Q510-734 480-734t-51.5-21.5ZM373-110v-503q-58-5-113.5-11.5T153-642q-14-3-21-14t-4-24q3-13 15-19t26-3q76 16 152 22.5t159 6.5q83 0 159-6.5T791-702q14-3 26 3t15 19q3 13-4 24t-21 14q-51 11-106.5 17.5T587-613v503q0 13-8.5 21.5T557-80q-13 0-21.5-8.5T527-110v-230h-94v230q0 13-8.5 21.5T403-80q-13 0-21.5-8.5T373-110Z", "M428.5-755.5Q407-777 407-807t21.5-51.5Q450-880 480-880t51.5 21.5Q553-837 553-807t-21.5 51.5Q510-734 480-734t-51.5-21.5ZM373-110v-503q-58-5-113.5-11.5T153-642q-14-3-21-14t-4-24q3-13 15-19t26-3q76 16 152 22.5t159 6.5q83 0 159-6.5T791-702q14-3 26 3t15 19q3 13-4 24t-21 14q-51 11-106.5 17.5T587-613v503q0 13-8.5 21.5T557-80q-13 0-21.5-8.5T527-110v-230h-94v230q0 13-8.5 21.5T403-80q-13 0-21.5-8.5T373-110Z"], "keyboard": ["M140-200q-24 0-42-18.5T80-260v-440q0-24 18-42t42-18h680q24 0 42 18t18 42v440q0 23-18 41.5T820-200H140Zm0-60h680v-440H140v440Zm190-65h300q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H330q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm-190 65v-440 440Zm114.5-323.68q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm-494 125q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Z", "M140-200q-24 0-42-18.5T80-260v-440q0-24 18-42t42-18h680q24 0 42 18t18 42v440q0 23-18 41.5T820-200H140Zm190-125h300q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H330q-12.75 0-21.37 8.68-8.63 8.67-8.63 21.5 0 12.82 8.63 21.32 8.62 8.5 21.37 8.5Zm-75.5-258.68q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm-494 125q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm124 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Zm123 0q8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5 12.82 0 21.32-8.68Z"], "storage": ["M480-120q-151 0-255.5-46.5T120-280v-400q0-66 105.5-113T480-840q149 0 254.5 47T840-680v400q0 67-104.5 113.5T480-120Zm0-488q86 0 176.5-26.5T773-694q-27-32-117.5-59T480-780q-88 0-177 26t-117 60q28 35 116 60.5T480-608Zm-1 214q42 0 84-4.5t80.5-13.5q38.5-9 73.5-22t63-29v-155q-29 16-64 29t-74 22q-39 9-80 14t-83 5q-42 0-84-5t-80.5-14q-38.5-9-73-22T180-618v155q27 16 61 29t72.5 22q38.5 9 80.5 13.5t85 4.5Zm1 214q48 0 99-8.5t93.5-22.5q42.5-14 72-31t35.5-35v-125q-28 16-63 28.5T643.5-352q-38.5 9-80 13.5T479-334q-43 0-85-4.5T313.5-352q-38.5-9-72.5-21.5T180-402v126q5 17 34 34.5t72 31q43 13.5 94 22t100 8.5Z", "M740.5-569Q840-618 840-680q0-63-99.5-111.5T480-840q-161 0-260.5 48.5T120-680q0 62 99.5 111T480-520q161 0 260.5-49ZM592-428.5q62-8.5 117.5-26.5t93-46.5Q840-530 840-570v100q0 40-37.5 68.5t-93 46.5Q654-337 592-328.5T480.5-320q-49.5 0-112-8.5t-118-27q-55.5-18.5-93-47T120-470v-100q0 39 37.5 67.5t93 47q55.5 18.5 118 27t112 8.5q49.5 0 111.5-8.5Zm0 200q62-8.5 117.5-26.5t93-46.5Q840-330 840-370v100q0 40-37.5 68.5t-93 46.5Q654-137 592-128.5T480.5-120q-49.5 0-112-8.5t-118-27q-55.5-18.5-93-47T120-270v-100q0 39 37.5 67.5t93 47q55.5 18.5 118 27t112 8.5q49.5 0 111.5-8.5Z"], "language": ["m584-197-38 98q-3 8-10.5 13.5T519-80q-16 0-25-13t-3-28l160-415q4-11 13.5-17.5T685-560h29q11 0 20.5 6.5T748-536l160 415q6 15-3 28t-25 13q-10 0-17.5-5.5T852-100l-38-97H584ZM363-401 183-222q-9 8-21 8.5t-21-8.5q-9-9-9-21t9-21l180-180q-51-53-85.5-107.5T183-660h65q16 43 43.5 85t72.5 88q46-48 85-117.5T505-740H70q-13 0-21.5-8.5T40-770q0-13 8.5-21.5T70-800h260v-50q0-13 8.5-21.5T360-880q13 0 21.5 8.5T390-850v50h260q13 0 21.5 8.5T680-770q0 13-8.5 21.5T650-740h-83q-17 78-61.5 159.5T406-443l102 104-24 63-121-125Zm242 149h188l-94-248-94 248Z", "m584-197-38 98q-3 8-10.5 13.5T519-80q-16 0-25-13t-3-28l160-415q4-11 13.5-17.5T685-560h29q11 0 20.5 6.5T748-536l160 415q6 15-3 28t-25 13q-10 0-17.5-5.5T852-100l-38-97H584ZM363-401 183-222q-9 8-21 8.5t-21-8.5q-9-9-9-21t9-21l180-180q-51-53-85.5-107.5T183-660h65q16 43 43.5 85t72.5 88q46-48 85-117.5T505-740H70q-13 0-21.5-8.5T40-770q0-13 8.5-21.5T70-800h260v-50q0-13 8.5-21.5T360-880q13 0 21.5 8.5T390-850v50h260q13 0 21.5 8.5T680-770q0 13-8.5 21.5T650-740h-83q-17 78-61.5 159.5T406-443l102 104-24 63-121-125Zm242 149h188l-94-248-94 248Z"], "info": ["M504.5-288.63q8.5-8.62 8.5-21.37v-180q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v180q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Zm-1-314.57q9.5-9.2 9.5-22.8 0-14.45-9.48-24.22-9.48-9.78-23.5-9.78t-23.52 9.78Q447-640.45 447-626q0 13.6 9.48 22.8 9.48 9.2 23.5 9.2t23.52-9.2ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.23-60Q622-140 721-239.5t99-241Q820-622 721.19-721T480-820q-141 0-240.5 98.81T140-480q0 141 99.5 240.5t241 99.5Zm-.5-340Z", "M504.5-288.63q8.5-8.62 8.5-21.37v-180q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v180q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Zm-1-314.57q9.5-9.2 9.5-22.8 0-14.45-9.48-24.22-9.48-9.78-23.5-9.78t-23.52 9.78Q447-640.45 447-626q0 13.6 9.48 22.8 9.48 9.2 23.5 9.2t23.52-9.2ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Z"], "focus": ["M180-120q-24 0-42-18t-18-42v-142q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v142h142q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180Zm600 0H638q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h142v-142q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v142q0 24-18 42t-42 18ZM120-638v-142q0-24 18-42t42-18h142q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180v142q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37Zm660 0v-142H638q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h142q24 0 42 18t18 42v142q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37ZM347.5-347.5Q293-402 293-480t54.5-132.5Q402-667 480-667t132.5 54.5Q667-558 667-480t-54.5 132.5Q558-293 480-293t-132.5-54.5Zm223-42Q607-426 607-480t-36.5-90.5Q534-607 480-607t-90.5 36.5Q353-534 353-480t36.5 90.5Q426-353 480-353t90.5-36.5ZM480-480Z", "M347.5-347.5Q293-402 293-480t54.5-132.5Q402-667 480-667t132.5 54.5Q667-558 667-480t-54.5 132.5Q558-293 480-293t-132.5-54.5ZM180-120q-24 0-42-18t-18-42v-142q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v142h142q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180Zm600 0H638q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h142v-142q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v142q0 24-18 42t-42 18ZM120-638v-142q0-24 18-42t42-18h142q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180v142q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37Zm660 0v-142H638q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h142q24 0 42 18t18 42v142q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37Z"], "goals": ["M260-429v279q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-620q0-12.75 8.63-21.38Q217.25-800 230-800h289q10.5 0 18.75 6.5T548-776l14 62h208q12.75 0 21.38 8.62Q800-696.75 800-684v310q0 12.75-8.62 21.37Q782.75-344 770-344H568q-10.5 0-18.75-6T539-367l-14-62H260Zm335 25h145v-250H535q-10.5 0-18.75-6.5T506-678l-14-62H260v251h292q10.5 0 18.75 6T581-466l14 62Zm-95-168Z", "M260-429v279q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-620q0-12.75 8.63-21.38Q217.25-800 230-800h289q10.5 0 18.75 6.5T548-776l14 62h208q12.75 0 21.38 8.62Q800-696.75 800-684v310q0 12.75-8.62 21.37Q782.75-344 770-344H568q-10.5 0-18.75-6T539-367l-14-62H260Z"], "audio": ["M435.5-128.63Q427-137.25 427-150v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v53h323q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H487v52q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-202q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h187q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm165.5-174.63Q307-385.25 307-398v-52H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h157v-54q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v166q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM457-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H457Zm144.5-173.63Q593-632.25 593-645v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v52h157q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H653v53q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-698q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z", "M435.5-128.63Q427-137.25 427-150v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v53h323q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H487v52q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-202q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h187q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm165.5-174.63Q307-385.25 307-398v-52H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h157v-54q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v166q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM457-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H457Zm144.5-173.63Q593-632.25 593-645v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v52h157q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H653v53q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-698q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z"], "check": ["m378-332 363-363q9-9 21.5-9t21.5 9q9 9 9 21.5t-9 21.5L399-267q-9 9-21 9t-21-9L175-449q-9-9-8.5-21.5T176-492q9-9 21.5-9t21.5 9l159 160Z", "m378-332 363-363q9-9 21.5-9t21.5 9q9 9 9 21.5t-9 21.5L399-267q-9 9-21 9t-21-9L175-449q-9-9-8.5-21.5T176-492q9-9 21.5-9t21.5 9l159 160Z"], "more": ["M207.86-432Q188-432 174-446.14t-14-34Q160-500 174.14-514t34-14Q228-528 242-513.86t14 34Q256-460 241.86-446t-34 14Zm272 0Q460-432 446-446.14t-14-34Q432-500 446.14-514t34-14Q500-528 514-513.86t14 34Q528-460 513.86-446t-34 14Zm272 0Q732-432 718-446.14t-14-34Q704-500 718.14-514t34-14Q772-528 786-513.86t14 34Q800-460 785.86-446t-34 14Z", "M207.86-432Q188-432 174-446.14t-14-34Q160-500 174.14-514t34-14Q228-528 242-513.86t14 34Q256-460 241.86-446t-34 14Zm272 0Q460-432 446-446.14t-14-34Q432-500 446.14-514t34-14Q500-528 514-513.86t14 34Q528-460 513.86-446t-34 14Zm272 0Q732-432 718-446.14t-14-34Q704-500 718.14-514t34-14Q772-528 786-513.86t14 34Q800-460 785.86-446t-34 14Z"], "chevronRight": ["M530-481 353-658q-9-9-8.5-21t9.5-21q9-9 21.5-9t21.5 9l198 198q5 5 7 10t2 11q0 6-2 11t-7 10L396-261q-9 9-21 8.5t-21-9.5q-9-9-9-21.5t9-21.5l176-176Z", "M530-481 353-658q-9-9-8.5-21t9.5-21q9-9 21.5-9t21.5 9l198 198q5 5 7 10t2 11q0 6-2 11t-7 10L396-261q-9 9-21 8.5t-21-9.5q-9-9-9-21.5t9-21.5l176-176Z"], "openNew": ["M180-120q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h249q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180v600h600v-249q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v249q0 24-18 42t-42 18H180Zm600-617L403-360q-9 9-21 8.5t-21-9.5q-9-9-9-21t9-21l377-377H549q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h261q12.75 0 21.38 8.62Q840-822.75 840-810v261q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-188Z", "M180-120q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h249q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H180v600h600v-249q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v249q0 24-18 42t-42 18H180Zm600-617L403-360q-9 9-21 8.5t-21-9.5q-9-9-9-21t9-21l377-377H549q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h261q12.75 0 21.38 8.62Q840-822.75 840-810v261q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-188Z"], "clock": ["M513-492v-171q0-13-8.5-21.5T483-693q-13 0-21.5 8.5T453-663v183q0 6 2 11t6 10l144 149q9 10 22.5 9.5T650-310q9-9 9-22t-9-22L513-492ZM480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-82 31.5-155t86-127.5Q252-817 325-848.5T480-880q82 0 155 31.5t127.5 86Q817-708 848.5-635T880-480q0 82-31.5 155t-86 127.5Q708-143 635-111.5T480-80Zm0-400Zm0 340q140 0 240-100t100-240q0-140-100-240T480-820q-140 0-240 100T140-480q0 140 100 240t240 100Z", "M513-492v-171q0-13-8.5-21.5T483-693q-13 0-21.5 8.5T453-663v183q0 6 2 11t6 10l144 149q9 10 22.5 9.5T650-310q9-9 9-22t-9-22L513-492ZM480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-82 31.5-155t86-127.5Q252-817 325-848.5T480-880q82 0 155 31.5t127.5 86Q817-708 848.5-635T880-480q0 82-31.5 155t-86 127.5Q708-143 635-111.5T480-80Z"], "general": ["M435.5-128.63Q427-137.25 427-150v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v53h323q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H487v52q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-202q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h187q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm165.5-174.63Q307-385.25 307-398v-52H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h157v-54q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v166q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM457-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H457Zm144.5-173.63Q593-632.25 593-645v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v52h157q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H653v53q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-698q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z", "M435.5-128.63Q427-137.25 427-150v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v53h323q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H487v52q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-202q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h187q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm165.5-174.63Q307-385.25 307-398v-52H150q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h157v-54q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v166q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM457-450q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H457Zm144.5-173.63Q593-632.25 593-645v-165q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v52h157q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H653v53q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM150-698q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h353q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Z"], "appearance": ["M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM500-140q137-10 228.5-106T820-480q0-138-91.5-234T500-820v680Z", "M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM500-140q137-10 228.5-106T820-480q0-138-91.5-234T500-820v680Z"], "presets": ["m152-145-23-7q-32-14-43.5-48t6.5-67l60-136v258Zm186 78q-34 0-58-24t-24-58v-207l92 262q2 8 6 14t10 13h-26Zm188-24q-21 9-44-4t-33-36L258-650q-10-23 2-45t37-32l318-115q23-8 45 4t32 36l191 513q7 25-3 49t-35 33L526-91Zm-61-504q9-9 9-21t-9-21q-9-9-21-9t-21 9q-9 9-9 21t9 21q9 9 21 9t21-9Zm42 446 318-116-191-519-318 115 191 520ZM316-669l318-115-318 115Z", "m152-145-23-7q-32-14-43.5-48t6.5-67l60-136v258Zm186 78q-34 0-58-24t-24-58v-207l92 262q2 8 6 14t10 13h-26Zm188-24q-21 9-44-4t-33-36L258-650q-10-23 2-45t37-32l318-115q23-8 45 4t32 36l191 513q7 25-3 49t-35 33L526-91Zm-61-504q9-9 9-21t-9-21q-9-9-21-9t-21 9q-9 9-9 21t9 21q9 9 21 9t21-9Z"], "queueAuto": ["M150-330q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h246q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-165q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-165q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm536 522q-4 3-8 3.5t-8-1.5q-4-2-6-5.6-2-3.6-2-8.4v-262q0-4.8 2-8.4 2-3.6 6-5.6 4-2 8-1.5t8 3.5l178 131q3.33 2 4.67 5 1.33 3 1.33 7t-1.33 7q-1.34 3-4.67 5L686-138Z", "M150-330q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h246q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-165q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm0-165q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h413q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H150Zm536 522q-4 3-8 3.5t-8-1.5q-4-2-6-5.6-2-3.6-2-8.4v-262q0-4.8 2-8.4 2-3.6 6-5.6 4-2 8-1.5t8 3.5l178 131q3.33 2 4.67 5 1.33 3 1.33 7t-1.33 7q-1.34 3-4.67 5L686-138Z"], "warning": ["M92-120q-9 0-15.5-4T66-135q-4-7-4.5-14.5T66-165l388-670q5-8 11.5-11.5T480-850q8 0 14.5 3.5T506-835l388 670q5 8 4.5 15.5T894-135q-4 7-10.5 11t-15.5 4H92Zm52-60h672L480-760 144-180Zm361.5-65.5Q514-254 514-267t-8.5-21.5Q497-297 484-297t-21.5 8.5Q454-280 454-267t8.5 21.5Q471-237 484-237t21.5-8.5Zm0-111Q514-365 514-378v-164q0-13-8.5-21.5T484-572q-13 0-21.5 8.5T454-542v164q0 13 8.5 21.5T484-348q13 0 21.5-8.5ZM480-470Z", "M92-120q-9 0-15.5-4T66-135q-4-7-4.5-14.5T66-165l388-670q5-8 11.5-11.5T480-850q8 0 14.5 3.5T506-835l388 670q5 8 4.5 15.5T894-135q-4 7-10.5 11t-15.5 4H92Zm413.5-125.5Q514-254 514-267t-8.5-21.5Q497-297 484-297t-21.5 8.5Q454-280 454-267t8.5 21.5Q471-237 484-237t21.5-8.5Zm0-111Q514-365 514-378v-164q0-13-8.5-21.5T484-572q-13 0-21.5 8.5T454-542v164q0 13 8.5 21.5T484-348q13 0 21.5-8.5Z"], "error": ["M503.5-289.48q9.5-9.48 9.5-23.5t-9.48-23.52q-9.48-9.5-23.5-9.5t-23.52 9.48q-9.5 9.48-9.5 23.5t9.48 23.52q9.48 9.5 23.5 9.5t23.52-9.48Zm1-152.15q8.5-8.62 8.5-21.37v-193q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v193q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.23-60Q622-140 721-239.5t99-241Q820-622 721.19-721T480-820q-141 0-240.5 98.81T140-480q0 141 99.5 240.5t241 99.5Zm-.5-340Z", "M503.5-289.48q9.5-9.48 9.5-23.5t-9.48-23.52q-9.48-9.5-23.5-9.5t-23.52 9.48q-9.5 9.48-9.5 23.5t9.48 23.52q9.48 9.5 23.5 9.5t23.52-9.48Zm1-152.15q8.5-8.62 8.5-21.37v-193q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v193q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63ZM480.27-80q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Z"], "refresh": ["M480-160q-133 0-226.5-93.5T160-480q0-133 93.5-226.5T480-800q85 0 149 34.5T740-671v-99q0-13 8.5-21.5T770-800q13 0 21.5 8.5T800-770v194q0 13-8.5 21.5T770-546H576q-13 0-21.5-8.5T546-576q0-13 8.5-21.5T576-606h138q-38-60-97-97t-137-37q-109 0-184.5 75.5T220-480q0 109 75.5 184.5T480-220q75 0 140-39.5T717-366q5-11 16.5-16.5t22.5-.5q12 5 16 16.5t-1 23.5q-39 84-117.5 133.5T480-160Z", "M480-160q-133 0-226.5-93.5T160-480q0-133 93.5-226.5T480-800q85 0 149 34.5T740-671v-99q0-13 8.5-21.5T770-800q13 0 21.5 8.5T800-770v194q0 13-8.5 21.5T770-546H576q-13 0-21.5-8.5T546-576q0-13 8.5-21.5T576-606h138q-38-60-97-97t-137-37q-109 0-184.5 75.5T220-480q0 109 75.5 184.5T480-220q75 0 140-39.5T717-366q5-11 16.5-16.5t22.5-.5q12 5 16 16.5t-1 23.5q-39 84-117.5 133.5T480-160Z"], "delete": ["M261-120q-24.75 0-42.37-17.63Q201-155.25 201-180v-570h-11q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h158q0-13 8.63-21.5 8.62-8.5 21.37-8.5h204q12.75 0 21.38 8.62Q612-822.75 612-810h158q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-11v570q0 24.75-17.62 42.37Q723.75-120 699-120H261Zm438-630H261v570h438v-570ZM418.5-274.63q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Zm166 0q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63ZM261-750v570-570Z", "M261-120q-24.75 0-42.37-17.63Q201-155.25 201-180v-570h-11q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h158q0-13 8.63-21.5 8.62-8.5 21.37-8.5h204q12.75 0 21.38 8.62Q612-822.75 612-810h158q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-11v570q0 24.75-17.62 42.37Q723.75-120 699-120H261Zm157.5-154.63q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Zm166 0q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Z"], "copy": ["M300-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h440q24 0 42 18t18 42v560q0 24-18 42t-42 18H300Zm0-60h440v-560H300v560ZM180-80q-24 0-42-18t-18-42v-590q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v590h470q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32Q662.75-80 650-80H180Zm120-180v-560 560Z", "M300-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h440q24 0 42 18t18 42v560q0 24-18 42t-42 18H300ZM180-80q-24 0-42-18t-18-42v-590q0-13 8.5-21.5T150-760q13 0 21.5 8.5T180-730v590h470q13 0 21.5 8.5T680-110q0 13-8.5 21.5T650-80H180Z"], "explicit": ["M426-340v-106h137q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H426v-107h137q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H396q-12.75 0-21.37 8.62Q366-655.75 366-643v333q0 12.75 8.63 21.37Q383.25-280 396-280h167q12.75 0 21.38-8.68 8.62-8.67 8.62-21.5 0-12.82-8.62-21.32-8.63-8.5-21.38-8.5H426ZM180-120q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h600q24 0 42 18t18 42v600q0 24-18 42t-42 18H180Zm0-60h600v-600H180v600Zm0-600v600-600Z", "M426-340v-106h137q13 0 21.5-8.5T593-476q0-13-8.5-21.5T563-506H426v-107h137q13 0 21.5-8.5T593-643q0-13-8.5-21.5T563-673H396q-13 0-21.5 8.5T366-643v333q0 13 8.5 21.5T396-280h167q13 0 21.5-8.5T593-310q0-13-8.5-21.5T563-340H426ZM180-120q-24 0-42-18t-18-42v-600q0-24 18-42t42-18h600q24 0 42 18t18 42v600q0 24-18 42t-42 18H180Z"], "verified": ["m437-433-73-76q-9-10-22-10t-23 9q-10 10-10 23t10 23l97 96q9 9 21 9t21-9l183-182q9-9 9-22t-10-22q-9-8-21.5-7.5T598-593L437-433ZM332-84l-62-106-124-25q-11-2-18.5-12t-5.5-21l14-120-79-92q-8-8-8-20t8-20l79-91-14-120q-2-11 5.5-21t18.5-12l124-25 62-107q6-10 17-14t22 1l109 51 109-51q11-5 22-1.5t17 13.5l63 108 123 25q11 2 18.5 12t5.5 21l-14 120 79 91q8 8 8 20t-8 20l-79 92 14 120q2 11-5.5 21T814-215l-123 25-63 107q-6 10-17 13.5T589-71l-109-51-109 51q-11 5-22 1t-17-14Zm41-55 107-45 110 45 67-100 117-30-12-119 81-92-81-94 12-119-117-28-69-100-108 45-110-45-67 100-117 28 12 119-81 94 81 92-12 121 117 28 70 100Zm107-341Z", "m437-433-73-76q-9-10-22-10t-23 9q-10 10-10 23t10 23l97 96q9 9 21 9t21-9l183-182q9-9 9-22t-10-22q-9-8-21.5-7.5T598-593L437-433ZM332-84l-62-106-124-25q-11-2-18.5-12t-5.5-21l14-120-79-92q-8-8-8-20t8-20l79-91-14-120q-2-11 5.5-21t18.5-12l124-25 62-107q6-10 17-14t22 1l109 51 109-51q11-5 22-1.5t17 13.5l63 108 123 25q11 2 18.5 12t5.5 21l-14 120 79 91q8 8 8 20t-8 20l-79 92 14 120q2 11-5.5 21T814-215l-123 25-63 107q-6 10-17 13.5T589-71l-109-51-109 51q-11 5-22 1t-17-14Z"], "person": ["M372-523q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42ZM160-220v-34q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5T731-360q31 14 50 41t19 65v34q0 25-17.5 42.5T740-160H220q-25 0-42.5-17.5T160-220Zm60 0h520v-34q0-16-9.5-30.5T707-306q-64-31-117-42.5T480-360q-57 0-111 11.5T252-306q-14 7-23 21.5t-9 30.5v34Zm324.5-346.5Q570-592 570-631t-25.5-64.5Q519-721 480-721t-64.5 25.5Q390-670 390-631t25.5 64.5Q441-541 480-541t64.5-25.5ZM480-631Zm0 411Z", "M372-523q-42-42-42-108t42-108q42-42 108-42t108 42q42 42 42 108t-42 108q-42 42-108 42t-108-42ZM160-220v-34q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5T731-360q31 14 50 41t19 65v34q0 25-17.5 42.5T740-160H220q-25 0-42.5-17.5T160-220Z"], "miniplayer": ["M140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm0-60h680v-520H140v520Zm0 0v-520 520Zm336-45h275q12.75 0 21.38-8.63Q781-282.25 781-295v-197q0-12.75-8.62-21.38Q763.75-522 751-522H476q-12.75 0-21.37 8.62Q446-504.75 446-492v197q0 12.75 8.63 21.37Q463.25-265 476-265Zm30-60v-137h215v137H506Z", "M140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm336-105h275q13 0 21.5-8.5T781-295v-197q0-13-8.5-21.5T751-522H476q-13 0-21.5 8.5T446-492v197q0 13 8.5 21.5T476-265Zm138-129Z"], "undo": ["M289-200q-13 0-21.5-8.5T259-230q0-13 8.5-21.5T289-260h280q70 0 120.5-46.5T740-422q0-69-50.5-115.5T569-584H274l93 93q9 9 9 21t-9 21q-9 9-21 9t-21-9L181-593q-5-5-7-10t-2-11q0-6 2-11t7-10l144-144q9-9 21-9t21 9q9 9 9 21t-9 21l-93 93h294q95 0 163.5 64T800-422q0 94-68.5 158T568-200H289Z", "M289-200q-13 0-21.5-8.5T259-230q0-13 8.5-21.5T289-260h280q70 0 120.5-46.5T740-422q0-69-50.5-115.5T569-584H274l93 93q9 9 9 21t-9 21q-9 9-21 9t-21-9L181-593q-5-5-7-10t-2-11q0-6 2-11t7-10l144-144q9-9 21-9t21 9q9 9 9 21t-9 21l-93 93h294q95 0 163.5 64T800-422q0 94-68.5 158T568-200H289Z"], "insights": ["M400.06-300Q508-300 584.5-376.13 661-452.25 661-561q0-107.92-76.5-183.46T400.06-820q-107.94 0-183.5 75.54T141-561q0 108.75 75.56 184.87Q292.12-300 400.06-300ZM379.5-456.63Q371-465.25 371-478v-207q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v207q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm-145 0Q226-465.25 226-478v-124q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v124q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm290 0Q516-465.25 516-478v-83q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v83q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM400-240q-133 0-226-93.5T81-560.7q0-133.71 92.8-226.5Q266.59-880 400.3-880q133.7 0 227.2 93T721-561q0 58.51-19.5 110.76Q682-398 647-356l212 212q9 9 8.5 21t-8.75 21q-8.25 9-21 9T816-102L605-314q-42 35-94.24 54.5Q458.51-240 400-240Z", "M400.06-300Q508-300 584.5-376.13 661-452.25 661-561q0-107.92-76.5-183.46T400.06-820q-107.94 0-183.5 75.54T141-561q0 108.75 75.56 184.87Q292.12-300 400.06-300ZM379.5-456.63Q371-465.25 371-478v-207q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v207q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm-145 0Q226-465.25 226-478v-124q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v124q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Zm290 0Q516-465.25 516-478v-83q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v83q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63ZM400-240q-133 0-226-93.5T81-560.7q0-133.71 92.8-226.5Q266.59-880 400.3-880q133.7 0 227.2 93T721-561q0 58.51-19.5 110.76Q682-398 647-356l212 212q9 9 8.5 21t-8.75 21q-8.25 9-21 9T816-102L605-314q-42 35-94.24 54.5Q458.51-240 400-240Z"], "calendar": ["M180-80q-24 0-42-18t-18-42v-620q0-24 18-42t42-18h65v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q310-861.6 310-848v28h340v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q715-861.6 715-848v28h65q24 0 42 18t18 42v620q0 24-18 42t-42 18H180Zm0-60h600v-430H180v430Zm0-490h600v-130H180v130Zm0 0v-130 130Zm300 230q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-188.5-11.5Q280-423 280-440t11.5-28.5Q303-480 320-480t28.5 11.5Q360-457 360-440t-11.5 28.5Q337-400 320-400t-28.5-11.5ZM640-400q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-188.5-11.5Q280-263 280-280t11.5-28.5Q303-320 320-320t28.5 11.5Q360-297 360-280t-11.5 28.5Q337-240 320-240t-28.5-11.5ZM640-240q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z", "M180-80q-24 0-42-18t-18-42v-620q0-24 18-42t42-18h65v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q310-861.6 310-848v28h340v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q715-861.6 715-848v28h65q24 0 42 18t18 42v620q0 24-18 42t-42 18H180Zm0-60h600v-430H180v430Zm300-260q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-188.5-11.5Q280-423 280-440t11.5-28.5Q303-480 320-480t28.5 11.5Q360-457 360-440t-11.5 28.5Q337-400 320-400t-28.5-11.5ZM640-400q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-188.5-11.5Q280-263 280-280t11.5-28.5Q303-320 320-320t28.5 11.5Q360-297 360-280t-11.5 28.5Q337-240 320-240t-28.5-11.5ZM640-240q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z"], "swap": ["m194-323 100 100q9 9 9 21t-9 21q-9 9-21 9t-21-9L101-332q-5-5-7-10t-2-11q0-6 2-11t7-10l151-151q9-9 21-9t21 9q9 9 9 21t-9 21L194-383h286q13 0 21.5 8.5T510-353q0 13-8.5 21.5T480-323H194Zm572-254H480q-13 0-21.5-8.5T450-607q0-13 8.5-21.5T480-637h286L666-737q-9-9-9-21t9-21q9-9 21-9t21 9l151 151q5 5 7 10t2 11q0 6-2 11t-7 10L708-435q-9 9-21 9t-21-9q-9-9-9-21t9-21l100-100Z", "m194-323 100 100q9 9 9 21t-9 21q-9 9-21 9t-21-9L101-332q-5-5-7-10t-2-11q0-6 2-11t7-10l151-151q9-9 21-9t21 9q9 9 9 21t-9 21L194-383h286q13 0 21.5 8.5T510-353q0 13-8.5 21.5T480-323H194Zm572-254H480q-13 0-21.5-8.5T450-607q0-13 8.5-21.5T480-637h286L666-737q-9-9-9-21t9-21q9-9 21-9t21 9l151 151q5 5 7 10t2 11q0 6-2 11t-7 10L708-435q-9 9-21 9t-21-9q-9-9-9-21t9-21l100-100Z"], "leftClose": ["M663-380v-200q0-9.92-9.5-13.46Q644-597 637-590l-89 89q-9 9-9 21t9 21l89 89q7 7 16.5 3.46T663-380ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm147-60v-600H180v600h147Zm60 0h393v-600H387v600Zm-60 0H180h147Z", "M663-380v-200q0-9.92-9.5-13.46Q644-597 637-590l-89 89q-9 9-9 21t9 21l89 89q7 7 16.5 3.46T663-380ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm207-60h393v-600H387v600Z"], "leftOpen": ["M527-580v200q0 9.92 9.5 13.46Q546-363 553-370l89-89q9-9 9-21t-9-21l-89-89q-7-7-16.5-3.46T527-580ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm147-60v-600H180v600h147Zm60 0h393v-600H387v600Zm-60 0H180h147Z", "M527-580v200q0 9.92 9.5 13.46Q546-363 553-370l89-89q9-9 9-21t-9-21l-89-89q-7-7-16.5-3.46T527-580ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm207-60h393v-600H387v600Z"], "rightClose": ["M297-380q0 9.92 9.5 13.46Q316-363 323-370l89-89q9-9 9-21t-9-21l-89-89q-7-7-16.5-3.46T297-580v200ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm453-60h147v-600H633v600Zm-60 0v-600H180v600h393Zm60 0h147-147Z", "M297-380q0 9.92 9.5 13.46Q316-363 323-370l89-89q9-9 9-21t-9-21l-89-89q-7-7-16.5-3.46T297-580v200ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm393-60v-600H180v600h393Z"], "rightOpen": ["M433-380v-200q0-9.92-9.5-13.46Q414-597 407-590l-89 89q-9 9-9 21t9 21l89 89q7 7 16.5 3.46T433-380ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm453-60h147v-600H633v600Zm-60 0v-600H180v600h393Zm60 0h147-147Z", "M433-380v-200q0-9.92-9.5-13.46Q414-597 407-590l-89 89q-9 9-9 21t9 21l89 89q7 7 16.5 3.46T433-380ZM180-120q-24.75 0-42.37-17.63Q120-155.25 120-180v-600q0-24.75 17.63-42.38Q155.25-840 180-840h600q24.75 0 42.38 17.62Q840-804.75 840-780v600q0 24.75-17.62 42.37Q804.75-120 780-120H180Zm393-60v-600H180v600h393Z"], "drag": ["M349.91-160q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Zm260 0q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Zm-260-250q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Zm260 0q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Zm-260-250q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Zm260 0q-28.91 0-49.41-20.59-20.5-20.59-20.5-49.5t20.59-49.41q20.59-20.5 49.5-20.5t49.41 20.59q20.5 20.59 20.5 49.5t-20.59 49.41q-20.59 20.5-49.5 20.5Z", "M358.41-160Q326-160 303-183.29t-23-56Q280-272 303.23-295t55.86-23q31.91 0 55.41 23.29 23.5 23.29 23.5 56T414.41-183q-23.59 23-56 23Zm241 0Q567-160 544-183.29t-23-56Q521-272 544.23-295t55.86-23q31.91 0 55.41 23.29 23.5 23.29 23.5 56T655.41-183q-23.59 23-56 23Zm-241-241Q326-401 303-423.09t-23-57q0-32.62 23.23-55.77Q326.46-559 359.09-559q31.91 0 55.41 23.23 23.5 23.23 23.5 55.86Q438-445 414.41-423t-56 22Zm241 0Q567-401 544-423.09t-23-57q0-32.62 23.23-55.77Q567.46-559 600.09-559q31.91 0 55.41 23.23 23.5 23.23 23.5 55.86Q679-445 655.41-423t-56 22Zm-241-241Q326-642 303-665.29t-23-56Q280-754 303.23-777t55.86-23q31.91 0 55.41 23.29 23.5 23.29 23.5 56T414.41-665q-23.59 23-56 23Zm241 0Q567-642 544-665.29t-23-56Q521-754 544.23-777t55.86-23q31.91 0 55.41 23.29 23.5 23.29 23.5 56T655.41-665q-23.59 23-56 23Z"] };

  // src/icons/index.ts
  var NS = "http://www.w3.org/2000/svg";
  function icon(name, opts = {}) {
    const size = opts.size ?? 24;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 -960 960 960");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("class", "ob-icon");
    svg.setAttribute("data-icon", name);
    if (opts.label) {
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", opts.label);
    } else svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("fill", "currentColor");
    svg.append(path);
    setIconPath(svg, name, !!opts.fill);
    return svg;
  }
  function setIcon(svg, name, fill = false) {
    const key = `${name}:${fill ? 1 : 0}`;
    if (svg.getAttribute("data-key") === key) return;
    svg.setAttribute("data-icon", name);
    setIconPath(svg, name, fill);
  }
  function setIconPath(svg, name, fill) {
    const entry = ICON_PATHS[name];
    const d = entry ? fill ? entry[1] : entry[0] : "";
    svg.setAttribute("data-key", `${name}:${fill ? 1 : 0}`);
    const p = svg.firstElementChild;
    p.setAttribute("d", d);
  }

  // src/core/format.ts
  function formatClock(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1e3));
    const hh = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    const s = total % 60;
    return hh > 0 ? `${hh}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  }
  function formatDuration(ms, locale2) {
    const totalMin = Math.round(Math.max(0, ms) / 6e4);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    const unit = (v, u) => new Intl.NumberFormat(locale2, { style: "unit", unit: u, unitDisplay: "short" }).format(v);
    if (hh === 0) return unit(mm, "minute");
    if (mm === 0) return unit(hh, "hour");
    return `${unit(hh, "hour")} ${unit(mm, "minute")}`;
  }
  function formatPercent(ratio, locale2) {
    if (!Number.isFinite(ratio)) return "—";
    return new Intl.NumberFormat(locale2, { style: "percent", maximumFractionDigits: 0 }).format(ratio);
  }
  function formatDate(ts, locale2, opts = { dateStyle: "medium" }) {
    return new Intl.DateTimeFormat(locale2, opts).format(new Date(ts));
  }
  function formatRelative(ts, now, locale2) {
    const rtf = new Intl.RelativeTimeFormat(locale2, { numeric: "auto" });
    const diff = ts - now;
    const abs = Math.abs(diff);
    const table = [
      [6e4, "second"],
      [36e5, "minute"],
      [864e5, "hour"],
      [6048e5, "day"],
      [26298e5, "week"],
      [315576e5, "month"],
      [Infinity, "year"]
    ];
    const div = { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 26298e5, year: 315576e5 };
    for (const [limit, unit] of table) {
      if (abs < limit) return rtf.format(Math.round(diff / div[unit]), unit);
    }
    return rtf.format(Math.round(diff / div.year), "year");
  }

  // src/playback/focusMode.ts
  var FocusMode = class {
    active = false;
    phase = "focus";
    paused = false;
    phaseStart = 0;
    pausedAt = 0;
    pausedTotal = 0;
    cycles = 0;
    bar = null;
    ring = null;
    timeEl = null;
    phaseEl = null;
    pauseBtn = null;
    tick = null;
    store;
    platform;
    onKey = (e) => {
      if (e.key === "Escape") this.set(false);
    };
    constructor(store = null, platform = null) {
      this.store = store;
      this.platform = platform;
    }
    get isActive() {
      return this.active;
    }
    toggle() {
      return this.set(!this.active);
    }
    set(on) {
      if (this.active === on) return on;
      this.active = on;
      if (typeof document === "undefined") return on;
      const root = document.documentElement;
      root.classList.toggle("ob-focus-mode", on);
      root.classList.remove("ob-focus-break");
      if (on) this.start();
      else this.stop();
      return on;
    }
    cfg() {
      const c = this.store?.get();
      return {
        timer: c?.focusTimer ?? "free",
        focusMs: (c?.focusLength ?? 25) * 6e4,
        breakMs: (c?.focusBreak ?? 5) * 6e4
      };
    }
    elapsed(now = Date.now()) {
      const end = this.paused ? this.pausedAt : now;
      return Math.max(0, end - this.phaseStart - this.pausedTotal);
    }
    start() {
      this.phase = "focus";
      this.paused = false;
      this.pausedTotal = 0;
      this.cycles = 0;
      this.phaseStart = Date.now();
      this.mountBar();
      document.addEventListener("keydown", this.onKey);
      this.tick = setInterval(() => this.update(), 1e3);
      this.update();
    }
    stop() {
      if (this.tick) clearInterval(this.tick);
      this.tick = null;
      document.removeEventListener("keydown", this.onKey);
      this.bar?.remove();
      this.bar = this.ring = this.timeEl = this.phaseEl = null;
      this.pauseBtn = null;
    }
    nextPhase() {
      this.phase = this.phase === "focus" ? "break" : "focus";
      if (this.phase === "break") this.cycles++;
      this.phaseStart = Date.now();
      this.pausedTotal = 0;
      this.paused = false;
      document.documentElement.classList.toggle("ob-focus-break", this.phase === "break");
      this.platform?.notify(this.phase === "break" ? t("focus_break_notify") : t("focus_back_notify"));
      this.update();
    }
    update() {
      if (!this.bar) return;
      const { timer, focusMs, breakMs } = this.cfg();
      const el = this.elapsed();
      const total = timer === "free" ? 0 : this.phase === "focus" ? focusMs : breakMs;
      if (total > 0 && el >= total && !this.paused) {
        if (timer === "custom" && this.phase === "focus") {
          this.platform?.notify(t("focus_done_notify"));
          this.set(false);
          return;
        }
        this.nextPhase();
        return;
      }
      const shown = total > 0 ? total - el : el;
      if (this.timeEl) setText(this.timeEl, formatClock(shown));
      if (this.phaseEl) setText(this.phaseEl, `${this.phase === "focus" ? t("focus_phase_focus") : t("focus_phase_break")}${this.cycles ? ` · ${this.cycles}` : ""}`);
      this.ring?.style.setProperty("--p", `${total > 0 ? Math.min(100, el / total * 100) : 100}%`);
      this.bar.classList.toggle("is-break", this.phase === "break");
      this.bar.classList.toggle("is-paused", this.paused);
    }
    mountBar() {
      this.bar?.remove();
      this.ring = h("div", { class: "ob-focus-ring" });
      this.timeEl = h("span", { class: "ob-focus-clock" }, "0:00");
      this.phaseEl = h("span", { class: "ob-focus-phase" }, "");
      const mk = (name, label, fn) => h("button", { type: "button", class: "ob-focus-btn", title: label, "aria-label": label, onClick: fn }, icon(name, { size: 20 }));
      this.pauseBtn = mk("pause", t("focus_pause"), () => {
        if (this.paused) {
          this.pausedTotal += Date.now() - this.pausedAt;
          this.paused = false;
        } else {
          this.paused = true;
          this.pausedAt = Date.now();
        }
        if (this.pauseBtn) {
          this.pauseBtn.title = this.paused ? t("focus_resume") : t("focus_pause");
          this.pauseBtn.replaceChildren(icon(this.paused ? "play" : "pause", { size: 20 }));
        }
        this.update();
      });
      const timed = this.cfg().timer !== "free";
      this.bar = h(
        "div",
        { class: "ob-focus-bar", role: "status", "aria-live": "off" },
        this.ring,
        h("div", { class: "ob-focus-text" }, this.timeEl, this.phaseEl),
        this.pauseBtn,
        timed ? mk("next", t("focus_skip"), () => this.nextPhase()) : null,
        mk("close", t("focus_exit"), () => this.set(false))
      );
      document.body.append(this.bar);
    }
    dispose() {
      this.set(false);
    }
  };

  // src/navigation/chrome.ts
  var ChromeController = class {
    scope = new Scope("chrome");
    platform;
    layout;
    actions;
    barEl = null;
    libBarEl = null;
    constructor(platform, layout, actions) {
      this.platform = platform;
      this.layout = layout;
      this.actions = actions;
    }
    init() {
      this.mountControls();
      this.scope.add(this.platform.events.on("route", () => {
        if (this.actions.activeWorkspace()) this.actions.closeWorkspace();
      }));
      if (typeof window !== "undefined") {
        this.scope.on(window, "popstate", () => {
          if (this.actions.activeWorkspace()) this.actions.closeWorkspace();
        });
      }
      const dismissOnSearch = (e) => {
        if (!this.actions.activeWorkspace()) return;
        const target = e.target;
        if (target?.matches?.('[data-testid="search-input"], form[role="search"] input, .Root__globalNav input')) {
          this.actions.closeWorkspace();
        }
      };
      this.scope.on(document, "input", dismissOnSearch, true);
      this.scope.on(document, "focusin", dismissOnSearch, true);
      const dismissOnNav = (e) => {
        if (!this.actions.activeWorkspace()) return;
        const target = e.target;
        if (!target) return;
        if (target.closest(".ob-workspace") || target.closest(".ob-chrome-actions") || target.closest(".ob-backdrop") || target.closest(".ob-menu") || target.closest(".ob-lib-shortcuts")) return;
        const inNav = !!target.closest(".Root__globalNav") && !!target.closest("button, a, [role='button'], input");
        const inLib = !!target.closest(".Root__nav-bar") && !!target.closest("a, button, [role='listitem'], [role='button'], .main-yourLibraryX-listItem");
        if (inNav || inLib) {
          this.actions.closeWorkspace();
        }
      };
      this.scope.on(document, "pointerdown", dismissOnNav, true);
      this.scope.on(document, "click", dismissOnNav, true);
      const syncFs = () => document.documentElement.classList.toggle("ob-fullscreen", !!document.fullscreenElement);
      this.scope.on(document, "fullscreenchange", syncFs);
      syncFs();
      if (!this.barEl || !this.libBarEl) {
        let tries = 0;
        const stop = this.scope.interval(() => {
          this.mountControls();
          tries++;
          if (this.barEl && this.libBarEl || tries >= 25) stop();
        }, 350);
      }
    }
    mountControls() {
      if (typeof document === "undefined") return;
      if (!this.barEl || !this.barEl.isConnected) {
        const target = q("topbarRight");
        if (target) {
          this.barEl?.remove();
          const mk = (ic, label, fn, cls = "") => h("button", { type: "button", class: `ob-chrome-btn ${cls}`.trim(), title: label, "aria-label": label, onClick: fn }, icon(ic, { size: 20 }));
          this.barEl = h(
            "div",
            { class: "ob-chrome-actions", role: "toolbar", "aria-label": t("app_name") },
            mk("leftClose", t("layout_left_collapse"), () => this.layout.cycleLeft()),
            mk("rightClose", t("layout_right_collapse"), () => this.layout.toggleRight()),
            mk("palette", t("nav_palette"), () => this.actions.openPalette()),
            mk("cinematic", t("nav_cinematic"), () => this.actions.openCinematic()),
            mk("settings", t("nav_settings"), () => this.actions.activeWorkspace() === "settings" ? this.actions.closeWorkspace() : this.actions.openWorkspace("settings"), "ob-settings-trigger")
          );
          target.prepend(this.barEl);
        }
      }
      if (!this.libBarEl || !this.libBarEl.isConnected) {
        const lib = q("leftSidebar");
        const container = lib?.querySelector(".main-yourLibraryX-libraryContainer") ?? lib;
        if (container) {
          this.libBarEl?.remove();
          const chip = (ic, label, fn) => h("button", { type: "button", class: "ob-lib-chip is-icon", title: label, "aria-label": label, onClick: fn }, icon(ic, { size: 20 }));
          this.libBarEl = h(
            "div",
            { class: "ob-lib-shortcuts", role: "navigation", "aria-label": t("app_name") },
            chip("history", t("nav_history"), () => this.actions.openWorkspace("history")),
            chip("smartShuffle", t("dock_smart_shuffle"), () => this.actions.openShufflePreview())
          );
          container.prepend(this.libBarEl);
        }
      }
    }
    refreshLabels() {
      this.barEl?.remove();
      this.barEl = null;
      this.libBarEl?.remove();
      this.libBarEl = null;
      this.mountControls();
    }
    dispose() {
      this.barEl?.remove();
      this.libBarEl?.remove();
      this.barEl = null;
      this.libBarEl = null;
      this.scope.dispose();
    }
  };

  // src/navigation/libTabs.ts
  var CHIP = ".legacy-chip, [class*='legacy-chip']";
  var LibraryTabs = class {
    scope = new Scope("lib-tabs");
    bar = null;
    strip = null;
    raf = 0;
    sig = "";
    observed = /* @__PURE__ */ new WeakSet();
    init() {
      if (typeof document === "undefined") return;
      this.mount();
      this.scope.interval(() => {
        if (!this.bar || !this.bar.isConnected || !this.strip?.isConnected) this.mount();
      }, 1500);
    }
    options() {
      const root = q("leftSidebar");
      if (!root) return [];
      return [...root.querySelectorAll("[role='option']")].filter((o) => o.querySelector(CHIP));
    }
    mount() {
      const opts = this.options();
      if (!opts.length) return false;
      const holder = opts[0].parentElement?.parentElement ?? opts[0].parentElement;
      const host = holder?.parentElement;
      if (!holder || !host) return false;
      this.strip = holder;
      holder.classList.add("ob-native-chips");
      if (!this.bar || !this.bar.isConnected) {
        this.bar = h("div", { class: "ob-lib-tabs", role: "tablist", "aria-label": t("library_tabs") });
        host.insertBefore(this.bar, holder);
      }
      this.sync(true);
      if (!this.observed.has(holder)) this.scope.observe(holder, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-checked", "aria-pressed", "class"] }, () => this.schedule());
      this.observed.add(holder);
      return true;
    }
    schedule() {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.sync(false);
      });
    }
    labelOf(o) {
      return (o.textContent || "").trim();
    }
    checkedOf(o) {
      const c = o.querySelector(CHIP);
      return c?.getAttribute("aria-checked") === "true" || c?.getAttribute("aria-pressed") === "true" || /selected|checked/i.test(c?.className ?? "");
    }
    /** Full label set, remembered while no chip is active (Spotify hides the other chips once one is selected). */
    known = (() => {
      try {
        const v = JSON.parse(localStorage.getItem("obsidian:lib-tabs") || "[]");
        return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 12) : [];
      } catch {
        return [];
      }
    })();
    select(label) {
      const find = () => this.options().find((o) => this.labelOf(o) === label);
      const active = this.options().find((o) => this.checkedOf(o));
      const target = find();
      if (active && this.labelOf(active) === label) return;
      if (active) active.querySelector(CHIP)?.click();
      const pick2 = (n) => {
        const o = find();
        if (o && !this.checkedOf(o)) o.querySelector(CHIP)?.click();
        else if (!o && n < 8) this.scope.timeout(() => pick2(n + 1), 60);
      };
      if (active || !target) this.scope.timeout(() => pick2(0), 60);
      else target.querySelector(CHIP)?.click();
    }
    sync(force) {
      if (!this.bar) return;
      const opts = this.options();
      const anyChecked = opts.some((o) => this.checkedOf(o));
      if (!anyChecked && opts.length) {
        this.known = opts.map((o) => this.labelOf(o));
        try {
          localStorage.setItem("obsidian:lib-tabs", JSON.stringify(this.known));
        } catch {
        }
      }
      const rank = (l) => /playlist|playlis/i.test(l) ? 0 : /album/i.test(l) ? 1 : /wykonaw|artist/i.test(l) ? 2 : 3;
      const labels = [...this.known.length ? this.known : opts.map((o) => this.labelOf(o))].sort((a, b) => rank(a) - rank(b));
      const activeLabel = opts.find((o) => this.checkedOf(o));
      const active = activeLabel ? this.labelOf(activeLabel) : "";
      const sig = `${labels.join("|")}#${active}`;
      if (!force && sig === this.sig) return;
      this.sig = sig;
      while (this.bar.firstChild) this.bar.removeChild(this.bar.firstChild);
      this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${active ? "" : " is-active"}`, "aria-selected": String(!active), onClick: () => {
        this.options().find((o) => this.checkedOf(o))?.querySelector(CHIP)?.click();
      } }, t("library_all")));
      for (const label of labels) {
        const on = label === active;
        this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${on ? " is-active" : ""}`, "aria-selected": String(on), onClick: () => this.select(label) }, label));
      }
    }
    dispose() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.bar?.remove();
      this.strip?.classList.remove("ob-native-chips");
      this.scope.dispose();
    }
  };

  // src/navigation/titlebar.ts
  var INTERACTIVE = "button, a[href], input, select, textarea, [role='button'], [role='combobox'], [role='link'], [role='tab'], [tabindex]:not([tabindex='-1'])";
  var describe = (el) => {
    if (!el) return "null";
    const id = el.id ? `#${el.id}` : "";
    const tid = el.getAttribute("data-testid");
    const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join("") : "";
    return `${el.tagName.toLowerCase()}${id}${cls}${tid ? `[data-testid=${tid}]` : ""}`;
  };
  var appRegion = (el) => {
    try {
      const cs = getComputedStyle(el);
      return (cs.webkitAppRegion || cs.getPropertyValue("-webkit-app-region") || "").trim();
    } catch {
      return "";
    }
  };
  function auditControls(root, doc = document) {
    const out = [];
    const all = [...root.querySelectorAll("*")];
    root.querySelectorAll(INTERACTIVE).forEach((el) => {
      const r = el.getBoundingClientRect();
      const label = el.getAttribute("aria-label") || el.getAttribute("data-testid") || describe(el);
      const rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      if (r.width < 1 || r.height < 1) {
        out.push({ label, rect, ok: true, reason: "zero-size" });
        return;
      }
      const top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && !(el === top || el.contains(top) || top.contains(el))) {
        out.push({ label, rect, ok: false, reason: "occluded", occluder: describe(top) });
        return;
      }
      if (appRegion(el) === "drag") {
        out.push({ label, rect, ok: false, reason: "drag-region" });
        return;
      }
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const over = all.find((o) => {
        if (o === el || o.contains(el) || el.contains(o) || !(el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
        if (appRegion(o) !== "drag") return false;
        const b = o.getBoundingClientRect();
        return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
      });
      if (over) {
        out.push({ label, rect, ok: false, reason: "drag-override", occluder: describe(over) });
        return;
      }
      out.push({ label, rect, ok: true });
    });
    return out;
  }
  var TitlebarGuard = class {
    scope = new Scope("titlebar");
    events = [];
    last = [];
    repaired = 0;
    raf = 0;
    captionWidth = 138;
    init() {
      if (typeof document === "undefined") return;
      this.measureCaption();
      this.schedule();
      const record = (e) => {
        const t2 = e.target;
        if (!t2?.closest?.(".Root__globalNav, .main-globalNav-globalNav, .ob-chrome-actions")) return;
        this.events.push({ t: Date.now(), type: e.type, target: describe(t2), insideInteractive: !!t2.closest(INTERACTIVE), defaultPrevented: e.defaultPrevented });
        if (this.events.length > 40) this.events.shift();
      };
      for (const type of ["pointerdown", "click"]) this.scope.on(document, type, record, true);
      const nav = this.nav();
      if (nav) this.scope.observe(nav, { childList: true, subtree: true }, () => this.schedule());
      else {
        let tries = 0;
        const stop = this.scope.interval(() => {
          tries++;
          const n = this.nav();
          if (n) {
            stop();
            this.scope.observe(n, { childList: true, subtree: true }, () => this.schedule());
            this.schedule();
          } else if (tries >= 40) stop();
        }, 300);
      }
      this.scope.on(window, "resize", () => {
        this.measureCaption();
        this.schedule();
      });
      const wco = navigator.windowControlsOverlay;
      if (wco?.addEventListener) {
        const onGeo = () => {
          this.measureCaption();
          this.schedule();
        };
        wco.addEventListener("geometrychange", onGeo);
        this.scope.add(() => wco.removeEventListener("geometrychange", onGeo));
      }
    }
    nav() {
      return q("globalNav");
    }
    /** Real caption-button width: Window Controls Overlay geometry where exposed, else the Windows default. */
    measureCaption() {
      let w = 138;
      try {
        const wco = navigator.windowControlsOverlay;
        if (wco?.visible) {
          const r = wco.getTitlebarAreaRect();
          if (r && r.width > 0) w = Math.max(0, Math.round(window.innerWidth - (r.x + r.width)));
        }
      } catch {
      }
      if (document.fullscreenElement) w = 0;
      this.captionWidth = w;
      document.documentElement.style.setProperty("--ob-caption-w", `${w}px`);
    }
    schedule() {
      if (this.raf || typeof requestAnimationFrame === "undefined") return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.audit(true);
      });
    }
    /** Audits (and optionally repairs) the nav bar controls. Returns the hit results. */
    audit(repair = false) {
      const nav = this.nav();
      if (!nav) return this.last = [];
      let results = auditControls(nav);
      if (repair) {
        nav.querySelectorAll("*").forEach((o) => {
          if (getComputedStyle(o).pointerEvents === "none" && appRegion(o) === "drag" && !o.classList.contains("ob-nodrag")) {
            o.classList.add("ob-nodrag");
            this.repaired++;
          }
        });
        results = auditControls(nav);
        const bad = new Set(results.filter((r) => r.reason === "drag-region").map((r) => r.label));
        if (bad.size) {
          nav.querySelectorAll(INTERACTIVE).forEach((el) => {
            const label = el.getAttribute("aria-label") || el.getAttribute("data-testid") || describe(el);
            if (bad.has(label) && !el.classList.contains("ob-nodrag")) {
              el.classList.add("ob-nodrag");
              this.repaired++;
            }
          });
          results = auditControls(nav);
        }
      }
      return this.last = results;
    }
    report() {
      const bad = this.last.filter((r) => !r.ok);
      return {
        captionWidthPx: this.captionWidth,
        controls: this.last.length,
        blocked: bad,
        repairedControls: this.repaired,
        recentEvents: this.events.slice(-15)
      };
    }
    dispose() {
      if (this.raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(this.raf);
      this.raf = 0;
      document.querySelectorAll(".ob-nodrag").forEach((e) => e.classList.remove("ob-nodrag"));
      this.scope.dispose();
    }
  };

  // src/miniplayer/mini.ts
  var SIZE_KEY = "obsidian:mini-size";
  var CSS = `
:root{color-scheme:dark}
*{box-sizing:border-box;margin:0}
html,body{height:100%;background:var(--bg);color:var(--text);font-family:"Segoe UI Variable Text","Segoe UI",sans-serif;overflow:hidden;user-select:none;-webkit-app-region:drag}
button,input{-webkit-app-region:no-drag}
.mp{--art:clamp(64px,min(46vh,34vw),240px);--fs:clamp(12px,min(3.4vh,2.6vw),20px);height:100%;display:grid;grid-template-columns:var(--art) 1fr;grid-template-rows:1fr auto;gap:calc(var(--fs)*.7) calc(var(--fs)*1.1);padding:calc(var(--fs)*1.1);font-size:var(--fs)}
.mp-art{width:var(--art);height:var(--art);border-radius:calc(var(--fs)*.7);object-fit:cover;background:var(--s2);align-self:center;-webkit-app-region:drag}
.mp-info{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:.15em}
.mp-title{font-size:1.15em;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-artist{color:var(--sub);font-size:.95em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-ctl{display:flex;align-items:center;gap:.2em;margin-top:.5em}
.mp button{display:grid;place-items:center;width:2.4em;height:2.4em;border:0;border-radius:.6em;background:transparent;color:var(--text);cursor:pointer}
.mp button:hover{background:var(--s2)}
.mp button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.mp button.on{color:var(--accent)}
.mp button.play{width:2.8em;height:2.8em;border-radius:50%;background:var(--text);color:var(--bg)}
.mp button.play:hover{background:var(--text);opacity:.88}
.mp-vol{display:flex;align-items:center;gap:.2em;margin-inline-start:auto;color:var(--sub)}
.mp-vol input{width:5.5em}
.mp-bar{grid-column:1/3;display:flex;align-items:center;gap:.6em;color:var(--sub);font-size:.8em;font-variant-numeric:tabular-nums}
.mp-bar input{flex:1;cursor:pointer}
input[type=range]{-webkit-appearance:none;appearance:none;height:.3em;border-radius:1em;background:linear-gradient(to right,var(--text) var(--p,0%),var(--s3) var(--p,0%))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:.9em;height:.9em;border-radius:50%;background:var(--text);opacity:0;transition:opacity .12s}
input[type=range]:hover::-webkit-slider-thumb,input[type=range]:focus-visible::-webkit-slider-thumb{opacity:1}
svg{width:1.5em;height:1.5em;fill:currentColor}
/* tall window: stack, big artwork */
@media (max-aspect-ratio:1/1){.mp{grid-template-columns:1fr;grid-template-rows:1fr auto auto;--art:clamp(64px,min(52vh,86vw),420px)}.mp-art{justify-self:center}.mp-bar{grid-column:1}.mp-info{align-items:center;text-align:center}.mp-title,.mp-artist{max-width:100%}.mp-ctl{justify-content:center}.mp-vol{display:none}}
/* small window: artwork + title + transport only */
@media (max-height:130px){.mp-artist,.mp-vol,.mp-bar span{display:none}.mp{--art:clamp(48px,70vh,96px)}}
@media (max-width:300px) and (min-aspect-ratio:1/1){.mp-vol,.mp-art{display:none}.mp{grid-template-columns:1fr}.mp-bar{grid-column:1}}
`;
  var MiniPlayer = class _MiniPlayer {
    win = null;
    timer = null;
    unsub = null;
    platform;
    constructor(platform) {
      this.platform = platform;
    }
    static supported() {
      return typeof window !== "undefined" && "documentPictureInPicture" in window;
    }
    get isOpen() {
      return !!this.win && !this.win.closed;
    }
    async toggle() {
      if (this.isOpen) {
        this.close();
        return false;
      }
      return this.open();
    }
    async open() {
      if (!_MiniPlayer.supported()) {
        this.platform.notify(t("mini_unsupported"), true);
        return false;
      }
      try {
        const pip = await window.documentPictureInPicture.requestWindow(this.savedSize());
        this.win = pip;
        this.build(pip.document);
        pip.addEventListener("pagehide", () => this.teardown());
        return true;
      } catch (e) {
        console.warn("[Obsidian] mini player failed", e);
        this.platform.notify(t("mini_unsupported"), true);
        return false;
      }
    }
    savedSize() {
      try {
        const v = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
        if (v && v.width >= 200 && v.height >= 90) return { width: Math.round(v.width), height: Math.round(v.height) };
      } catch {
      }
      return { width: 420, height: 180 };
    }
    build(doc) {
      const rs = getComputedStyle(document.documentElement);
      const v = (n, f) => rs.getPropertyValue(n).trim() || f;
      const style = doc.createElement("style");
      style.textContent = `:root{--bg:${v("--ob-bg", "#121214")};--s2:${v("--ob-surface-2", "#1d1d21")};--text:${v("--ob-text", "#f4f4f5")};--sub:${v("--ob-subtext", "#a1a1aa")};--accent:${v("--ob-accent", "#d4d4d8")};--s3:${v("--ob-surface-3", "#26262b")}}${CSS}`;
      doc.head.append(style);
      doc.title = "Obsidian";
      const win = doc.defaultView;
      let rz = null;
      win?.addEventListener("resize", () => {
        if (rz) clearTimeout(rz);
        rz = setTimeout(() => {
          try {
            localStorage.setItem(SIZE_KEY, JSON.stringify({ width: win.innerWidth, height: win.innerHeight }));
          } catch {
          }
        }, 300);
      });
      doc.addEventListener("keydown", (e) => {
        if (e.key === " " && e.target?.tagName !== "BUTTON") {
          e.preventDefault();
          this.platform.togglePlay();
        } else if (e.key === "ArrowRight" && e.altKey) this.platform.next();
        else if (e.key === "ArrowLeft" && e.altKey) this.platform.prev();
      });
      const art = h("img", { class: "mp-art", alt: "" });
      const title = h("div", { class: "mp-title" }, "");
      const artist = h("div", { class: "mp-artist" }, "");
      const btn = (name, label, fn, cls = "") => h("button", { type: "button", class: cls, title: label, "aria-label": label, onClick: fn }, icon(name, { size: 24, fill: name === "play" || name === "prev" || name === "next" || name === "favorite" }));
      const shuf = btn("shuffle", t("dock_shuffle"), () => this.platform.toggleShuffle());
      const playBtn = btn("play", t("dock_play"), () => this.platform.togglePlay(), "play");
      const rep = btn("repeat", t("dock_repeat_off"), () => this.platform.cycleRepeat());
      const ctl = h("div", { class: "mp-ctl" }, shuf, btn("prev", t("dock_prev"), () => this.platform.prev()), playBtn, btn("next", t("dock_next"), () => this.platform.next()), rep);
      const heart = btn("favorite", t("dock_favorite_add"), () => this.platform.toggleHeart());
      const vol = h("input", { type: "range", min: 0, max: 100, value: 100, "aria-label": t("dock_volume") });
      vol.addEventListener("input", () => this.platform.setVolume(Number(vol.value) / 100));
      ctl.append(heart, h("div", { class: "mp-vol" }, icon("volume", { size: 20 }), vol));
      const cur = h("span", null, "0:00");
      const tot = h("span", null, "0:00");
      const seek = h("input", { type: "range", min: 0, max: 1e3, value: 0, "aria-label": t("dock_seek") });
      let seeking = false;
      seek.addEventListener("pointerdown", () => seeking = true);
      seek.addEventListener("change", () => {
        seeking = false;
        const d = this.platform.duration();
        if (d > 0) this.platform.seek(Number(seek.value) / 1e3 * d);
      });
      doc.body.append(h("div", { class: "mp" }, art, h("div", { class: "mp-info" }, title, artist, ctl), h("div", { class: "mp-bar" }, cur, seek, tot)));
      let lastUri = "";
      const sync = () => {
        const s = this.platform.snapshot();
        const tr = s.track;
        if (tr && tr.uri !== lastUri) {
          lastUri = tr.uri;
          art.src = tr.image;
          setText(title, tr.title);
          title.title = tr.title;
          setText(artist, artistLine(tr));
        }
        const play = playBtn.querySelector("svg");
        if (play) setIcon(play, s.isPaused ? "play" : "pause", true);
        shuf.classList.toggle("on", s.shuffle);
        rep.classList.toggle("on", s.repeat > 0);
        const rsvg = rep.querySelector("svg");
        if (rsvg) setIcon(rsvg, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
        heart.classList.toggle("on", !!s.heart);
        if (doc.activeElement !== vol) {
          vol.value = String(Math.round(s.volume * 100));
          vol.style.setProperty("--p", `${vol.value}%`);
        }
        const p = this.platform.progress();
        const d = this.platform.duration();
        setText(cur, formatClock(p));
        setText(tot, formatClock(d));
        if (!seeking && d > 0) seek.value = String(Math.round(p / d * 1e3));
        seek.style.setProperty("--p", `${Number(seek.value) / 10}%`);
      };
      sync();
      this.timer = setInterval(sync, 500);
      this.unsub = this.platform.events.on("song", sync);
    }
    teardown() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.unsub?.();
      this.unsub = null;
      this.win = null;
    }
    close() {
      const w = this.win;
      this.teardown();
      try {
        w?.close();
      } catch {
      }
    }
    dispose() {
      this.close();
    }
  };

  // src/playback/lyricsSync.ts
  function activeLineIndex(lines, progressMs, offsetMs = 0) {
    const t2 = progressMs + offsetMs;
    let lo = 0, hi = lines.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = lo + hi >> 1;
      if (lines[mid].startMs <= t2) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  }
  function isInstrumental(lines, idx, progressMs) {
    if (idx < 0) return lines.length > 0 && lines[0].startMs - progressMs > 4e3;
    const l = lines[idx];
    const txt = l.text.trim();
    if (txt === "" || /^[♪♫\s]+$/.test(txt)) return true;
    const next = lines[idx + 1];
    if (l.endMs !== null && next && progressMs > l.endMs && next.startMs - l.endMs > 6e3) return true;
    return false;
  }
  function activeSyllable(line, progressMs) {
    if (!line.syllables) return -1;
    return activeLineIndex(line.syllables, progressMs);
  }
  var ProgressClock = class {
    anchorMs = 0;
    anchorAt = 0;
    playing = false;
    set(progressMs, playing, now = performance.now()) {
      this.anchorMs = progressMs;
      this.anchorAt = now;
      this.playing = playing;
    }
    get(now = performance.now()) {
      return this.playing ? this.anchorMs + (now - this.anchorAt) : this.anchorMs;
    }
  };

  // src/components/ui.ts
  function Button(label, onClick, opts = {}) {
    const cls = ["ob-btn", opts.variant && opts.variant !== "default" ? `is-${opts.variant}` : ""].filter(Boolean).join(" ");
    return h("button", { type: "button", class: cls, disabled: opts.disabled, title: opts.title, onClick }, opts.iconName ? icon(opts.iconName, { size: 16 }) : null, label);
  }
  function IconButton(iconName, label, onClick, opts = {}) {
    const cls = ["ob-icon-btn", opts.active ? "is-active" : "", opts.className || ""].filter(Boolean).join(" ");
    return h("button", { type: "button", class: cls, title: label, "aria-label": label, "aria-pressed": opts.active ? "true" : void 0, disabled: opts.disabled, onClick }, icon(iconName, { size: opts.size ?? 20, fill: opts.fill ?? opts.active }));
  }
  function Switch(checked, label, onChange) {
    const btn = h("button", { type: "button", role: "switch", class: "ob-switch", "aria-checked": String(checked), "aria-label": label }, h("span", { class: "ob-switch-thumb" }));
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-checked") !== "true";
      btn.setAttribute("aria-checked", String(next));
      onChange(next);
    });
    return btn;
  }
  function Slider(value, min, max, step, unit, label, onChange) {
    const pct = (v) => `${Math.max(0, Math.min(100, (v - min) / (max - min || 1) * 100))}%`;
    const valEl = h("span", { class: "ob-slider-val" }, `${value}${unit}`);
    const inp = h("input", { type: "range", class: "ob-slider", min, max, step, value, "aria-label": label, style: `--ob-pct:${pct(value)}` });
    inp.addEventListener("input", () => {
      const n = Number(inp.value);
      inp.style.setProperty("--ob-pct", pct(n));
      valEl.textContent = `${n}${unit}`;
      onChange(n);
    });
    return h("div", { class: "ob-slider-wrap" }, inp, valEl);
  }
  var activeMenuClose = null;
  function openPopoverMenu(anchor, items, align = "left", preferUp = false) {
    activeMenuClose?.();
    const menu = h("div", { class: "ob-menu", role: "menu" });
    const btns = [];
    const close = () => {
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
      menu.remove();
      anchor.setAttribute("aria-expanded", "false");
      if (activeMenuClose === close) activeMenuClose = null;
    };
    activeMenuClose = close;
    items.forEach((it) => {
      if (it.header) {
        menu.append(h("div", { class: "ob-menu-header", role: "presentation" }, it.label));
        return;
      }
      const b = h(
        "button",
        {
          type: "button",
          role: "menuitem",
          class: `ob-menu-item${it.active ? " is-active" : ""}`,
          disabled: it.disabled,
          onClick: () => {
            close();
            it.onSelect();
          }
        },
        it.iconName ? icon(it.iconName, { size: 16 }) : null,
        (() => {
          const lbl = h("span", { class: "ob-menu-lbl" }, it.label);
          if (it.fontFamily) lbl.style.setProperty("font-family", it.fontFamily, "important");
          return lbl;
        })(),
        it.active ? icon("check", { size: 16 }) : null
      );
      btns.push(b);
      menu.append(b);
    });
    document.body.append(menu);
    anchor.setAttribute("aria-expanded", "true");
    const rect = anchor.getBoundingClientRect?.() ?? { left: 12, right: 200, top: 40, bottom: 76, width: 180, height: 36 };
    const vw = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight || 800 : 800;
    const wide = items.some((i) => i.wide);
    const mw = Math.min(wide ? 360 : 280, Math.max(rect.width, wide ? 300 : 190));
    const estH = Math.min(wide ? 460 : 320, items.length * 38 + 12);
    if (wide) {
      menu.style.maxHeight = "min(460px, calc(100vh - 24px))";
      menu.style.maxWidth = "min(360px, calc(100vw - 16px))";
    }
    let left = align === "right" ? rect.right - mw : rect.left;
    left = Math.max(8, Math.min(vw - mw - 8, left));
    const openUp = preferUp || rect.bottom + estH > vh - 12 && rect.top > estH;
    const top = openUp ? Math.max(8, rect.top - estH - 6) : Math.min(vh - estH - 8, rect.bottom + 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.style.minWidth = `${Math.round(mw)}px`;
    let idx = Math.max(0, items.findIndex((i) => i.active));
    btns[idx]?.focus?.();
    const onOutside = (e) => {
      const target = e.target;
      if (target && !menu.contains(target) && !anchor.contains(target)) close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        anchor.focus?.();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        idx = (idx + 1) % btns.length;
        btns[idx]?.focus?.();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        idx = (idx - 1 + btns.length) % btns.length;
        btns[idx]?.focus?.();
      } else if (e.key === "Home") {
        e.preventDefault();
        idx = 0;
        btns[0]?.focus?.();
      } else if (e.key === "End") {
        e.preventDefault();
        idx = btns.length - 1;
        btns[idx]?.focus?.();
      }
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    return close;
  }
  function Select(value, options, label, onChange) {
    let current2 = value;
    const lblEl = h("span", { class: "ob-dropdown-lbl" }, options.find(([v]) => v === current2)?.[1] ?? current2);
    const btn = h("button", {
      type: "button",
      class: "ob-dropdown-trigger",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-label": label
    }, lblEl, icon("expand", { size: 16 }));
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-expanded") === "true") {
        activeMenuClose?.();
        return;
      }
      openPopoverMenu(
        btn,
        options.map(([v, text]) => ({
          label: text,
          active: v === current2,
          onSelect: () => {
            current2 = v;
            lblEl.textContent = text;
            onChange(v);
          }
        }))
      );
    });
    return btn;
  }
  function Segmented(value, options, onChange) {
    const wrap = h("div", { class: "ob-segmented", role: "radiogroup" });
    const btns = [];
    for (const [v, text] of options) {
      const b = h("button", { type: "button", role: "radio", class: v === value ? "is-active" : "", "aria-checked": String(v === value) }, text);
      b.addEventListener("click", () => {
        btns.forEach((x) => {
          const active = x === b;
          x.classList.toggle("is-active", active);
          x.setAttribute("aria-checked", String(active));
        });
        onChange(v);
      });
      btns.push(b);
      wrap.append(b);
    }
    return wrap;
  }
  function ColorControl(value, placeholder, onChange) {
    const picker = h("input", { type: "color", class: "ob-color-swatch", value: normalizeHex(value, "#8ab4ff"), "aria-label": placeholder });
    const text = h("input", { type: "text", class: "ob-input", value, placeholder, style: "width:108px" });
    picker.addEventListener("input", () => {
      text.value = picker.value;
      onChange(picker.value);
    });
    text.addEventListener("change", () => {
      const raw = text.value.trim();
      if (!raw) return onChange("");
      const valid = normalizeHex(raw, "");
      if (valid) {
        picker.value = valid;
        text.value = valid;
        onChange(valid);
      }
    });
    return h("div", { class: "ob-color-wrap" }, picker, text);
  }
  function openModal(opts) {
    const prevFocus = document.activeElement;
    const close = () => {
      document.removeEventListener("keydown", onKey, true);
      backdrop.remove();
      prevFocus?.focus?.();
      opts.onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    const closeBtn = IconButton("close", t("close"), close, { size: 20 });
    const dialog = h(
      "div",
      { class: "ob-dialog", role: "dialog", "aria-modal": "true", "aria-label": opts.title },
      h("div", { class: "ob-dialog-head" }, h("h2", null, opts.title), closeBtn),
      h("div", { class: "ob-dialog-body" }, opts.body),
      opts.actions?.length ? h("div", { class: "ob-dialog-foot" }, ...opts.actions) : null
    );
    const backdrop = h("div", { class: "ob-backdrop" }, dialog);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener("keydown", onKey, true);
    document.body.append(backdrop);
    closeBtn.focus();
    return close;
  }
  function confirmDialog(title, message, danger = false) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (v) => {
        if (settled) return;
        settled = true;
        close();
        resolve(v);
      };
      const close = openModal({
        title,
        body: h("p", { style: "margin:0" }, message),
        actions: [
          Button(t("cancel"), () => finish(false)),
          Button(t("confirm"), () => finish(true), { variant: danger ? "danger" : "primary" })
        ],
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        }
      });
    });
  }
  function EmptyState(iconName, title, desc, action) {
    return h("div", { class: "ob-empty" }, icon(iconName, { size: 32 }), h("strong", null, title), desc ? h("span", null, desc) : null, action ?? null);
  }
  function PresetThumb(p) {
    const sidebar = h(
      "div",
      { style: `background:${p.surface1};border-radius:4px;padding:4px;display:flex;flex-direction:column;gap:3px` },
      h("div", { style: `height:4px;width:80%;border-radius:2px;background:${p.accent}` }),
      h("div", { style: `height:3px;width:65%;border-radius:2px;background:${p.subtext};opacity:0.5` }),
      h("div", { style: `height:3px;width:72%;border-radius:2px;background:${p.muted};opacity:0.5` })
    );
    const main = h(
      "div",
      { style: `background:${p.surface1};border-radius:4px;padding:5px;display:flex;flex-direction:column;gap:4px` },
      h("div", { style: `height:6px;width:55%;border-radius:2px;background:${p.text}` }),
      h(
        "div",
        { style: "display:grid;grid-template-columns:repeat(3,1fr);gap:4px;flex:1" },
        h("div", { style: `background:${p.surface2};border-radius:3px` }),
        h("div", { style: `background:${p.surface2};border-radius:3px` }),
        h("div", { style: `background:${p.surface3};border-radius:3px` })
      )
    );
    const dock = h(
      "div",
      { style: `grid-column:1/-1;background:${p.surface2};border-radius:4px;display:flex;align-items:center;justify-content:center;gap:4px` },
      h("div", { style: `width:8px;height:8px;border-radius:50%;background:${p.accent}` }),
      h("div", { style: `height:3px;width:44%;border-radius:2px;background:${p.surface3}` })
    );
    return h("div", { class: "ob-preset-thumb", style: `background:${p.bg}` }, sidebar, main, dock);
  }
  function TextField(value, placeholder, onChange) {
    const inp = h("input", { type: "text", class: "ob-input", value, placeholder, spellcheck: "false", maxlength: "60" });
    const commit = () => {
      if (inp.value !== value) onChange(inp.value.trim());
    };
    inp.addEventListener("change", commit);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      }
    });
    return h("div", { class: "ob-textfield" }, inp);
  }
  function FontSelect(currentLabel, currentFamily, groups, label, onOpen) {
    const lblEl = h("span", { class: "ob-dropdown-lbl" }, currentLabel);
    if (currentFamily) lblEl.style.setProperty("font-family", currentFamily, "important");
    const btn = h("button", { type: "button", class: "ob-dropdown-trigger", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": label }, lblEl, icon("expand", { size: 16 }));
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-expanded") === "true") {
        activeMenuClose?.();
        return;
      }
      onOpen?.();
      const items = [];
      for (const g of groups) {
        items.push({ label: g.title, header: true, onSelect: () => {
        } });
        for (const it of g.items) items.push({ label: it.label, fontFamily: it.family, active: it.active, wide: true, onSelect: () => {
          lblEl.textContent = it.label;
          lblEl.style.setProperty("font-family", it.family, "important");
          it.onSelect();
        } });
      }
      openPopoverMenu(btn, items);
    });
    return btn;
  }

  // src/playback/dock.ts
  var PlaybackDock = class {
    scope = new Scope("playback-dock");
    root = null;
    clock = new ProgressClock();
    draggingSeek = false;
    raf = 0;
    platform;
    store;
    timer;
    cb;
    // Cached element refs (updated in place without rebuilding DOM)
    artImg;
    titleBtn;
    artistBtn;
    favBtn;
    favIcon;
    shuffleBtn;
    shuffleIcon;
    playBtn;
    playIcon;
    repeatBtn;
    repeatIcon;
    elapsedEl;
    totalBtn;
    seekInput;
    volBtn;
    volIcon;
    volInput;
    timerBadge;
    lastSnap = null;
    durationMs = 0;
    constructor(platform, store, timer, cb) {
      this.platform = platform;
      this.store = store;
      this.timer = timer;
      this.cb = cb;
    }
    init() {
      this.syncMount();
      this.scope.add(this.store.events.on("change", ({ keys }) => {
        if (keys.includes("dockEnabled")) this.syncMount();
        else if (this.root && keys.includes("shuffleMode")) this.syncShuffleIcon();
      }));
      this.scope.add(this.platform.events.on("song", (s) => this.updateState(s)));
      this.scope.add(this.platform.events.on("playpause", (s) => this.updateState(s)));
      this.scope.add(this.platform.events.on("progress", (ms) => {
        this.clock.set(ms, !(this.lastSnap?.isPaused ?? true));
        if (!this.draggingSeek) this.paintProgress(ms);
      }));
      this.scope.add(this.timer.events.on("change", () => this.paintTimer()));
      this.scope.on(document, "visibilitychange", () => this.syncLoop());
      if (!this.root && this.store.get().dockEnabled) {
        let tries = 0;
        const stop = this.scope.interval(() => {
          this.syncMount();
          tries++;
          if (this.root || tries >= 25) stop();
        }, 350);
      }
    }
    syncMount() {
      if (!this.store.get().dockEnabled) {
        this.unmount();
        return;
      }
      if (this.root?.isConnected) return;
      const host = q("nowPlayingBar");
      if (!host) return;
      this.build();
      host.append(this.root);
      this.updateState(this.platform.snapshot());
      this.paintTimer();
    }
    unmount() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      this.root?.remove();
      this.root = null;
    }
    build() {
      this.artImg = h("img", { alt: "", decoding: "async" });
      const artBtn = h("button", { type: "button", class: "ob-dock-art", "aria-label": t("s_artworkClick"), onClick: () => this.onArtworkClick() }, this.artImg);
      this.titleBtn = h("button", { type: "button", class: "ob-dock-title", onClick: () => {
        const uri = this.lastSnap?.track?.albumUri;
        const path = uri ? this.platform.uriToPath(uri) : null;
        if (path) this.platform.navigate(path);
      } }, t("no_track_playing"));
      this.artistBtn = h("button", { type: "button", class: "ob-dock-artist", onClick: () => {
        const uri = this.lastSnap?.track?.artists[0]?.uri;
        const path = uri ? this.platform.uriToPath(uri) : null;
        if (path) this.platform.navigate(path);
      } });
      const meta = h("div", { class: "ob-dock-meta" }, this.titleBtn, this.artistBtn);
      this.favIcon = icon("favorite", { size: 20 });
      this.favBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", "aria-label": t("dock_favorite_add"), onClick: () => {
        this.platform.toggleHeart();
        setTimeout(() => this.updateState(this.platform.snapshot()), 120);
      } }, this.favIcon);
      this.shuffleIcon = icon("shuffle", { size: 20 });
      this.shuffleBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_shuffle"), "aria-label": t("dock_shuffle"), onClick: () => {
        if (this.store.get().shuffleMode !== "native") this.cb.openShufflePreview();
        else {
          this.platform.toggleShuffle();
          setTimeout(() => this.updateState(this.platform.snapshot()), 100);
        }
      } }, this.shuffleIcon);
      const prevBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_prev"), "aria-label": t("dock_prev"), onClick: () => this.platform.prev() }, icon("prev", { size: 24, fill: true }));
      this.playIcon = icon("play", { size: 28, fill: true });
      this.playBtn = h("button", { type: "button", class: "ob-dock-play", title: t("dock_play"), "aria-label": t("dock_play"), onClick: () => this.platform.togglePlay() }, this.playIcon);
      const nextBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_next"), "aria-label": t("dock_next"), onClick: () => this.platform.next() }, icon("next", { size: 24, fill: true }));
      this.repeatIcon = icon("repeat", { size: 20 });
      this.repeatBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_repeat_off"), "aria-label": t("dock_repeat_off"), onClick: () => {
        this.platform.cycleRepeat();
        setTimeout(() => this.updateState(this.platform.snapshot()), 100);
      } }, this.repeatIcon);
      const transport = h("div", { class: "ob-dock-transport" }, this.shuffleBtn, prevBtn, this.playBtn, nextBtn, this.repeatBtn);
      this.elapsedEl = h("span", { class: "ob-dock-time" }, "0:00");
      this.seekInput = h("input", { type: "range", class: "ob-seek", min: 0, max: 1e3, value: 0, "aria-label": t("dock_seek") });
      this.seekInput.addEventListener("pointerdown", () => {
        this.draggingSeek = true;
      });
      this.seekInput.addEventListener("input", () => {
        const ms = Number(this.seekInput.value) / 1e3 * this.durationMs;
        this.paintProgress(ms);
      });
      this.seekInput.addEventListener("change", () => {
        this.draggingSeek = false;
        const ms = Number(this.seekInput.value) / 1e3 * this.durationMs;
        this.platform.seek(ms);
        this.clock.set(ms, !(this.lastSnap?.isPaused ?? true));
      });
      this.totalBtn = h("button", { type: "button", class: "ob-dock-time is-right", title: t("dock_time_toggle"), onClick: () => {
        const next = this.store.get().timeDisplay === "total" ? "remaining" : "total";
        this.store.update({ timeDisplay: next });
        this.paintProgress(this.clock.get());
      } }, "0:00");
      const timeline = h("div", { class: "ob-dock-timeline" }, this.elapsedEl, this.seekInput, this.totalBtn);
      this.volIcon = icon("volume", { size: 20 });
      this.volBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_mute"), "aria-label": t("dock_mute"), onClick: () => {
        this.platform.toggleMute();
        setTimeout(() => this.updateState(this.platform.snapshot()), 80);
      } }, this.volIcon);
      this.volInput = h("input", { type: "range", class: "ob-seek ob-dock-vol-slider", min: 0, max: 100, value: 100, "aria-label": t("dock_volume") });
      this.volInput.addEventListener("input", () => {
        const v = Number(this.volInput.value) / 100;
        this.volInput.style.setProperty("--ob-pct", `${this.volInput.value}%`);
        this.platform.setVolume(v);
        this.paintVolume(v, v === 0);
      });
      const volGroup = h("div", { class: "ob-dock-vol" }, this.volBtn, this.volInput);
      this.timerBadge = h("button", { type: "button", class: "ob-dock-timer-badge", style: "display:none", title: t("sleep_title"), onClick: () => this.cb.openSleepSettings() }, icon("timer", { size: 16 }), h("span", null, ""));
      const lyricsBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-dock-secondary", title: t("dock_lyrics"), "aria-label": t("dock_lyrics"), onClick: () => this.cb.toggleCenter("lyrics") }, icon("lyrics", { size: 20 }));
      const cinematicBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-dock-secondary", title: t("dock_cinematic"), "aria-label": t("dock_cinematic"), onClick: () => this.cb.openCinematic() }, icon("cinematic", { size: 20 }));
      const miniBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-dock-secondary", title: t("dock_mini"), "aria-label": t("dock_mini"), onClick: () => this.cb.toggleMini() }, icon("mini", { size: 20 }));
      const queueBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-dock-secondary", title: t("dock_queue"), "aria-label": t("dock_queue"), onClick: () => this.cb.toggleCenter("queue") }, icon("queue", { size: 20 }));
      const connectBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-dock-secondary", title: t("dock_connect"), "aria-label": t("dock_connect"), onClick: () => void this.openDevices(connectBtn) }, icon("connect", { size: 20 }));
      const overflowBtn = h("button", {
        type: "button",
        class: "ob-icon-btn ob-dock-btn",
        title: t("dock_overflow"),
        "aria-label": t("dock_overflow"),
        "aria-haspopup": "menu",
        "aria-expanded": "false"
      }, icon("more", { size: 20 }));
      overflowBtn.addEventListener("click", () => {
        openPopoverMenu(overflowBtn, [
          { label: t("dock_lyrics"), iconName: "lyrics", onSelect: () => this.cb.toggleCenter("lyrics") },
          { label: t("dock_queue"), iconName: "queue", onSelect: () => this.cb.toggleCenter("queue") },
          { label: t("dock_connect"), iconName: "connect", onSelect: () => void this.openDevices(overflowBtn) },
          { label: t("dock_miniplayer"), iconName: "miniplayer", disabled: !this.platform.hasNative("miniplayerButton"), onSelect: () => this.platform.clickNative("miniplayerButton") },
          { label: t("dock_cinematic"), iconName: "cinematic", onSelect: () => this.cb.openCinematic() },
          { label: t("dock_fullscreen"), iconName: "fullscreen", onSelect: () => {
            if (!this.platform.clickNative("fullscreenButton")) {
              if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {
              });
              else document.documentElement.requestFullscreen?.().catch(() => {
              });
            }
          } },
          { label: t("sleep_title"), iconName: "timer", onSelect: () => this.cb.openSleepSettings() },
          { label: t("nav_focus"), iconName: "focus", onSelect: () => this.cb.toggleFocus() }
        ], "right", true);
      });
      const utils = h("div", { class: "ob-dock-utils" }, this.timerBadge, lyricsBtn, queueBtn, cinematicBtn, miniBtn, connectBtn, overflowBtn);
      const trackGroup = h("div", { class: "ob-dock-track" }, artBtn, meta, this.favBtn);
      this.root = h("section", { class: "ob-dock", role: "region", "aria-label": t("cat_dock") }, trackGroup, h("div", { class: "ob-dock-center" }, transport, timeline), h("div", { class: "ob-dock-right" }, volGroup, utils));
    }
    async openDevices(anchor) {
      const devs = await this.platform.connectDevices();
      const items = devs.length ? devs.map((d) => ({
        label: `${d.name}${d.local ? ` (${t("dock_this_device")})` : ""}`,
        iconName: "connect",
        active: d.active,
        disabled: d.disabled,
        onSelect: () => {
          void this.platform.connectTransfer(d).then((ok) => {
            if (!ok) this.platform.notify(t("dock_transfer_failed"), true);
          });
        }
      })) : [{ label: t("dock_no_devices"), iconName: "connect", disabled: true, onSelect: () => {
      } }];
      openPopoverMenu(anchor, items, "right", true);
    }
    onArtworkClick() {
      const action = this.store.get().artworkClickAction;
      if (action === "cinematic") this.cb.openCinematic();
      else if (action === "center") this.cb.toggleCenter("now");
      else {
        const uri = this.lastSnap?.track?.albumUri;
        const path = uri ? this.platform.uriToPath(uri) : null;
        if (path) this.platform.navigate(path);
      }
    }
    syncShuffleIcon() {
      const smart = this.store.get().shuffleMode !== "native";
      const active = smart || !!this.lastSnap?.shuffle;
      setIcon(this.shuffleIcon, smart ? "smartShuffle" : "shuffle", active);
      this.shuffleBtn.classList.toggle("is-active", active);
      this.shuffleBtn.title = smart ? `${t("dock_smart_shuffle")}: ${t(`shuffle_mode_${this.store.get().shuffleMode}`)}` : t("dock_shuffle");
    }
    updateState(s) {
      this.lastSnap = s;
      if (!this.root) return;
      const tr = s.track;
      if (tr) {
        if (tr.image && this.artImg.src !== tr.image) this.artImg.src = tr.image;
        setText(this.titleBtn, tr.title || t("unknown_track"));
        setText(this.artistBtn, artistLine(tr) || t("unknown_artist"));
      } else {
        setText(this.titleBtn, t("no_track_playing"));
        setText(this.artistBtn, "");
      }
      this.durationMs = tr?.durationMs || this.platform.duration();
      const prog = this.platform.progress();
      this.clock.set(prog, !s.isPaused);
      if (!this.draggingSeek) this.paintProgress(prog);
      setIcon(this.playIcon, s.isPaused ? "play" : "pause", true);
      this.playBtn.title = s.isPaused ? t("dock_play") : t("dock_pause");
      this.playBtn.setAttribute("aria-label", this.playBtn.title);
      if (s.heart !== null) {
        this.favBtn.style.display = "";
        setIcon(this.favIcon, "favorite", s.heart);
        this.favBtn.classList.toggle("is-active", s.heart);
        this.favBtn.setAttribute("aria-label", s.heart ? t("dock_favorite_remove") : t("dock_favorite_add"));
      } else {
        this.favBtn.style.display = "none";
      }
      this.syncShuffleIcon();
      setIcon(this.repeatIcon, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
      this.repeatBtn.classList.toggle("is-active", s.repeat > 0);
      const repLbl = s.repeat === 2 ? t("dock_repeat_track") : s.repeat === 1 ? t("dock_repeat_context") : t("dock_repeat_off");
      this.repeatBtn.title = repLbl;
      this.repeatBtn.setAttribute("aria-label", repLbl);
      this.paintVolume(s.volume, s.muted);
      this.syncLoop();
    }
    paintVolume(vol, muted) {
      const pct = muted ? 0 : Math.round(vol * 100);
      this.volInput.value = String(pct);
      this.volInput.style.setProperty("--ob-pct", `${pct}%`);
      setIcon(this.volIcon, muted || pct === 0 ? "mute" : pct < 45 ? "volumeLow" : "volume");
      this.volBtn.title = muted ? t("dock_unmute") : t("dock_mute");
    }
    paintProgress(ms) {
      const clamped = Math.max(0, Math.min(this.durationMs || ms, ms));
      const pct = this.durationMs > 0 ? clamped / this.durationMs * 100 : 0;
      const live = !(this.durationMs > 0);
      this.seekInput.disabled = live;
      this.seekInput.closest(".ob-dock-timeline")?.classList.toggle("is-live", live);
      this.seekInput.value = String(Math.round(pct * 10));
      this.seekInput.style.setProperty("--ob-pct", `${pct.toFixed(2)}%`);
      setText(this.elapsedEl, live ? "" : formatClock(clamped));
      const rightText = this.store.get().timeDisplay === "remaining" && this.durationMs > 0 ? `-${formatClock(Math.max(0, this.durationMs - clamped))}` : formatClock(this.durationMs);
      setText(this.totalBtn, live ? "" : rightText);
    }
    paintTimer() {
      if (!this.root) return;
      const st = this.timer.get();
      if (st.mode === "off") {
        this.timerBadge.style.display = "none";
        return;
      }
      this.timerBadge.style.display = "";
      const span = this.timerBadge.lastElementChild;
      if (st.mode === "duration") setText(span, formatClock(this.timer.remainingMs()));
      else if (st.mode === "end_track") setText(span, t("sleep_end_track"));
      else setText(span, t("sleep_end_queue"));
    }
    syncLoop() {
      const shouldRun = !!this.root && !this.lastSnap?.isPaused && document.visibilityState !== "hidden" && this.store.get().performanceMode !== "maximum";
      if (shouldRun && !this.raf && typeof requestAnimationFrame === "function") {
        let lastPaint = 0;
        const step = (ts) => {
          if (ts - lastPaint >= 250 && !this.draggingSeek) {
            lastPaint = ts;
            this.paintProgress(this.clock.get());
          }
          this.raf = requestAnimationFrame(step);
        };
        this.raf = requestAnimationFrame(step);
      } else if (!shouldRun && this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    }
    dispose() {
      this.unmount();
      this.scope.dispose();
    }
  };

  // src/playlists/intelligence.ts
  var norm = (s) => s.toLowerCase().replace(/\s*[([].*?(remaster|version|edit|mix|live|mono|stereo).*?[)\]]/g, "").replace(/\s+-\s+.*(remaster|version).*$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function analyzePlaylist(tracks, signals, now) {
    const byUri = /* @__PURE__ */ new Map();
    const byName = /* @__PURE__ */ new Map();
    const artists = /* @__PURE__ */ new Map();
    const albums = /* @__PURE__ */ new Map();
    let totalMs = 0;
    for (const t2 of tracks) {
      totalMs += t2.durationMs;
      (byUri.get(t2.uri) ?? byUri.set(t2.uri, []).get(t2.uri)).push(t2);
      const nk = `${norm(t2.title)}|${norm(t2.artists[0]?.name ?? "")}`;
      (byName.get(nk) ?? byName.set(nk, []).get(nk)).push(t2);
      for (const a of t2.artists) artists.set(a.name, (artists.get(a.name) ?? 0) + 1);
      if (t2.album) albums.set(t2.album, (albums.get(t2.album) ?? 0) + 1);
    }
    const duplicates = [];
    const reported = /* @__PURE__ */ new Set();
    for (const [k, list] of byUri) if (list.length > 1) {
      duplicates.push({ key: k, title: list[0].title, artist: list[0].artists[0]?.name ?? "", count: list.length, reason: "uri" });
      reported.add(`${norm(list[0].title)}|${norm(list[0].artists[0]?.name ?? "")}`);
    }
    for (const [k, list] of byName) {
      if (list.length > 1 && !reported.has(k) && new Set(list.map((t2) => t2.uri)).size > 1) duplicates.push({ key: k, title: list[0].title, artist: list[0].artists[0]?.name ?? "", count: list.length, reason: "name" });
    }
    const sorted = (m) => [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    const uniq = [...byUri.values()].map((l) => l[0]);
    const withSig = uniq.map((t2) => ({ t: t2, s: signals.get(t2.uri) }));
    const week = 7 * 864e5;
    return {
      trackCount: tracks.length,
      totalMs,
      duplicates,
      artists: sorted(artists),
      albums: sorted(albums),
      diversity: tracks.length ? artists.size / tracks.length : 0,
      recentlyPlayed: withSig.filter((x) => x.s?.lastPlayed && now - x.s.lastPlayed < week).sort((a, b) => (b.s.lastPlayed ?? 0) - (a.s.lastPlayed ?? 0)).slice(0, 10).map((x) => x.t),
      rarelyPlayed: withSig.filter((x) => x.s && x.s.plays > 0 && x.s.plays <= 1).slice(0, 10).map((x) => x.t),
      neverObserved: withSig.filter((x) => !x.s).length,
      frequentlySkipped: withSig.filter((x) => x.s && x.s.plays >= 2 && x.s.skips / x.s.plays >= 0.5).sort((a, b) => b.s.skips - a.s.skips).slice(0, 10).map((x) => x.t),
      mostPlayed: withSig.filter((x) => x.s).sort((a, b) => b.s.plays - a.s.plays).slice(0, 10).map((x) => ({ track: x.t, plays: x.s.plays }))
    };
  }
  function analyzeQueue(tracks, signals, now, recentHours = 6) {
    const seen = /* @__PURE__ */ new Map();
    const artistCounts = /* @__PURE__ */ new Map();
    let totalMs = 0;
    const recent = [];
    for (const t2 of tracks) {
      totalMs += t2.durationMs;
      seen.set(t2.uri, (seen.get(t2.uri) ?? 0) + 1);
      const a = t2.artists[0]?.name ?? "";
      artistCounts.set(a, (artistCounts.get(a) ?? 0) + 1);
      const lp = signals.get(t2.uri)?.lastPlayed;
      if (lp && now - lp < recentHours * 36e5) recent.push(t2);
    }
    return {
      totalMs,
      duplicates: [...seen.entries()].filter(([, n]) => n > 1).map(([uri, n]) => ({ uri, n })),
      artists: [...artistCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      recentlyPlayed: recent
    };
  }

  // src/queue/center.ts
  var PlaybackCenter = class {
    scope = new Scope("playback-center");
    root = null;
    bodyEl = null;
    tabBtns = /* @__PURE__ */ new Map();
    activeTab;
    nativeMode = false;
    mounting = false;
    sidebarObserver = null;
    clock = new ProgressClock();
    lyricsTrackUri = "";
    lyricsData = null;
    lyricEls = [];
    manualScroll = false;
    resumeBtn = null;
    syncTimer = null;
    lastActiveIdx = -2;
    platform;
    store;
    history;
    layout;
    cb;
    constructor(platform, store, history, layout, cb) {
      this.platform = platform;
      this.store = store;
      this.history = history;
      this.layout = layout;
      this.cb = cb;
      this.activeTab = store.get().centerDefaultTab;
    }
    init() {
      this.syncMount();
      this.scope.add(this.store.events.on("change", ({ keys }) => {
        if (keys.includes("centerEnabled")) this.syncMount();
      }));
      this.scope.add(this.platform.events.on("song", (snap) => {
        this.lyricsTrackUri = "";
        this.lyricsData = null;
        this.clock.set(this.platform.progress(), !snap.isPaused);
        this.renderActive();
      }));
      this.scope.add(this.platform.events.on("playpause", (snap) => {
        this.clock.set(this.platform.progress(), !snap.isPaused);
        if (this.activeTab === "now" && !this.platform.snapshot().track) this.renderActive();
      }));
      this.scope.add(this.platform.events.on("progress", (ms) => {
        this.clock.set(ms, !this.platform.snapshot().isPaused);
        if (this.activeTab === "lyrics") this.tickLyrics();
      }));
      this.scope.add(this.platform.events.on("queue", () => {
        if (this.activeTab === "queue" || this.activeTab === "now") this.renderActive();
      }));
      this.scope.interval(() => {
        if (!this.store.get().centerEnabled || this.mounting) return;
        const host = q("rightSidebar");
        if (host && (!this.root || !this.root.isConnected || this.root.parentNode !== host)) this.syncMount();
      }, 1500);
      this.scope.timeout(() => {
        if (this.root && !this.nativeMode) {
          this.platform.refreshQueue().catch(() => {
          });
          if (this.platform.snapshot().track) this.renderActive();
        }
      }, 800);
    }
    openTab(tab) {
      if (tab) this.activeTab = tab;
      this.nativeMode = false;
      if (this.store.get().rightCollapsed) this.store.update({ rightCollapsed: false });
      this.syncMount();
      this.root?.classList.remove("is-native-mode");
      if (this.bodyEl) this.bodyEl.style.display = "";
      this.updateTabButtons();
      this.renderActive();
    }
    setCenterActiveAttr(active) {
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-ob-center-active", active ? "true" : "false");
      }
    }
    toggleNativeMode(force) {
      this.nativeMode = force !== void 0 ? force : !this.nativeMode;
      this.root?.classList.toggle("is-native-mode", this.nativeMode);
      this.setCenterActiveAttr(!this.nativeMode && !!this.root?.isConnected);
      if (this.bodyEl) this.bodyEl.style.display = this.nativeMode ? "none" : "";
      if (this.nativeMode) {
        this.stopLyricsSync();
        if (this.activeTab === "queue") this.platform.clickNative("nativeQueueButton");
        else this.platform.clickNative("nativeNpvButton");
      } else {
        this.renderActive();
      }
      this.updateTabButtons();
    }
    syncMount() {
      if (!this.store.get().centerEnabled) {
        this.unmount();
        return;
      }
      const host = q("rightSidebar");
      if (!host) {
        this.setCenterActiveAttr(false);
        return;
      }
      if (this.root?.isConnected && this.root.parentNode === host) {
        this.setCenterActiveAttr(!this.nativeMode);
        return;
      }
      if (this.mounting) return;
      this.mounting = true;
      try {
        this.tabBtns.clear();
        const mkTab = (id, ic, label) => {
          const b = h("button", { type: "button", role: "tab", class: "ob-center-tab", title: label, "aria-label": label, "aria-selected": "false", onClick: () => {
            this.nativeMode = false;
            this.activeTab = id;
            this.root?.classList.remove("is-native-mode");
            this.setCenterActiveAttr(true);
            if (this.bodyEl) this.bodyEl.style.display = "";
            this.updateTabButtons();
            this.renderActive();
          } }, icon(ic, { size: 20 }));
          this.tabBtns.set(id, b);
          return b;
        };
        const tabs = h(
          "div",
          { class: "ob-center-tabs", role: "tablist" },
          mkTab("now", "album", t("center_tab_now")),
          mkTab("lyrics", "lyrics", t("center_tab_lyrics")),
          mkTab("queue", "queue", t("center_tab_queue"))
        );
        const actions = h(
          "div",
          { class: "ob-center-head-actions" },
          IconButton("cinematic", t("center_open_cinematic"), () => this.cb.openCinematic(), { size: 16 }),
          IconButton("swap", t("layout_swap"), () => this.layout.swapSidebars(), { size: 16 }),
          IconButton("fullscreen", t("layout_right_expand"), () => this.layout.toggleMaximize("right"), { size: 16 }),
          IconButton("rightClose", t("layout_right_collapse"), () => this.layout.toggleRight(), { size: 16 })
        );
        const head = h("div", { class: "ob-center-head", title: t("layout_swap") }, tabs, actions);
        head.addEventListener("pointerdown", (e) => this.layout.startHeaderDockDrag("right", e));
        this.bodyEl = h("div", { class: "ob-center-body", role: "tabpanel" });
        this.root = h(
          "aside",
          { class: `ob-center${this.nativeMode ? " is-native-mode" : ""}`, "aria-label": t("center_title") },
          head,
          this.bodyEl
        );
        host.prepend(this.root);
        this.wireDrop(this.root);
        this.setCenterActiveAttr(!this.nativeMode);
        this.updateTabButtons();
        this.renderActive();
        if (!this.sidebarObserver && typeof MutationObserver !== "undefined") {
          this.sidebarObserver = this.scope.observe(host, { childList: true }, () => {
            if (!this.mounting && this.store.get().centerEnabled && (!this.root || !this.root.isConnected)) {
              this.syncMount();
            }
          });
        }
      } catch (err) {
        console.warn("[Obsidian] PlaybackCenter mount failed, restoring native panel", err);
        this.toggleNativeMode(true);
      } finally {
        this.mounting = false;
      }
    }
    /** Drop tracks / albums / playlists dragged from anywhere in Spotify onto the panel to append them to the queue. */
    wireDrop(root) {
      const has = (e) => [...e.dataTransfer?.types ?? []].some((x) => x === "text/x-spotify-tracks" || x === "text/x-spotify-context");
      const clear2 = () => root.classList.remove("is-drop");
      root.setAttribute("data-drop-label", t("center_drop_queue"));
      root.addEventListener("dragover", (e) => {
        if (!has(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        root.classList.add("is-drop");
      });
      root.addEventListener("dragleave", (e) => {
        if (e.target === root || !root.contains(e.relatedTarget)) clear2();
      });
      root.addEventListener("drop", async (e) => {
        if (!has(e)) return;
        e.preventDefault();
        clear2();
        const dt = e.dataTransfer;
        const split = (v) => v.split(/[\s,]+/).filter((x) => /^spotify:(track|episode):[A-Za-z0-9]+$/.test(x));
        let uris = split(dt?.getData("text/x-spotify-tracks") ?? "");
        if (!uris.length) {
          const ctx = dt?.getData("text/x-spotify-context") ?? "";
          if (/^spotify:(album|playlist):/.test(ctx)) {
            const tracks = await this.platform.contextTracks(ctx);
            uris = (tracks ?? []).map((x) => x.uri).slice(0, 100);
          }
        }
        if (!uris.length) {
          this.platform.notify(t("center_drop_none"), true);
          return;
        }
        const ok = await this.platform.addToQueue(uris);
        this.platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok);
      });
    }
    unmount() {
      this.stopLyricsSync();
      this.setCenterActiveAttr(false);
      this.root?.remove();
      this.root = null;
      this.bodyEl = null;
    }
    updateTabButtons() {
      for (const [id, btn] of this.tabBtns) {
        const active = !this.nativeMode && id === this.activeTab;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      }
    }
    renderActive() {
      if (!this.bodyEl || this.nativeMode) return;
      this.stopLyricsSync();
      try {
        if (this.activeTab === "now") this.renderNowPlaying(this.platform.snapshot(), this.platform.queue());
        else if (this.activeTab === "lyrics") this.renderLyrics(this.platform.snapshot());
        else this.renderQueue();
      } catch (err) {
        console.warn("[Obsidian] PlaybackCenter render failed, restoring native panel", err);
        this.toggleNativeMode(true);
      }
    }
    async renderNowPlaying(snap, queue2) {
      if (!this.bodyEl) return;
      clear(this.bodyEl);
      const tr = snap.track;
      if (!tr) {
        this.bodyEl.append(EmptyState("album", t("no_track_playing"), t("select_track_hint"), Button(t("center_native_fallback"), () => this.toggleNativeMode(true))));
        return;
      }
      const art = h("div", { class: "ob-np-art" }, tr.image ? h("img", { src: tr.image, alt: tr.album || tr.title }) : null);
      const title = h("h2", { class: "ob-np-title" }, tr.title || t("unknown_track"));
      const sub = h("p", { class: "ob-np-sub" }, `${artistLine(tr) || t("unknown_artist")}${tr.album ? ` · ${tr.album}` : ""}`);
      const go = (uri) => {
        const p = this.platform.uriToPath(uri);
        if (p) this.platform.navigate(p);
      };
      const artistAvatar = (uri) => {
        const ph = h("span", { class: "ob-np-link-ic is-round" }, icon("artist", { size: 20 }));
        this.platform.artistImage(uri).then((src) => {
          if (src && ph.isConnected) ph.replaceWith(h("img", { class: "ob-np-link-art is-round", src, alt: "" }));
        });
        return ph;
      };
      const compact = new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 });
      const bioBox = h("div", { class: "ob-np-bio", hidden: true });
      const artistRows = tr.artists.filter((a) => a.uri).map((a) => {
        const sub2 = h("span", { class: "ob-np-link-sub" });
        const nameEl = h("span", { class: "ob-np-link-name" }, a.name);
        if (tr.artists.length === 1) {
          this.platform.artistInfo(a.uri).then((info) => {
            if (!info || !nameEl.isConnected) return;
            if (info.verified) nameEl.append(" ", icon("check", { size: 16 }));
            if (info.monthlyListeners !== null) sub2.textContent = t("center_monthly", { n: compact.format(info.monthlyListeners) });
            if (info.bio) {
              const txt = h("p", { class: "ob-np-bio-text" }, info.bio);
              const more = h("button", { type: "button", class: "ob-np-bio-more" }, t("center_bio_more"));
              more.addEventListener("click", () => {
                const open = txt.classList.toggle("is-open");
                more.textContent = open ? t("center_bio_less") : t("center_bio_more");
              });
              bioBox.append(h("div", { class: "ob-np-link-kicker" }, t("center_bio")), txt, more);
              bioBox.hidden = false;
            }
          });
        }
        return h(
          "button",
          { type: "button", class: "ob-np-link", title: a.name, onClick: () => go(a.uri) },
          artistAvatar(a.uri),
          h("span", { class: "ob-np-link-text" }, h("span", { class: "ob-np-link-kicker" }, t("center_artist")), nameEl, sub2),
          icon("chevronRight", { size: 20 })
        );
      });
      const albumSub = h("span", { class: "ob-np-link-sub" });
      if (tr.albumUri) {
        this.platform.albumInfo(tr.albumUri).then((info) => {
          if (!info || !albumSub.isConnected) return;
          const typeLbl = { ALBUM: t("album_type_album"), SINGLE: t("album_type_single"), EP: "EP", COMPILATION: t("album_type_compilation") }[info.type] ?? "";
          const parts = [info.year ? String(info.year) : "", typeLbl, info.tracks ? tp("tracks", info.tracks) : "", info.durationMs ? formatDuration(info.durationMs, locale()) : ""].filter(Boolean);
          albumSub.textContent = parts.join(" · ");
        });
      }
      const albumRow = tr.albumUri && tr.album ? h(
        "button",
        { type: "button", class: "ob-np-link", title: tr.album, onClick: () => go(tr.albumUri) },
        tr.image ? h("img", { class: "ob-np-link-art", src: tr.image, alt: "" }) : h("span", { class: "ob-np-link-ic" }, icon("album", { size: 20 })),
        h("span", { class: "ob-np-link-text" }, h("span", { class: "ob-np-link-kicker" }, t("center_album")), h("span", { class: "ob-np-link-name" }, tr.album), albumSub),
        icon("chevronRight", { size: 20 })
      ) : null;
      const artistChips = tr.artists.filter((a) => a.uri).map((a) => h(
        "button",
        { type: "button", class: "ob-np-chip", title: a.name, onClick: () => go(a.uri) },
        artistAvatar(a.uri),
        h("span", { class: "ob-np-chip-name" }, a.name)
      ));
      const artistBlock = artistRows.length > 1 ? h("div", { class: "ob-np-artists" }, h("span", { class: "ob-np-link-kicker" }, t("center_artist")), h("div", { class: "ob-np-chips" }, ...artistChips)) : artistRows[0] ?? null;
      const cfgC = this.store.get();
      const links = h("div", { class: "ob-np-links" }, cfgC.centerShowArtist ? artistBlock : null, cfgC.centerShowAlbum ? albumRow : null, cfgC.centerShowArtist ? bioBox : null);
      const nextTrack = this.store.get().centerShowNext ? queue2.model.next : null;
      const upNextCard = nextTrack ? h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("center_up_next")),
        this.renderQueueRow(nextTrack, false, -1, [])
      ) : null;
      this.bodyEl.append(art, h("div", null, title, sub), links);
      if (upNextCard) this.bodyEl.append(upNextCard);
    }
    async renderLyrics(snap) {
      if (!this.bodyEl) return;
      clear(this.bodyEl);
      this.lyricEls = [];
      this.manualScroll = false;
      this.lastActiveIdx = -2;
      const tr = snap.track;
      if (!tr) {
        this.bodyEl.append(EmptyState("lyrics", t("no_track_playing")));
        return;
      }
      this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_loading")));
      const uri = tr.uri;
      const res = this.lyricsTrackUri === uri && this.lyricsData ? this.lyricsData : await this.platform.lyrics(uri);
      if (!this.bodyEl || this.activeTab !== "lyrics" || this.platform.snapshot().track?.uri !== uri) return;
      this.lyricsTrackUri = uri;
      this.lyricsData = res;
      clear(this.bodyEl);
      if (res.status !== "synced" && res.status !== "unsynced") {
        if (res.status === "none") return void this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_none")));
        if (res.status === "error") return void this.bodyEl.append(EmptyState("error", t("center_lyrics_error")));
        return void this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_unavailable")));
      }
      const header = h(
        "div",
        { style: "display:flex;align-items:center;justify-content:space-between;gap:8px" },
        h("span", { class: "ob-badge" }, res.status === "unsynced" ? t("center_lyrics_unsynced") : t("spotify_data_badge")),
        Button(t("center_open_cinematic"), () => this.cb.openCinematic(), { variant: "ghost", iconName: "cinematic" })
      );
      const list = h("div", { class: "ob-lyrics-list" });
      for (const line of res.lines) {
        const btn = h("button", { type: "button", class: "ob-lyric-line", onClick: () => {
          if (res.status === "synced") {
            this.platform.seek(line.startMs);
            this.manualScroll = false;
            if (this.resumeBtn) this.resumeBtn.style.display = "none";
          }
        } }, line.text.trim() || `♪ ${t("center_lyrics_instrumental")}`);
        this.lyricEls.push(btn);
        list.append(btn);
      }
      this.resumeBtn = Button(t("center_lyrics_resume"), () => {
        this.manualScroll = false;
        if (this.resumeBtn) this.resumeBtn.style.display = "none";
        this.lastActiveIdx = -2;
        this.tickLyrics();
      }, { variant: "primary", iconName: "refresh" });
      this.resumeBtn.classList.add("ob-lyrics-resume");
      this.resumeBtn.style.display = "none";
      this.bodyEl.onwheel = () => {
        if (res.status === "synced" && !this.manualScroll) {
          this.manualScroll = true;
          if (this.resumeBtn) this.resumeBtn.style.display = "";
        }
      };
      this.bodyEl.append(header, list, this.resumeBtn);
      if (res.status === "synced") {
        this.tickLyrics();
        this.syncTimer = this.scope.interval(() => this.tickLyrics(), 250);
      }
    }
    tickLyrics() {
      if (!this.lyricsData || this.lyricsData.status !== "synced" || !this.lyricEls.length) return;
      const ms = this.clock.get();
      const idx = activeLineIndex(this.lyricsData.lines, ms, this.store.get().cinematicOffsetMs);
      if (idx === this.lastActiveIdx) return;
      this.lastActiveIdx = idx;
      this.lyricEls.forEach((el, i) => {
        el.classList.toggle("is-active", i === idx);
        el.classList.toggle("is-passed", idx >= 0 && i < idx);
      });
      if (!this.manualScroll && idx >= 0 && !isInstrumental(this.lyricsData.lines, idx, ms)) {
        const el = this.lyricEls[idx];
        const box = this.bodyEl;
        if (el && box) box.scrollTo({ top: el.offsetTop - box.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
      }
    }
    stopLyricsSync() {
      this.syncTimer?.();
      this.syncTimer = null;
    }
    async renderQueue() {
      if (!this.bodyEl) return;
      clear(this.bodyEl);
      this.bodyEl.append(EmptyState("queue", t("loading")));
      const [qSnap, signals] = await Promise.all([this.platform.refreshQueue(), this.history.getSignals()]);
      if (!this.bodyEl || this.activeTab !== "queue" || this.nativeMode) return;
      clear(this.bodyEl);
      const caps = this.platform.capabilities();
      const analysis = analyzeQueue(qSnap.next, signals, Date.now(), this.store.get().shuffleWeights.recentExclusionHours);
      const userQueued = qSnap.model.queued;
      const contextNext = [...qSnap.model.context, ...qSnap.model.autoplay];
      const summary = h(
        "div",
        { class: "ob-queue-summary" },
        h(
          "div",
          { style: "display:flex;flex-wrap:wrap;gap:6px;align-items:center" },
          qSnap.next.length > 0 ? h("span", { class: "ob-badge" }, `${t("center_queue_duration")}: ${formatDuration(analysis.totalMs, locale())}`) : null,
          analysis.duplicates.length ? h("span", { class: "ob-badge is-warn" }, t("center_queue_duplicates_warn", { n: analysis.duplicates.length })) : null,
          analysis.recentlyPlayed.length ? h("span", { class: "ob-badge is-warn" }, t("center_queue_recent_warn", { n: analysis.recentlyPlayed.length })) : null
        ),
        h(
          "div",
          { style: "display:flex;gap:6px" },
          Button(t("center_queue_smart_btn"), () => this.cb.openShufflePreview(), { variant: "primary", iconName: "smartShuffle" }),
          caps.queueClear && userQueued.length > 0 ? IconButton("delete", t("center_queue_clear"), async () => {
            if (await confirmDialog(t("center_queue_clear"), t("center_queue_clear_confirm"), true)) {
              if (await this.platform.clearQueue()) this.platform.notify(t("center_queue_cleared"));
            }
          }, { size: 16 }) : null
        )
      );
      this.bodyEl.append(summary);
      if (qSnap.next.length === 0) {
        this.bodyEl.append(EmptyState(
          "queue",
          t("center_queue_empty"),
          !caps.queueRead ? t("center_queue_unsupported") : void 0,
          Button(t("center_native_fallback"), () => this.toggleNativeMode(true))
        ));
        return;
      }
      if (userQueued.length > 0) {
        this.bodyEl.append(h("div", { class: "ob-card-title" }, `${t("center_queue_user")} (${tp("tracks", userQueued.length)})`));
        userQueued.slice(0, 60).forEach((tr, idx) => this.bodyEl.append(this.renderQueueRow(tr, true, idx, userQueued)));
      }
      if (contextNext.length > 0) {
        this.bodyEl.append(h("div", { class: "ob-card-title" }, `${t("center_queue_context")} (${tp("tracks", contextNext.length)})`));
        contextNext.slice(0, 60).forEach((tr) => this.bodyEl.append(this.renderQueueRow(tr, false, -1, [])));
      }
    }
    dragIdx = -1;
    renderQueueRow(tr, editable, idx, list) {
      const caps = this.platform.capabilities();
      const actions = editable ? h(
        "div",
        { class: "ob-queue-actions" },
        caps.queueReorder && idx > 0 ? IconButton("collapse", t("center_queue_move_up"), () => this.platform.moveInQueue(tr, list[idx - 1]), { size: 16 }) : null,
        caps.queueRemove ? IconButton("close", t("center_queue_remove"), () => this.platform.removeFromQueue([tr]), { size: 16 }) : null
      ) : null;
      const row = h(
        "div",
        { class: `ob-queue-row${editable && caps.queueReorder ? " is-draggable" : ""}`, title: tr.title },
        tr.image ? h("img", { src: tr.image, alt: "", loading: "lazy", draggable: "false" }) : h("img", { alt: "", draggable: "false" }),
        h(
          "div",
          { class: "ob-queue-meta" },
          h("div", { class: "ob-queue-title" }, tr.title || t("unknown_track")),
          h("div", { class: "ob-queue-artist" }, artistLine(tr) || t("unknown_artist"))
        ),
        tr.durationMs ? h("span", { class: "ob-queue-dur" }, formatClock(tr.durationMs)) : null,
        actions
      );
      if (editable && caps.queueReorder) {
        row.draggable = true;
        row.addEventListener("dragstart", (e) => {
          e.dataTransfer?.setData("text/plain", tr.uid ?? tr.uri);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
          row.classList.add("is-dragging");
          this.dragIdx = idx;
        });
        row.addEventListener("dragend", () => {
          row.classList.remove("is-dragging");
          this.bodyEl?.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
          this.dragIdx = -1;
        });
        row.addEventListener("dragover", (e) => {
          if (this.dragIdx < 0 || this.dragIdx === idx) return;
          e.preventDefault();
          const r = row.getBoundingClientRect();
          const after = e.clientY > r.top + r.height / 2;
          row.classList.toggle("is-drop-after", after);
          row.classList.toggle("is-drop-before", !after);
        });
        row.addEventListener("dragleave", () => row.classList.remove("is-drop-before", "is-drop-after"));
        row.addEventListener("drop", (e) => {
          e.preventDefault();
          const from = this.dragIdx;
          const after = row.classList.contains("is-drop-after");
          row.classList.remove("is-drop-before", "is-drop-after");
          if (from < 0 || from === idx) return;
          const moving = list[from];
          const before = after ? list[idx + 1] ?? null : tr;
          if (!moving || before === moving) return;
          void this.platform.moveInQueue(moving, before);
        });
      }
      return row;
    }
    dispose() {
      this.unmount();
      this.scope.dispose();
    }
  };

  // src/cinematic/cinematic.ts
  var CinematicView = class {
    root = null;
    scope = null;
    clock = new ProgressClock();
    prevFocus = null;
    idleTimer = null;
    lyricsData = null;
    lineEls = [];
    lastLineIdx = -2;
    durationMs = 0;
    // Cached refs
    bgImg;
    artImg;
    clockEl;
    titleEl;
    artistEl;
    lyricsEl;
    playIcon;
    elapsedEl;
    totalEl;
    seekInput;
    volInput;
    platform;
    store;
    constructor(platform, store) {
      this.platform = platform;
      this.store = store;
    }
    get isOpen() {
      return !!this.root;
    }
    toggle() {
      if (this.root) this.close();
      else this.open();
    }
    open() {
      if (this.root || typeof document === "undefined") return;
      this.prevFocus = document.activeElement;
      this.scope = new Scope("cinematic");
      const cfg = this.store.get();
      this.bgImg = h("img", { class: "ob-cine-bg-img", alt: "" });
      this.artImg = h("img", { alt: "" });
      this.clockEl = h("div", { class: "ob-cine-clock" }, h("span", { class: "ob-cine-clock-time" }, this.formatWallClock()), h("span", { class: "ob-cine-clock-date" }, this.formatWallDate()));
      this.titleEl = h("h1", { class: "ob-cine-title" }, t("no_track_playing"));
      this.artistEl = h("p", { class: "ob-cine-artist" }, "");
      this.lyricsEl = h("div", { class: "ob-cine-lyrics" });
      const modeSelect = Select(
        cfg.cinematicMode,
        ENUMS.cinematicMode.map((m) => [m, t(`cine_mode_${m}`)]),
        t("s_cineMode"),
        (v) => {
          this.store.update({ cinematicMode: v });
          if (this.root) setAttr(this.root, "data-mode", v);
        }
      );
      const bgSelect = Select(
        cfg.cinematicBg,
        ENUMS.cinematicBg.map((b) => [b, t(`cine_bg_${b}`)]),
        t("s_cineBg"),
        (v) => {
          this.store.update({ cinematicBg: v });
          if (this.root) setAttr(this.root, "data-bg", v);
        }
      );
      const fsBtn = IconButton("fullscreen", t("dock_fullscreen"), () => {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {
        });
        else this.root?.requestFullscreen?.().catch(() => {
        });
      }, { size: 24 });
      const exitBtn = IconButton("close", t("cine_exit"), () => this.close(), { size: 24 });
      const top = h(
        "header",
        { class: "ob-cine-top" },
        h("div", { class: "ob-cine-pills" }, modeSelect, bgSelect),
        h("div", { class: "ob-cine-pills" }, fsBtn, exitBtn)
      );
      const left = h(
        "div",
        { class: "ob-cine-left" },
        this.clockEl,
        h("div", { class: "ob-cine-art" }, this.artImg),
        h("div", { class: "ob-cine-meta" }, this.titleEl, this.artistEl)
      );
      this.playIcon = icon("play", { size: 32, fill: true });
      const playBtn = h("button", { type: "button", class: "ob-cine-play", "aria-label": t("dock_play"), onClick: () => this.platform.togglePlay() }, this.playIcon);
      const controls = h(
        "div",
        { class: "ob-cine-controls" },
        IconButton("shuffle", t("dock_shuffle"), () => this.platform.toggleShuffle(), { size: 24 }),
        IconButton("prev", t("dock_prev"), () => this.platform.prev(), { size: 28, fill: true }),
        playBtn,
        IconButton("next", t("dock_next"), () => this.platform.next(), { size: 28, fill: true }),
        IconButton("repeat", t("dock_repeat_off"), () => this.platform.cycleRepeat(), { size: 24 })
      );
      this.elapsedEl = h("span", { class: "ob-dock-time" }, "0:00");
      this.totalEl = h("span", { class: "ob-dock-time is-right" }, "0:00");
      this.seekInput = h("input", { type: "range", class: "ob-seek", min: 0, max: 1e3, value: 0, "aria-label": t("dock_seek") });
      this.seekInput.addEventListener("change", () => {
        const ms = Number(this.seekInput.value) / 1e3 * this.durationMs;
        this.platform.seek(ms);
        this.clock.set(ms, !this.platform.snapshot().isPaused);
      });
      this.volInput = h("input", { type: "range", class: "ob-seek ob-dock-vol-slider", min: 0, max: 100, value: Math.round(this.platform.snapshot().volume * 100), "aria-label": t("dock_volume") });
      this.volInput.addEventListener("input", () => this.platform.setVolume(Number(this.volInput.value) / 100));
      const foot = h(
        "footer",
        { class: "ob-cine-foot" },
        h("div", { class: "ob-dock-seek-row" }, this.elapsedEl, this.seekInput, this.totalEl),
        h(
          "div",
          { class: "ob-cine-foot-row" },
          h("div", null),
          controls,
          h(
            "div",
            { style: "display:flex;justify-content:flex-end;align-items:center;gap:8px" },
            IconButton("volume", t("dock_mute"), () => this.platform.toggleMute(), { size: 20 }),
            this.volInput
          )
        )
      );
      this.root = h("section", {
        class: "ob-cine",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": t("nav_cinematic"),
        "data-mode": cfg.cinematicMode,
        "data-bg": cfg.cinematicBg,
        "data-align": cfg.cinematicAlign
      }, h("div", { class: "ob-cine-bg" }, this.bgImg), top, h("div", { class: "ob-cine-stage" }, left, this.lyricsEl), foot);
      const wake = () => this.resetIdle();
      this.scope.on(this.root, "mousemove", wake);
      this.scope.on(document, "keydown", (e) => {
        wake();
        if (e.key === "Escape") {
          e.preventDefault();
          this.close();
        } else if (e.key === " " && e.target?.tagName !== "SELECT") {
          e.preventDefault();
          this.platform.togglePlay();
        }
      });
      this.scope.add(this.platform.events.on("song", (s) => this.syncTrack(s)));
      this.scope.add(this.platform.events.on("playpause", (s) => this.syncPlayState(s)));
      this.scope.add(this.platform.events.on("progress", (ms) => this.clock.set(ms, !this.platform.snapshot().isPaused)));
      this.scope.interval(() => this.tick(), 200);
      document.body.append(this.root);
      document.documentElement.classList.add("ob-cine-open");
      this.syncTrack(this.platform.snapshot());
      this.resetIdle();
      exitBtn.focus();
      if (cfg.cinematicFullscreen && !document.fullscreenElement) {
        this.root.requestFullscreen?.().catch(() => {
        });
      }
    }
    async syncTrack(snap) {
      if (!this.root) return;
      this.syncPlayState(snap);
      const tr = snap.track;
      this.durationMs = tr?.durationMs || this.platform.duration();
      if (!tr) {
        setText(this.titleEl, t("no_track_playing"));
        setText(this.artistEl, "");
        clear(this.lyricsEl);
        return;
      }
      if (tr.image) {
        this.artImg.src = tr.image;
        this.bgImg.src = tr.image;
      }
      setText(this.titleEl, tr.title || t("unknown_track"));
      setText(this.artistEl, artistLine(tr) || t("unknown_artist"));
      const uri = tr.uri;
      clear(this.lyricsEl);
      this.lineEls = [];
      this.lastLineIdx = -2;
      this.lyricsEl.append(h("div", { class: "ob-cine-line is-active" }, t("center_lyrics_loading")));
      const res = await this.platform.lyrics(uri);
      if (!this.root || this.platform.snapshot().track?.uri !== uri) return;
      this.lyricsData = res;
      clear(this.lyricsEl);
      if (res.status !== "synced" && res.status !== "unsynced") {
        const msg = res.status === "none" ? t("center_lyrics_none") : res.status === "error" ? t("center_lyrics_error") : t("center_lyrics_unavailable");
        return void this.lyricsEl.append(h("div", { class: "ob-cine-line is-active" }, msg));
      }
      for (const line of res.lines) {
        const btn = h("button", { type: "button", class: "ob-cine-line", onClick: () => {
          if (res.status === "synced") this.platform.seek(line.startMs);
        } });
        if (line.syllables?.length) {
          for (const s of line.syllables) btn.append(h("span", { class: "ob-cine-syl" }, s.text));
        } else {
          btn.textContent = line.text.trim() || "♪";
        }
        this.lineEls.push(btn);
        this.lyricsEl.append(btn);
      }
      this.tick();
    }
    syncPlayState(snap) {
      this.clock.set(this.platform.progress(), !snap.isPaused);
      setIcon(this.playIcon, snap.isPaused ? "play" : "pause", true);
    }
    ctlSig = "";
    /** Mirrors native shuffle/repeat/play state onto the island (Spotify emits no events for shuffle/repeat). */
    syncControls() {
      if (!this.root) return;
      const s = this.platform.snapshot();
      const sig = `${s.isPaused}|${s.shuffle}|${s.repeat}`;
      if (sig === this.ctlSig) return;
      this.ctlSig = sig;
      const btns = this.root.querySelectorAll(".ob-cine-controls > button");
      const [shuf, , play, , rep] = [btns[0], btns[1], btns[2], btns[3], btns[4]];
      setIcon(this.playIcon, s.isPaused ? "play" : "pause", true);
      if (play) play.setAttribute("aria-label", s.isPaused ? t("dock_play") : t("dock_pause"));
      if (shuf) {
        shuf.classList.toggle("is-active", s.shuffle);
        shuf.setAttribute("aria-pressed", String(s.shuffle));
      }
      if (rep) {
        const svg = rep.querySelector("svg");
        if (svg) setIcon(svg, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
        rep.classList.toggle("is-active", s.repeat > 0);
        rep.setAttribute("aria-pressed", String(s.repeat > 0));
        rep.setAttribute("aria-label", s.repeat === 2 ? t("dock_repeat_track") : s.repeat === 1 ? t("dock_repeat_context") : t("dock_repeat_off"));
      }
    }
    tick() {
      if (!this.root) return;
      this.syncControls();
      const timeEl = this.clockEl.querySelector(".ob-cine-clock-time");
      const dateEl = this.clockEl.querySelector(".ob-cine-clock-date");
      if (timeEl) setText(timeEl, this.formatWallClock());
      if (dateEl) {
        dateEl.hidden = !this.store.get().cinematicClockDate;
        setText(dateEl, this.formatWallDate());
      }
      const ms = this.clock.get();
      const pct = this.durationMs > 0 ? Math.min(100, ms / this.durationMs * 100) : 0;
      this.seekInput.value = String(Math.round(pct * 10));
      this.seekInput.style.setProperty("--ob-pct", `${pct.toFixed(1)}%`);
      setText(this.elapsedEl, formatClock(ms));
      setText(this.totalEl, formatClock(this.durationMs));
      if (this.lyricsData?.status === "synced" && this.lineEls.length) {
        const off = this.store.get().cinematicOffsetMs;
        const idx = activeLineIndex(this.lyricsData.lines, ms, off);
        if (idx !== this.lastLineIdx) {
          this.lastLineIdx = idx;
          this.lineEls.forEach((el, i) => el.classList.toggle("is-active", i === idx));
          if (idx >= 0) {
            const el = this.lineEls[idx];
            const box = this.lyricsEl;
            if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
          }
        }
        if (idx >= 0 && this.lyricsData.lines[idx].syllables) {
          const sIdx = activeSyllable(this.lyricsData.lines[idx], ms + off);
          const spans = this.lineEls[idx].children;
          for (let i = 0; i < spans.length; i++) spans[i].classList.toggle("is-lit", i <= sIdx);
        }
      }
    }
    formatWallClock() {
      const c = this.store.get();
      const d = /* @__PURE__ */ new Date();
      const pad = (n) => String(n).padStart(2, "0");
      let hh = d.getHours();
      let suffix = "";
      if (c.cinematicClockFormat === "12h") {
        suffix = hh >= 12 ? " PM" : " AM";
        hh = hh % 12 || 12;
      }
      return `${c.cinematicClockFormat === "12h" ? hh : pad(hh)}:${pad(d.getMinutes())}${c.cinematicClockSeconds ? `:${pad(d.getSeconds())}` : ""}${suffix}`;
    }
    formatWallDate() {
      return (/* @__PURE__ */ new Date()).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
    }
    resetIdle() {
      if (!this.root) return;
      this.root.classList.remove("is-idle");
      if (this.idleTimer) clearTimeout(this.idleTimer);
      const sec = this.store.get().cinematicIdleSec;
      if (sec > 0) {
        this.idleTimer = setTimeout(() => this.root?.classList.add("is-idle"), sec * 1e3);
      }
    }
    close() {
      document.documentElement.classList.remove("ob-cine-open");
      if (this.idleTimer) {
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
      }
      if (document.fullscreenElement === this.root) document.exitFullscreen?.().catch(() => {
      });
      this.scope?.dispose();
      this.scope = null;
      this.root?.remove();
      this.root = null;
      this.prevFocus?.focus?.();
      this.prevFocus = null;
    }
    dispose() {
      this.close();
    }
  };

  // src/navigation/palette.ts
  var CommandPalette = class {
    backdrop = null;
    prevFocus = null;
    recentIds = [];
    deps;
    constructor(deps) {
      this.deps = deps;
    }
    get isOpen() {
      return !!this.backdrop;
    }
    toggle() {
      if (this.backdrop) this.close();
      else this.open();
    }
    buildCommands() {
      const { store, platform, layout } = this.deps;
      const cfg = store.get();
      const sc = cfg.shortcuts;
      const cmds = [
        { id: "open-settings", label: t("palette_cmd_settings"), category: t("palette_cat_intelligence"), icon: "settings", shortcut: sc.settings, run: () => this.deps.openSettings() },
        { id: "open-history", label: t("palette_cmd_history"), category: t("palette_cat_intelligence"), icon: "history", shortcut: sc.history, run: () => this.deps.openHistory() },
        { id: "open-cinematic", label: t("palette_cmd_cinematic"), category: t("palette_cat_intelligence"), icon: "cinematic", shortcut: sc.cinematic, run: () => this.deps.openCinematic() },
        { id: "toggle-center", label: t("palette_cmd_center"), category: t("palette_cat_intelligence"), icon: "center", shortcut: sc.center, run: () => this.deps.toggleCenter() },
        { id: "swap-sidebars", label: t("palette_cmd_swap"), category: t("palette_cat_appearance"), icon: "swap", run: () => layout.swapSidebars() },
        { id: "reset-layout", label: t("palette_cmd_reset_layout"), category: t("palette_cat_appearance"), icon: "reset", run: () => {
          layout.resetLayout();
          platform.notify(t("layout_reset_done"));
        } },
        { id: "toggle-focus", label: t("palette_cmd_focus"), category: t("palette_cat_intelligence"), icon: "focus", shortcut: sc.focus, run: () => this.deps.toggleFocus() },
        { id: "shuffle-preview", label: t("palette_cmd_shuffle_preview"), category: t("palette_cat_intelligence"), icon: "smartShuffle", shortcut: sc.shuffle, run: () => this.deps.openShufflePreview() },
        { id: "playlist-intel", label: t("palette_cmd_playlist_intel"), category: t("palette_cat_intelligence"), icon: "insights", run: () => this.deps.openPlaylistIntel() },
        { id: "open-sleep", label: t("palette_cmd_sleep"), category: t("palette_cat_intelligence"), icon: "timer", run: () => this.deps.openSettings("sleep") },
        { id: "open-privacy", label: t("palette_cmd_privacy"), category: t("palette_cat_intelligence"), icon: "privacy", run: () => this.deps.openSettings("privacy") },
        { id: "open-diag", label: t("palette_cmd_diagnostics"), category: t("palette_cat_intelligence"), icon: "diagnostics", run: () => this.deps.openSettings("diagnostics") },
        { id: "nav-home", label: t("palette_cmd_home"), category: t("palette_cat_nav"), icon: "home", run: () => platform.navigate("/") },
        { id: "nav-search", label: t("palette_cmd_search"), category: t("palette_cat_nav"), icon: "search", run: () => platform.navigate("/search") },
        { id: "nav-library", label: t("palette_cmd_library"), category: t("palette_cat_nav"), icon: "library", run: () => platform.navigate("/collection/tracks") },
        { id: "nav-queue", label: t("palette_cmd_queue"), category: t("palette_cat_nav"), icon: "queue", run: () => platform.navigate("/queue") },
        { id: "pb-toggle", label: t("palette_cmd_playpause"), category: t("palette_cat_playback"), icon: "play", run: () => platform.togglePlay() },
        { id: "pb-next", label: t("palette_cmd_next"), category: t("palette_cat_playback"), icon: "next", run: () => platform.next() },
        { id: "pb-prev", label: t("palette_cmd_prev"), category: t("palette_cat_playback"), icon: "prev", run: () => platform.prev() },
        { id: "pb-mute", label: t("palette_cmd_mute"), category: t("palette_cat_playback"), icon: "mute", run: () => platform.toggleMute() },
        { id: "perf-cycle", label: t("palette_cmd_perf_toggle"), category: t("palette_cat_appearance"), icon: "performance", run: () => {
          const modes = ENUMS.performanceMode;
          const next = modes[(modes.indexOf(store.get().performanceMode) + 1) % modes.length];
          store.update({ performanceMode: next });
          platform.notify(`${t("s_perfMode")}: ${t(`opt_perf_${next}`)}`);
        } }
      ];
      for (const name of [...Object.keys(BUILTIN_PRESETS), ...Object.keys(cfg.customPresets)]) {
        cmds.push({
          id: `preset-${name}`,
          label: t("palette_cmd_preset", { name: BUILTIN_PRESETS[name] ? t(`preset_${name}`) : name }),
          category: t("palette_cat_appearance"),
          icon: "presets",
          run: () => store.update({ preset: name, appearanceMode: "manual" })
        });
      }
      for (const mode of ENUMS.shuffleMode) {
        cmds.push({
          id: `shuffle-${mode}`,
          label: t("palette_cmd_shuffle", { name: t(`shuffle_mode_${mode}`) }),
          category: t("palette_cat_playback"),
          icon: "smartShuffle",
          run: () => store.update({ shuffleMode: mode })
        });
      }
      return cmds;
    }
    async open() {
      if (this.backdrop || typeof document === "undefined") return;
      this.prevFocus = document.activeElement;
      const baseCommands = this.buildCommands();
      let historyCommands = [];
      const input = h("input", { type: "search", class: "ob-palette-input", placeholder: t("palette_placeholder"), "aria-label": t("nav_palette") });
      const list = h("div", { class: "ob-palette-list", role: "listbox" });
      let filtered = [];
      let selected = 0;
      const execute = (cmd) => {
        this.recentIds = [cmd.id, ...this.recentIds.filter((x) => x !== cmd.id)].slice(0, 5);
        this.close();
        cmd.run();
      };
      const render = () => {
        clear(list);
        const qStr = input.value.trim();
        const all = qStr ? [...baseCommands, ...historyCommands] : baseCommands;
        if (!qStr) {
          const recents = this.recentIds.map((id) => baseCommands.find((c) => c.id === id)).filter((c) => !!c);
          const rest = baseCommands.filter((c) => !this.recentIds.includes(c.id));
          filtered = [...recents, ...rest].slice(0, 40);
        } else {
          filtered = all.map((c) => ({ c, s: Math.max(fuzzyScore(qStr, c.label), fuzzyScore(qStr, c.category) * 0.7) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 35).map((x) => x.c);
        }
        selected = Math.min(selected, Math.max(0, filtered.length - 1));
        if (!filtered.length) {
          list.append(h("div", { class: "ob-empty" }, t("palette_empty")));
          return;
        }
        let lastCat = "";
        filtered.forEach((cmd, idx) => {
          const cat = !qStr && this.recentIds.includes(cmd.id) ? t("palette_cat_recent") : cmd.category;
          if (cat !== lastCat) {
            lastCat = cat;
            list.append(h("div", { class: "ob-palette-cat" }, cat));
          }
          const item = h(
            "button",
            {
              type: "button",
              role: "option",
              class: `ob-palette-item${idx === selected ? " is-selected" : ""}`,
              "aria-selected": String(idx === selected),
              onClick: () => execute(cmd)
            },
            icon(cmd.icon, { size: 16 }),
            h("span", { class: "ob-palette-item-lbl" }, cmd.label),
            cmd.badge ? h("span", { class: "ob-badge" }, cmd.badge) : null,
            cmd.shortcut ? h("span", { class: "ob-kbd" }, cmd.shortcut) : null
          );
          list.append(item);
        });
      };
      input.addEventListener("input", () => {
        selected = 0;
        render();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selected = (selected + 1) % Math.max(1, filtered.length);
          render();
          list.querySelector(".is-selected")?.scrollIntoView?.({ block: "nearest" });
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selected = (selected - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length);
          render();
          list.querySelector(".is-selected")?.scrollIntoView?.({ block: "nearest" });
        } else if (e.key === "Enter" && filtered[selected]) {
          e.preventDefault();
          execute(filtered[selected]);
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.close();
        }
      });
      const dialog = h(
        "div",
        { class: "ob-palette", role: "dialog", "aria-modal": "true", "aria-label": t("nav_palette") },
        h("div", { class: "ob-palette-input-row" }, icon("search", { size: 20 }), input, h("span", { class: "ob-kbd" }, "ESC")),
        list
      );
      this.backdrop = h("div", { class: "ob-palette-backdrop" }, dialog);
      this.backdrop.addEventListener("click", (e) => {
        if (e.target === this.backdrop) this.close();
      });
      document.body.append(this.backdrop);
      render();
      input.focus();
      if (this.deps.history.db.supported) {
        const recent = await this.deps.history.db.query({ limit: 80 }).catch(() => []);
        const seen = /* @__PURE__ */ new Set();
        historyCommands = [];
        for (const ev of recent) {
          if (seen.has(ev.uri)) continue;
          seen.add(ev.uri);
          historyCommands.push({
            id: `hist-${ev.uri}`,
            label: `${ev.title} — ${ev.artists.map((a) => a.name).join(", ")}`,
            category: t("palette_cat_history"),
            icon: "history",
            badge: t("local_data_badge"),
            run: () => {
              if (ev.uri.startsWith("spotify:track:")) this.deps.platform.playInContext(ev.contextUri || ev.albumUri || ev.uri, ev.uri);
              else this.deps.openHistory();
            }
          });
        }
        if (this.backdrop && input.value.trim()) render();
      }
    }
    close() {
      this.backdrop?.remove();
      this.backdrop = null;
      this.prevFocus?.focus?.();
      this.prevFocus = null;
    }
    dispose() {
      this.close();
    }
  };

  // src/diagnostics/view.ts
  async function buildSanitizedReport(d) {
    const vers = d.platform.versions();
    const caps = d.platform.capabilities();
    const selectors = {};
    for (const k of Object.keys(SELECTORS)) selectors[k] = probe(k);
    const recordCount = d.history.db.supported ? await d.history.db.count().catch(() => null) : null;
    let storageMB = null;
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.usage !== void 0) storageMB = Math.round(est.usage / 1048576 * 100) / 100;
    } catch {
    }
    return {
      obsidianVersion: VERSION,
      schemaVersion: SCHEMA_VERSION,
      spicetifyVersion: vers.spicetify,
      spotifyVersion: vers.spotify,
      preset: d.cfg.preset,
      performanceMode: d.cfg.performanceMode,
      language: d.cfg.language,
      modules: [...d.profiler.modules.values()],
      capabilities: caps,
      selectors,
      counters: { ...counters },
      caches: { lyrics: d.platform.lyricsCacheSize(), artworkColors: d.theme.cacheSize() },
      historyRecords: recordCount,
      storageMB,
      profiling: d.cfg.profiling ? { longTasks: d.profiler.longTasks, avgFrameMs: d.profiler.avgFrameMs, memoryMB: d.profiler.memoryMB(), timings: Object.fromEntries(d.profiler.timings) } : "disabled",
      recentErrors: d.profiler.errors
    };
  }
  function renderDiagnosticsPanel(d) {
    const wrap = h("div", { style: "display:flex;flex-direction:column;gap:16px" });
    const vers = d.platform.versions();
    const caps = d.platform.capabilities();
    const mem = d.profiler.memoryMB();
    const row = (label, value) => h("div", { class: "ob-setting-row" }, h("span", { class: "ob-setting-label" }, label), h("span", { class: "ob-setting-desc" }, value));
    const copyBtn = Button(t("diag_copy_report"), async () => {
      const report = await buildSanitizedReport(d);
      try {
        await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
        d.platform.notify(t("copied"));
      } catch {
        d.platform.notify(t("unavailable"), true);
      }
    }, { variant: "primary", iconName: "copy" });
    wrap.append(
      h("div", { style: "display:flex;justify-content:flex-end" }, copyBtn),
      h(
        "div",
        { class: "ob-section" },
        row(t("diag_version"), VERSION),
        row(t("diag_schema"), `v${SCHEMA_VERSION}`),
        row(t("diag_spicetify"), vers.spicetify ?? t("unavailable")),
        row(t("diag_spotify"), vers.spotify ?? t("unavailable")),
        row(t("diag_preset"), d.cfg.preset),
        row(t("diag_perf"), t(`opt_perf_${d.cfg.performanceMode}`)),
        row(t("diag_listeners"), String(counters.listeners)),
        row(t("diag_timers"), String(counters.timers)),
        row(t("diag_observers"), String(counters.observers)),
        row(t("diag_caches"), `${d.platform.lyricsCacheSize()} / ${d.theme.cacheSize()}`),
        row(t("diag_memory"), mem ? `${mem.used} MB / ${mem.limit} MB` : t("unavailable"))
      ),
      h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("diag_modules")),
        ...[...d.profiler.modules.values()].map(
          (m) => h(
            "div",
            { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" },
            h("span", null, m.name),
            h("span", { class: `ob-badge${m.status === "failed" ? " is-warn" : ""}` }, `${m.status} (${m.initMs} ms)`)
          )
        )
      ),
      h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("diag_caps")),
        ...Object.entries(caps).map(
          ([k, ok]) => h(
            "div",
            { style: "display:flex;justify-content:space-between;padding:3px 0;font-size:12.5px" },
            h("span", null, k),
            h("span", { class: `ob-badge${ok ? " is-accent" : ""}` }, ok ? t("supported") : t("unsupported"))
          )
        )
      ),
      h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("diag_timings")),
        !d.cfg.profiling ? h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, t("diag_profiling_off")) : h(
          "div",
          null,
          h("div", { style: "font-size:13px;padding:3px 0" }, `${t("diag_longtasks")}: ${d.profiler.longTasks}`),
          ...[...d.profiler.timings.entries()].map(([k, ms]) => h("div", { style: "font-size:12.5px;padding:2px 0;color:var(--ob-subtext)" }, `${k}: ${ms} ms`))
        )
      ),
      h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("diag_errors")),
        d.profiler.errors.length === 0 ? h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, t("diag_no_errors")) : h("div", null, ...d.profiler.errors.map((e) => h("div", { style: "font-size:12px;color:#fca5a5;padding:3px 0" }, `[${e.where}] ${e.msg}`)))
      )
    );
    return wrap;
  }

  // src/settings/workspace.ts
  var CATEGORIES = [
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
    ["about", "info"]
  ];
  var BASIC_CATS = /* @__PURE__ */ new Set(["layout", "appearance", "presets", "colors", "dock", "center", "cinematic", "shuffle", "sleep", "history", "language", "about"]);
  var MODE_KEY = "obsidian:settings-mode";
  var loadMode = () => {
    try {
      return localStorage.getItem(MODE_KEY) === "advanced" ? "advanced" : "basic";
    } catch {
      return "basic";
    }
  };
  var GROUPS = [
    ["personalization", ["appearance", "presets", "colors", "typography", "layout"]],
    ["spotify", ["home", "library", "artists", "albums", "playlists"]],
    ["playback", ["dock", "center", "cinematic", "shuffle", "audio", "sleep"]],
    ["application", ["general", "accessibility", "shortcuts", "performance", "privacy", "history", "storage", "io", "language", "diagnostics", "about"]]
  ];
  function mountSettingsWorkspace(host, deps) {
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
    const modeBtns = /* @__PURE__ */ new Map();
    const modeBar = h("div", { class: "ob-ws-mode", role: "group", "aria-label": t("settings_mode") });
    for (const m of ["basic", "advanced"]) {
      const b = h("button", { type: "button", class: "ob-ws-mode-btn", onClick: () => {
        mode = m;
        try {
          localStorage.setItem(MODE_KEY, m);
        } catch {
        }
        if (mode === "basic" && !BASIC_CATS.has(activeCat)) {
          activeCat = "layout";
          renderBody();
        }
        syncNav();
      } }, t(`settings_mode_${m}`));
      modeBtns.set(m, b);
      modeBar.append(b);
    }
    const navBtns = /* @__PURE__ */ new Map();
    const groupEls = [];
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
    const u = (patch) => deps.store.update(patch);
    const buildRows = () => {
      const c = deps.store.get();
      const allPresets = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(c.customPresets)].map((k) => [k, BUILTIN_PRESETS[k] ? t(`preset_${k}`) : k]);
      const hdrOpts = ENUMS.headerStyle.map((x) => [x, t(`opt_hdr_${x}`)]);
      return [
        { cat: "center", label: t("s_centerShowArtist"), render: () => Switch(c.centerShowArtist, t("s_centerShowArtist"), (v) => u({ centerShowArtist: v })) },
        { cat: "center", label: t("s_centerShowAlbum"), render: () => Switch(c.centerShowAlbum, t("s_centerShowAlbum"), (v) => u({ centerShowAlbum: v })) },
        { cat: "center", label: t("s_centerShowNext"), render: () => Switch(c.centerShowNext, t("s_centerShowNext"), (v) => u({ centerShowNext: v })) },
        { cat: "center", label: t("s_centerArtMax"), desc: t("s_centerArtMax_desc"), render: () => Slider(c.centerArtMax, 200, 480, 10, "px", t("s_centerArtMax"), (v) => u({ centerArtMax: v })) },
        // Focus mode
        { cat: "general", label: t("s_focusHide"), desc: t("s_focusHide_desc"), render: () => Segmented(c.focusHide, [["dim", t("opt_focus_dim")], ["sidebars", t("opt_focus_sidebars")], ["all", t("opt_focus_all")]], (v) => u({ focusHide: v })) },
        { cat: "general", label: t("s_focusTimer"), desc: t("s_focusTimer_desc"), render: () => Segmented(c.focusTimer, [["free", t("opt_focus_free")], ["pomodoro", "Pomodoro"], ["custom", t("opt_focus_custom")]], (v) => u({ focusTimer: v })) },
        ...c.focusTimer === "free" ? [] : [
          { cat: "general", label: t("s_focusLength"), render: () => Slider(c.focusLength, 5, 180, 5, " min", t("s_focusLength"), (v) => u({ focusLength: v })) },
          ...c.focusTimer === "pomodoro" ? [{ cat: "general", label: t("s_focusBreak"), render: () => Slider(c.focusBreak, 1, 30, 1, " min", t("s_focusBreak"), (v) => u({ focusBreak: v })) }] : []
        ],
        { cat: "general", label: t("s_focusDim"), render: () => Slider(c.focusDim, 0.02, 0.6, 0.02, "", t("s_focusDim"), (v) => u({ focusDim: v })) },
        // Layout & Sidebars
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
          const cur = c.fontFamily || { system: "", inter: "Inter", geometric: "SF Pro Display", mono: "Cascadia Code", custom: c.customFont }[c.typography] || "";
          const pick2 = (f) => () => f ? u({ fontFamily: f.family, fontCssUrl: f.google ? googleCssUrl([f.family]) : "", typography: "custom" }) : u({ fontFamily: "", fontCssUrl: "", typography: "system" });
          const item = (f) => ({ label: f.family === "Cascadia Code" ? `${f.label} · ${t("fonts_default")}` : f.label, family: `"${f.family}", sans-serif`, active: f.family === cur, onSelect: pick2(f) });
          return FontSelect(
            cur === "Cascadia Code" ? `Cascadia Code · ${t("fonts_default")}` : cur || t("opt_system_font"),
            cur ? `"${cur}", sans-serif` : "",
            [
              { title: t("fonts_group_system"), items: [{ label: t("opt_system_font"), family: FONT_SYSTEM, active: cur === "", onSelect: pick2(null) }, ...INSTALLED_FONTS.map(item)] },
              { title: t("fonts_group_google"), items: GOOGLE_FONTS.map(item) }
            ],
            t("s_typography"),
            loadGooglePreviews
          );
        } },
        { cat: "typography", label: t("s_customFont"), desc: t("s_customFont_desc"), render: () => TextField(c.fontCssUrl ? c.fontFamily : c.customFont, "https://fonts.google.com/specimen/Poppins", (v) => {
          if (!v) {
            u({ customFont: "", fontFamily: "", fontCssUrl: "", typography: "system" });
            renderBody();
            return;
          }
          const parsed = parseFontInput(v);
          if (!parsed) {
            deps.platform.notify(t("fonts_invalid"), true);
            return;
          }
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
        { cat: "home", label: t("s_gridGap"), desc: t("s_gridGap_desc"), render: () => Slider(c.gridGap, 12, 24, 2, "px", t("s_gridGap"), (v) => u({ gridGap: v })) },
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
        { cat: "cinematic", label: t("s_cineMode"), render: () => Select(c.cinematicMode, ENUMS.cinematicMode.map((m) => [m, t(`cine_mode_${m}`)]), t("s_cineMode"), (v) => u({ cinematicMode: v })) },
        { cat: "cinematic", label: t("s_cineBg"), render: () => Select(c.cinematicBg, ENUMS.cinematicBg.map((b) => [b, t(`cine_bg_${b}`)]), t("s_cineBg"), (v) => u({ cinematicBg: v })) },
        { cat: "cinematic", label: t("s_cineStaticColor"), render: () => ColorControl(c.cinematicStaticColor, "#09090b", (v) => u({ cinematicStaticColor: v || "#09090b" })) },
        { cat: "cinematic", label: t("s_cineAlign"), render: () => Segmented(c.cinematicAlign, [["left", t("opt_left")], ["center", t("opt_align_center")]], (v) => u({ cinematicAlign: v })) },
        { cat: "cinematic", label: t("s_cineFontSize"), render: () => Slider(c.cinematicFontSize, 28, 96, 2, "px", t("s_cineFontSize"), (v) => u({ cinematicFontSize: v })) },
        { cat: "cinematic", label: t("s_cineLineHeight"), render: () => Slider(c.cinematicLineHeight, 1.1, 1.9, 0.05, "", t("s_cineLineHeight"), (v) => u({ cinematicLineHeight: v })) },
        { cat: "cinematic", label: t("s_cineInactiveOpacity"), render: () => Slider(c.cinematicInactiveOpacity, 0.1, 0.7, 0.05, "", t("s_cineInactiveOpacity"), (v) => u({ cinematicInactiveOpacity: v })) },
        { cat: "cinematic", label: t("s_cineOffset"), render: () => Slider(c.cinematicOffsetMs, -3e3, 3e3, 100, "ms", t("s_cineOffset"), (v) => u({ cinematicOffsetMs: v })) },
        { cat: "cinematic", label: t("s_cineIdle"), render: () => Slider(c.cinematicIdleSec, 0, 30, 1, "s", t("s_cineIdle"), (v) => u({ cinematicIdleSec: v })) },
        { cat: "cinematic", label: t("s_cineBrightness"), render: () => Slider(c.cinematicBrightness, 0.15, 1, 0.05, "", t("s_cineBrightness"), (v) => u({ cinematicBrightness: v })) },
        { cat: "cinematic", label: t("s_cineBlur"), render: () => Slider(c.cinematicBlur, 0, 120, 4, "px", t("s_cineBlur"), (v) => u({ cinematicBlur: v })) },
        { cat: "cinematic", label: t("s_cineIslandStyle"), desc: t("s_cineIslandStyle_desc"), render: () => Segmented(c.cinematicIslandStyle, [["transparent", t("opt_island_transparent")], ["glass", t("opt_island_glass")], ["solid", t("opt_island_solid")]], (v) => u({ cinematicIslandStyle: v })) },
        ...c.cinematicIslandStyle === "transparent" ? [] : [{ cat: "cinematic", label: t("s_cineIslandOpacity"), render: () => Slider(c.cinematicIslandOpacity, 0.05, 0.95, 0.05, "", t("s_cineIslandOpacity"), (v) => u({ cinematicIslandOpacity: v })) }],
        ...c.cinematicMode === "clock" ? [] : [
          { cat: "cinematic", label: t("s_cineArtSize"), desc: t("s_cineArtSize_desc"), render: () => Slider(c.cinematicArtSize, 160, 560, 10, "px", t("s_cineArtSize"), (v) => u({ cinematicArtSize: v })) }
        ],
        { cat: "cinematic", label: t("s_cineShowArtist"), render: () => Switch(c.cinematicShowArtist, t("s_cineShowArtist"), (v) => u({ cinematicShowArtist: v })) },
        ...c.cinematicMode === "clock" ? [
          { cat: "cinematic", label: t("s_clockFormat"), desc: t("s_clock_group"), render: () => Segmented(c.cinematicClockFormat, [["24h", "24h"], ["12h", "12h"]], (v) => u({ cinematicClockFormat: v })) },
          { cat: "cinematic", label: t("s_clockSeconds"), render: () => Switch(c.cinematicClockSeconds, t("s_clockSeconds"), (v) => u({ cinematicClockSeconds: v })) },
          { cat: "cinematic", label: t("s_clockDate"), render: () => Switch(c.cinematicClockDate, t("s_clockDate"), (v) => u({ cinematicClockDate: v })) },
          { cat: "cinematic", label: t("s_clockSize"), render: () => Slider(c.cinematicClockSize, 56, 280, 4, "px", t("s_clockSize"), (v) => u({ cinematicClockSize: v })) }
        ] : [],
        { cat: "cinematic", label: t("s_cineFullscreen"), render: () => Switch(c.cinematicFullscreen, t("s_cineFullscreen"), (v) => u({ cinematicFullscreen: v })) },
        // Intelligent Shuffle
        { cat: "shuffle", label: t("s_shuffleMode"), desc: t(`shuffle_explain_${c.shuffleMode}`), render: () => Select(c.shuffleMode, ENUMS.shuffleMode.map((m) => [m, t(`shuffle_mode_${m}`)]), t("s_shuffleMode"), (v) => {
          u({ shuffleMode: v });
          renderBody();
        }) },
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
        { cat: "performance", label: t("s_perfMode"), desc: t("s_perfMode_desc"), render: () => Select(c.performanceMode, ENUMS.performanceMode.map((m) => [m, t(`opt_perf_${m}`)]), t("s_perfMode"), (v) => u({ performanceMode: v })) },
        { cat: "performance", label: t("s_profiling"), desc: t("s_profiling_desc"), render: () => Switch(c.profiling, t("s_profiling"), (v) => u({ profiling: v })) },
        // Language
        { cat: "language", label: t("s_language"), render: () => Select(c.language, [["auto", t("opt_lang_auto")], ["en-US", t("opt_lang_en")], ["pl-PL", t("opt_lang_pl")]], t("s_language"), (v) => u({ language: v })) }
      ];
    };
    const renderRow = (r) => h(
      "div",
      { class: "ob-setting-row" },
      h("div", { class: "ob-setting-info" }, h("span", { class: "ob-setting-label" }, r.label), r.desc ? h("span", { class: "ob-setting-desc" }, r.desc) : null),
      r.render()
    );
    const renderBody = () => {
      clear(contentEl);
      syncNav();
      const cfg = deps.store.get();
      if (searchQuery) {
        titleEl.textContent = `${t("search")}: "${searchQuery}"`;
        resetCatBtn.style.display = "none";
        const matches2 = buildRows().filter((r) => `${r.label} ${r.desc || ""}`.toLowerCase().includes(searchQuery));
        if (!matches2.length) contentEl.append(h("div", { class: "ob-empty" }, t("settings_no_results")));
        else contentEl.append(h("div", { class: "ob-section" }, ...matches2.map(renderRow)));
        return;
      }
      titleEl.textContent = t(`cat_${activeCat}`);
      resetCatBtn.style.display = CATEGORY_KEYS[activeCat] ? "" : "none";
      if (activeCat === "presets") {
        const grid = h("div", { class: "ob-preset-grid" });
        const all = { ...BUILTIN_PRESETS, ...cfg.customPresets };
        for (const [name, preset] of Object.entries(all)) {
          const isCustom = !BUILTIN_PRESETS[name];
          const card = h(
            "div",
            { class: `ob-preset-card${cfg.preset === name ? " is-active" : ""}`, onClick: () => {
              u({ preset: name, appearanceMode: "manual" });
              renderBody();
            } },
            PresetThumb(preset),
            h(
              "div",
              { style: "display:flex;align-items:center;justify-content:space-between;gap:6px" },
              h("strong", { style: "font-size:13.5px" }, isCustom ? name : t(`preset_${name}`)),
              h(
                "div",
                { style: "display:flex;gap:2px" },
                IconButton("copy", t("duplicate"), () => {
                  const rawName = window.prompt?.(t("preset_name_prompt"), `${name} Copy`) ?? `${name} Copy`;
                  const safe2 = sanitizePresetName(rawName);
                  if (!safe2 || BUILTIN_PRESETS[safe2]) return;
                  u({ customPresets: { ...deps.store.get().customPresets, [safe2]: { ...preset } }, preset: safe2 });
                  deps.platform.notify(t("preset_saved"));
                  renderBody();
                }, { size: 16 }),
                isCustom ? IconButton("delete", t("delete"), () => {
                  const next = { ...deps.store.get().customPresets };
                  delete next[name];
                  u({ customPresets: next, preset: cfg.preset === name ? "Obsidian" : cfg.preset });
                  deps.platform.notify(t("preset_deleted"));
                  renderBody();
                }, { size: 16 }) : null
              )
            )
          );
          grid.append(card);
        }
        const ioBar = h(
          "div",
          { style: "display:flex;gap:8px;flex-wrap:wrap" },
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
          }, { iconName: "import" })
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
          h(
            "div",
            { class: "ob-section" },
            ...cfg.audioProfiles.length === 0 ? [h("div", { class: "ob-setting-row" }, t("audio_empty"))] : cfg.audioProfiles.map(
              (p) => h(
                "div",
                { class: "ob-setting-row" },
                h("span", { class: "ob-setting-label" }, `${p.name} (${Math.round(p.volume * 100)}%)`),
                h(
                  "div",
                  { style: "display:flex;gap:6px" },
                  Button(t("apply"), () => {
                    deps.platform.setVolume(p.volume);
                    deps.platform.notify(t("audio_applied", { name: p.name }));
                  }, { variant: "primary" }),
                  IconButton("delete", t("delete"), () => {
                    u({ audioProfiles: deps.store.get().audioProfiles.filter((x) => x.name !== p.name) });
                    renderBody();
                  }, { size: 16 })
                )
              )
            )
          )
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
          ring.style.setProperty("--p", cur.mode === "duration" && deps.timer.totalMs() > 0 ? `${Math.min(100, rem / deps.timer.totalMs() * 100)}%` : cur.mode === "off" ? "0%" : "100%");
        };
        paint();
        const off = deps.timer.events.on("change", () => {
          if (!ring.isConnected) {
            off();
            return;
          }
          paint();
        });
        let custom = 30;
        const customVal = h("span", { class: "ob-sleep-custom-val" }, `${custom} min`);
        const step = (d) => {
          custom = Math.max(1, Math.min(360, custom + d));
          customVal.textContent = `${custom} min`;
        };
        const tile = (label, ic, fn, on = false) => h("button", { type: "button", class: `ob-sleep-tile${on ? " is-on" : ""}`, onClick: () => {
          fn();
          renderBody();
        } }, icon(ic, { size: 20 }), h("span", null, label));
        contentEl.append(
          h(
            "div",
            { class: "ob-sleep" },
            h(
              "div",
              { class: "ob-sleep-hero" },
              ring,
              h(
                "div",
                { class: "ob-sleep-actions" },
                active ? Button(t("cancel"), () => {
                  deps.timer.cancel();
                  renderBody();
                }, { variant: "danger", iconName: "close" }) : h("p", { class: "ob-sleep-hint" }, t("sleep_hint"))
              )
            ),
            h(
              "div",
              { class: "ob-sleep-grid" },
              ...[15, 30, 45, 60, 90].map((m) => tile(`${m} min`, "timer", () => deps.timer.startMinutes(m))),
              tile(t("sleep_end_track"), "album", () => deps.timer.startEndOfTrack(), st.mode === "end_track"),
              tile(t("sleep_end_queue"), "queue", () => deps.timer.startEndOfQueue(), st.mode === "end_queue")
            ),
            h(
              "div",
              { class: "ob-sleep-custom" },
              h("span", { class: "ob-sleep-custom-lbl" }, t("sleep_custom")),
              h(
                "div",
                { class: "ob-sleep-stepper" },
                IconButton("minus", "−5", () => step(-5), { size: 16 }),
                customVal,
                IconButton("add", "+5", () => step(5), { size: 16 })
              ),
              Button(t("apply"), () => {
                deps.timer.startMinutes(custom);
                renderBody();
              }, { variant: "primary" })
            )
          )
        );
        return;
      }
      if (activeCat === "shortcuts") {
        const conflicts = findConflicts(cfg.shortcuts);
        const section = h("div", { class: "ob-section" });
        for (const k of Object.keys(cfg.shortcuts)) {
          const inp = h("input", { type: "text", class: "ob-input", value: cfg.shortcuts[k], style: "width:150px" });
          inp.addEventListener("change", () => {
            u({ shortcuts: { ...deps.store.get().shortcuts, [k]: inp.value.trim() } });
            renderBody();
          });
          const conf = conflicts.find((x) => x.action === k);
          section.append(h(
            "div",
            { class: "ob-setting-row" },
            h(
              "div",
              { class: "ob-setting-info" },
              h("span", { class: "ob-setting-label" }, t(`s_sc_${k}`)),
              conf ? h("span", { style: "font-size:12px;color:var(--ob-warning)" }, conf.with === "spotify" ? t("sc_conflict_spotify") : t("sc_conflict_action", { other: t(`s_sc_${conf.with}`) })) : null
            ),
            inp
          ));
        }
        contentEl.append(section);
        return;
      }
      if (activeCat === "privacy" || activeCat === "storage") {
        const recEl = h("span", null, t("loading"));
        contentEl.append(
          h("div", { class: "ob-card", style: "font-size:13px;line-height:1.5" }, t("priv_summary")),
          h(
            "div",
            { class: "ob-section" },
            renderRow({ cat: "history", label: t("s_historyEnabled"), desc: t("s_historyEnabled_desc"), render: () => Switch(cfg.historyEnabled, t("s_historyEnabled"), (v) => u({ historyEnabled: v })) }),
            h("div", { class: "ob-setting-row" }, h("span", { class: "ob-setting-label" }, t("storage_records")), recEl)
          ),
          h(
            "div",
            { style: "display:flex;flex-wrap:wrap;gap:8px" },
            Button(t("priv_clear_caches"), () => {
              deps.platform.clearCaches();
              deps.theme.clearCache();
              deps.platform.notify(t("priv_caches_cleared"));
            }, { iconName: "refresh" }),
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
            }, { variant: "danger", iconName: "delete" })
          )
        );
        if (deps.history.db.supported) deps.history.db.count().then((n) => {
          recEl.textContent = String(n);
        }).catch(() => {
          recEl.textContent = t("unavailable");
        });
        else recEl.textContent = t("unavailable");
        return;
      }
      if (activeCat === "io") {
        contentEl.append(
          h(
            "div",
            { style: "display:flex;flex-wrap:wrap;gap:10px" },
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
            }, { variant: "danger", iconName: "reset" })
          )
        );
        return;
      }
      if (activeCat === "diagnostics") {
        contentEl.append(renderDiagnosticsPanel({ cfg, platform: deps.platform, history: deps.history, theme: deps.theme, profiler: deps.profiler }));
        return;
      }
      if (activeCat === "about") {
        contentEl.append(
          h(
            "div",
            { class: "ob-card", style: "display:flex;flex-direction:column;gap:8px" },
            h("h2", { style: "margin:0;font-size:22px" }, `${t("app_name")} ${VERSION}`),
            h("span", { class: "ob-badge is-accent", style: "align-self:flex-start" }, RELEASE_NAME),
            h("p", { style: "margin:4px 0;color:var(--ob-subtext);line-height:1.5" }, t("about_desc")),
            h("div", { style: "font-size:12px;color:var(--ob-muted)" }, t("about_licenses"))
          )
        );
        return;
      }
      const rows = buildRows().filter((r) => r.cat === activeCat);
      if (rows.length) contentEl.append(h("div", { class: "ob-section" }, ...rows.map(renderRow)));
      if (activeCat === "layout") contentEl.append(Button(t("layout_reset"), () => {
        deps.layout.resetLayout();
        deps.platform.notify(t("layout_reset_done"));
        renderBody();
      }, { iconName: "reset" }));
      if (activeCat === "history") contentEl.append(Button(t("nav_history"), deps.openHistory, { variant: "primary", iconName: "history" }));
      if (activeCat === "shuffle") contentEl.append(Button(t("shuffle_preview_title"), deps.openShufflePreview, { variant: "primary", iconName: "smartShuffle" }));
    };
    const ws = h(
      "section",
      { class: "ob-workspace", role: "region", "aria-label": t("settings_title") },
      h(
        "aside",
        { class: "ob-ws-sidebar" },
        h("div", { class: "ob-ws-brand" }, h("h2", null, t("app_name")), h("span", null, `v${VERSION}`)),
        searchInp,
        modeBar,
        navEl
      ),
      h(
        "div",
        { class: "ob-ws-main" },
        h(
          "header",
          { class: "ob-ws-header" },
          titleEl,
          h("div", { style: "display:flex;align-items:center;gap:8px" }, resetCatBtn, Button(t("close"), deps.onClose, { iconName: "close" }))
        ),
        h("div", { class: "ob-ws-scroll" }, contentEl)
      )
    );
    host.append(ws);
    renderBody();
    return ws;
  }

  // src/history/workspace.ts
  function mountHistoryWorkspace(host, deps) {
    let queryStr = "";
    let sourceFilter = "all";
    let events = [];
    const body = h("div", { class: "ob-ws-container" });
    const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("hist_search_placeholder"), style: "min-width:240px" });
    searchInp.addEventListener("input", () => {
      queryStr = searchInp.value.trim().toLowerCase();
      render();
    });
    const sourceSel = Select(sourceFilter, [
      ["all", t("hist_source_all")],
      ["observed", t("hist_source_observed")],
      ["imported", t("hist_source_imported")]
    ], t("hist_source_all"), (v) => {
      sourceFilter = v;
      render();
    });
    const header = h(
      "header",
      { class: "ob-ws-header" },
      h("div", null, h("h1", null, t("hist_title")), h("div", { style: "font-size:12.5px;color:var(--ob-subtext);margin-top:2px" }, t("hist_subtitle"))),
      h(
        "div",
        { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap" },
        searchInp,
        sourceSel,
        Button(t("export_csv"), () => downloadText("obsidian-history.csv", toCSV(filtered()), "text/csv;charset=utf-8"), { iconName: "export" }),
        Button(t("export_json"), () => downloadText("obsidian-history.json", JSON.stringify(filtered(), null, 2), "application/json"), { iconName: "export" }),
        Button(t("hist_delete_all"), async () => {
          if (await confirmDialog(t("hist_delete_all"), t("hist_delete_confirm"), true)) {
            await deps.history.db.deleteSource("all");
            deps.history.invalidateSignals();
            events = [];
            deps.platform.notify(t("hist_deleted"));
            render();
          }
        }, { variant: "danger", iconName: "delete" }),
        IconButton("close", t("close"), deps.onClose, { size: 20 })
      )
    );
    const ws = h(
      "section",
      { class: "ob-workspace", role: "region", "aria-label": t("hist_title") },
      h("div", { class: "ob-ws-main" }, header, h("div", { class: "ob-ws-scroll" }, body))
    );
    const filtered = () => events.filter((e) => {
      if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
      if (!queryStr) return true;
      const hay = `${e.title} ${e.artists.map((a) => a.name).join(" ")} ${e.album}`.toLowerCase();
      return hay.includes(queryStr);
    });
    const render = () => {
      clear(body);
      const list = filtered();
      if (!list.length) {
        body.append(EmptyState("history", t("hist_empty")));
        return;
      }
      const loc = locale();
      const now = Date.now();
      const rows = [];
      let lastSession = "";
      for (const ev of list.slice(0, 250)) {
        if (ev.sessionId !== lastSession) {
          lastSession = ev.sessionId;
          rows.push(h(
            "tr",
            null,
            h(
              "td",
              { colSpan: 5, style: "background:var(--ob-surface-2);font-size:11.5px;font-weight:600;color:var(--ob-muted)" },
              `${t("hist_session_label")} · ${formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" })}`
            )
          ));
        }
        const status = ev.completed ? t("hist_status_completed") : ev.skipped ? t("hist_status_skipped") : t("hist_status_partial");
        rows.push(h(
          "tr",
          null,
          h("td", null, h("div", { style: "font-weight:500" }, ev.title), h("div", { style: "font-size:12px;color:var(--ob-subtext)" }, ev.artists.map((a) => a.name).join(", "))),
          h("td", { style: "color:var(--ob-subtext)" }, ev.album || "—"),
          h("td", { style: "font-variant-numeric:tabular-nums" }, formatClock(ev.listenedMs)),
          h("td", null, h("span", { class: "ob-badge" }, status), " ", h("span", { class: "ob-badge" }, ev.source === "imported" ? t("imported_data_badge") : t("observed_data_badge"))),
          h("td", { style: "color:var(--ob-subtext)", title: formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" }) }, formatRelative(ev.endTs, now, loc))
        ));
      }
      body.append(
        h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, tp("records", list.length)),
        h(
          "table",
          { class: "ob-table" },
          h("thead", null, h(
            "tr",
            null,
            h("th", null, t("hist_col_track")),
            h("th", null, t("hist_col_album")),
            h("th", null, t("hist_col_listened")),
            h("th", null, t("hist_col_status")),
            h("th", null, t("hist_col_when"))
          )),
          h("tbody", null, ...rows)
        )
      );
    };
    host.append(ws);
    (async () => {
      if (deps.history.db.supported) events = await deps.history.db.query({ limit: 2e3 });
      render();
    })();
    return ws;
  }

  // src/shuffle/engine.ts
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t2 = a;
      t2 = Math.imul(t2 ^ t2 >>> 15, t2 | 1);
      t2 ^= t2 + Math.imul(t2 ^ t2 >>> 7, t2 | 61);
      return ((t2 ^ t2 >>> 14) >>> 0) / 4294967296;
    };
  }
  function fisherYates(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function dedupe(c) {
    const seen = /* @__PURE__ */ new Set();
    return c.filter((x) => seen.has(x.uri) ? false : (seen.add(x.uri), true));
  }
  var DAY = 864e5;
  function scoreTrack(mode, s, w, now, c) {
    const plays = s?.plays ?? 0;
    const skipRate = s && s.plays > 0 ? s.skips / s.plays : 0;
    const completion = s && s.plays > 0 ? s.completed / s.plays : 0;
    const daysSince = s?.lastPlayed ? (now - s.lastPlayed) / DAY : 365;
    const recency = Math.min(1, daysSince / 60);
    const familiarity = 1 - 1 / (1 + plays / 3);
    const favorite = Math.min(1, 0.6 * completion + 0.4 * familiarity + (c.saved ? 0.25 : 0));
    switch (mode) {
      case "discovery":
        return 1 - familiarity - 0.3 * skipRate;
      case "favorites":
        return favorite - w.skipPenalty * skipRate;
      case "rediscover":
        return recency * (0.5 + 0.5 * familiarity) - 0.3 * skipRate;
      case "antirepeat":
        return recency;
      case "custom":
        return w.favoritePreference * favorite + w.rediscoveryPreference * recency - w.skipPenalty * skipRate;
      case "balanced":
      default:
        return 0.4 * recency + 0.3 * favorite + 0.3 * (1 - familiarity) - 0.5 * w.skipPenalty * skipRate;
    }
  }
  function explanationKey(mode) {
    return `shuffle_explain_${mode}`;
  }
  function intelligentShuffle(input) {
    const { mode, weights: w, now } = input;
    const rand = rng(input.seed ?? Math.random() * 2 ** 32 >>> 0);
    const base = dedupe(input.candidates);
    const limit = Math.min(input.limit ?? base.length, base.length);
    const explanation = explanationKey(mode);
    if (base.length === 0) return { order: [], relaxed: false, explanation };
    if (mode === "random" || mode === "native") return { order: fisherYates(base, rand).slice(0, limit), relaxed: false, explanation };
    if (mode === "album") {
      const groups = /* @__PURE__ */ new Map();
      for (const c of base) (groups.get(c.albumKey) ?? groups.set(c.albumKey, []).get(c.albumKey)).push(c);
      const albums = fisherYates([...groups.values()], rand);
      return { order: albums.flatMap((g) => g.sort((a, b) => a.index - b.index)).slice(0, limit), relaxed: false, explanation };
    }
    let pool = base;
    let relaxed = false;
    if (w.recentExclusionHours > 0) {
      const cutoff = now - w.recentExclusionHours * 36e5;
      const fresh = base.filter((c) => !((input.signals.get(c.uri)?.lastPlayed ?? 0) > cutoff));
      if (fresh.length >= Math.min(limit, Math.max(5, base.length * 0.3))) pool = fresh.concat(base.filter((c) => !fresh.includes(c)));
      else relaxed = true;
    }
    const r = mode === "flow" ? Math.max(0.15, w.randomness * 0.5) : w.randomness;
    const scored = pool.map((c) => ({ c, k: (1 - r) * scoreTrack(mode, input.signals.get(c.uri), w, now, c) + r * rand() }));
    scored.sort((a, b) => b.k - a.k);
    if (mode === "flow") return { order: flowOrder(scored.map((x) => x.c), limit), relaxed, explanation };
    const sep = mode === "diversity" ? Math.max(w.artistSeparation, 4) : mode === "antirepeat" ? Math.max(w.artistSeparation, 3) : Math.round(w.artistSeparation * (0.5 + w.diversity / 2));
    const res = separateArtists(scored.map((x) => x.c), sep, limit, input.recentArtists ?? []);
    return { order: res.order, relaxed: relaxed || res.relaxed, explanation };
  }
  function separateArtists(ranked, gap, limit, recent = []) {
    const remaining = ranked.slice();
    const out = [];
    const window2 = recent.slice(0, gap);
    let relaxed = false;
    while (out.length < limit && remaining.length) {
      let idx = gap > 0 ? remaining.findIndex((c2) => !window2.includes(c2.artistKey)) : 0;
      if (idx === -1) {
        idx = 0;
        relaxed = true;
      }
      const [c] = remaining.splice(idx, 1);
      out.push(c);
      if (gap > 0) {
        window2.unshift(c.artistKey);
        if (window2.length > gap) window2.length = gap;
      }
    }
    return { order: out, relaxed };
  }
  function flowOrder(ranked, limit) {
    if (!ranked.length) return [];
    const rest = ranked.slice(1);
    const out = [ranked[0]];
    while (out.length < limit && rest.length) {
      const last = out[out.length - 1];
      let best = 0, bestScore = -Infinity;
      const window2 = Math.min(rest.length, 40);
      for (let i = 0; i < window2; i++) {
        const c = rest[i];
        const d = Math.abs(c.durationMs - last.durationMs) / Math.max(1, last.durationMs);
        const sc = (c.albumKey === last.albumKey ? 0.6 : 0) + (c.artistKey === last.artistKey ? 0.25 : 0) - Math.min(1, d) * 0.5 - i * 0.01;
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      }
      out.push(rest.splice(best, 1)[0]);
    }
    return out;
  }

  // src/playlists/panel.ts
  function resolveContextUri(platform) {
    const route = platform.route();
    const m = /^\/playlist\/([A-Za-z0-9]+)/.exec(route);
    if (m) return `spotify:playlist:${m[1]}`;
    if (route.startsWith("/collection/tracks")) return "spotify:user:me:collection";
    return platform.snapshot().contextUri;
  }
  async function openShufflePreviewModal(platform, store, history) {
    const ctx = resolveContextUri(platform);
    const body = h("div", { style: "display:flex;flex-direction:column;gap:14px" }, h("div", null, t("loading")));
    let generated = [];
    let applyBtn = null;
    let closeFn = null;
    const rebuild = async (tracks2) => {
      const cfg = store.get();
      const mode = cfg.shuffleMode === "native" ? "balanced" : cfg.shuffleMode;
      const signals = await history.getSignals();
      const candidates = tracks2.map((tr, index) => ({
        uri: tr.uri,
        title: tr.title,
        artistKey: tr.artists[0]?.uri || tr.artists[0]?.name || tr.uri,
        albumKey: tr.albumUri || tr.album || tr.uri,
        durationMs: tr.durationMs,
        index
      }));
      const recentArtists = platform.queue().prev.slice(0, 4).map((x) => x.artists[0]?.uri || x.artists[0]?.name || "");
      const res = intelligentShuffle({
        mode,
        candidates,
        signals,
        weights: cfg.shuffleWeights,
        now: Date.now(),
        recentArtists,
        limit: cfg.shuffleWeights.queueLength
      });
      generated = res.order;
      if (applyBtn) {
        applyBtn.textContent = t("shuffle_apply_queue", { n: generated.length });
        applyBtn.disabled = generated.length === 0 || !platform.capabilities().queueAdd;
      }
      const byUri = new Map(tracks2.map((tr) => [tr.uri, tr]));
      clear(body);
      const modeSelect = Select(
        mode,
        ENUMS.shuffleMode.filter((m) => m !== "native").map((m) => [m, t(`shuffle_mode_${m}`)]),
        t("s_shuffleMode"),
        (next) => {
          store.update({ shuffleMode: next });
          rebuild(tracks2);
        }
      );
      const SHOWN = 8;
      body.append(
        h("div", { class: "ob-shuffle-head" }, modeSelect, Button(t("shuffle_regenerate"), () => rebuild(tracks2), { iconName: "refresh" })),
        h("p", { class: "ob-shuffle-note" }, t(res.explanation), res.relaxed ? ` ${t("shuffle_relaxed_note")}` : ""),
        h(
          "div",
          { class: "ob-rank-list ob-shuffle-list" },
          ...generated.slice(0, SHOWN).map((c, idx) => {
            const tr = byUri.get(c.uri);
            return h(
              "div",
              { class: "ob-queue-row" },
              h("span", { class: "ob-rank-num" }, String(idx + 1)),
              h(
                "div",
                { class: "ob-queue-meta" },
                h("div", { class: "ob-queue-title" }, tr?.title || c.title),
                h("div", { class: "ob-queue-artist" }, tr ? artistLine(tr) : "")
              ),
              tr?.durationMs ? h("span", { class: "ob-queue-dur" }, formatClock(tr.durationMs)) : null
            );
          }),
          generated.length > SHOWN ? h("div", { class: "ob-shuffle-more" }, `+${generated.length - SHOWN}`) : null
        )
      );
    };
    applyBtn = Button(t("shuffle_apply_queue", { n: 0 }), async () => {
      if (!generated.length) return;
      const ok = await platform.addToQueue(generated.map((g) => g.uri));
      if (ok) {
        platform.notify(t("shuffle_applied", { n: generated.length }));
        closeFn?.();
      }
    }, { variant: "primary", iconName: "queue", disabled: true });
    closeFn = openModal({
      title: t("shuffle_preview_title"),
      body,
      actions: [Button(t("close"), () => closeFn?.()), applyBtn]
    });
    const tracks = ctx ? await platform.contextTracks(ctx) : null;
    if (!tracks || tracks.length === 0) {
      clear(body);
      body.append(EmptyState("smartShuffle", t("shuffle_no_context")));
      return;
    }
    await rebuild(tracks);
  }
  async function openPlaylistIntelligenceModal(platform, store, history) {
    const ctx = resolveContextUri(platform);
    const body = h("div", { style: "display:flex;flex-direction:column;gap:14px" }, h("div", null, t("loading")));
    let closeFn = null;
    closeFn = openModal({
      title: t("pl_intel_title"),
      body,
      actions: [
        Button(t("center_queue_smart_btn"), () => {
          closeFn?.();
          openShufflePreviewModal(platform, store, history);
        }, { variant: "primary", iconName: "smartShuffle" }),
        Button(t("close"), () => closeFn?.())
      ]
    });
    if (!ctx || !ctx.includes(":playlist:") && !ctx.endsWith(":collection")) {
      clear(body);
      body.append(EmptyState("insights", t("pl_intel_unavailable")));
      return;
    }
    const [tracks, signals] = await Promise.all([platform.contextTracks(ctx), history.getSignals()]);
    clear(body);
    if (!tracks || tracks.length === 0) {
      body.append(EmptyState("insights", t("pl_intel_unavailable")));
      return;
    }
    const r = analyzePlaylist(tracks, signals, Date.now());
    const loc = locale();
    const kpi = (val, lbl) => h("div", { class: "ob-kpi" }, h("span", { class: "ob-kpi-val" }, val), h("span", { class: "ob-kpi-lbl" }, lbl));
    body.append(
      h("p", { style: "margin:0;color:var(--ob-subtext)" }, t("pl_intel_desc")),
      h(
        "div",
        { class: "ob-kpi-grid" },
        kpi(String(r.trackCount), t("pl_intel_tracks")),
        kpi(formatDuration(r.totalMs, loc), t("pl_intel_duration")),
        kpi(formatPercent(r.diversity, loc), t("pl_intel_diversity")),
        kpi(String(r.neverObserved), t("pl_intel_never"))
      ),
      h(
        "div",
        { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("pl_intel_duplicates"), h("span", { class: "ob-badge" }, tp("duplicates", r.duplicates.length))),
        r.duplicates.length === 0 ? h("div", null, t("pl_intel_no_duplicates")) : h("div", { class: "ob-rank-list" }, ...r.duplicates.slice(0, 15).map(
          (d) => h(
            "div",
            { class: "ob-queue-row" },
            h("div", { class: "ob-queue-meta" }, h("div", { class: "ob-queue-title" }, `${d.title} ×${d.count}`), h("div", { class: "ob-queue-artist" }, d.artist)),
            h("span", { class: "ob-badge" }, d.reason === "uri" ? t("pl_intel_dup_uri") : t("pl_intel_dup_name"))
          )
        ))
      ),
      h(
        "div",
        { class: "ob-chart-grid" },
        h(
          "div",
          { class: "ob-card" },
          h("div", { class: "ob-card-title" }, t("pl_intel_top_artists")),
          ...r.artists.slice(0, 8).map((a) => h("div", { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" }, h("span", null, a.name), h("span", { style: "color:var(--ob-subtext)" }, tp("tracks", a.count))))
        ),
        h(
          "div",
          { class: "ob-card" },
          h("div", { class: "ob-card-title" }, t("pl_intel_most_played")),
          ...r.mostPlayed.length ? r.mostPlayed.slice(0, 8).map((x) => h("div", { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" }, h("span", null, x.track.title), h("span", { style: "color:var(--ob-subtext)" }, tp("plays", x.plays)))) : [h("div", { style: "color:var(--ob-subtext)" }, t("center_insights_none"))]
        )
      )
    );
  }

  // src/main.ts
  var ObsidianApp = class {
    scope = new Scope("obsidian-app");
    store;
    platform;
    theme;
    layout;
    profiler;
    history;
    timer;
    focus;
    chrome;
    titlebar = new TitlebarGuard();
    mini;
    libTabs = new LibraryTabs();
    dock;
    center;
    cinematic;
    palette;
    activeWs = null;
    wsEl = null;
    constructor(opts = {}) {
      const kv = opts.kv ?? defaultKV();
      const loaded = loadConfig(kv);
      this.store = new ConfigStore(loaded.config, kv);
      this.platform = opts.platform ?? new SpotifyPlatform();
      this.theme = new ThemeEngine();
      this.layout = new LayoutEngine(this.store);
      this.profiler = new Profiler();
      this.history = new HistoryService(this.platform, this.store, opts.db);
      this.timer = new SleepTimer(this.platform);
      this.focus = new FocusMode(this.store, this.platform);
      this.cinematic = new CinematicView(this.platform, this.store);
      this.chrome = new ChromeController(this.platform, this.layout, {
        openWorkspace: (id, o) => this.openWorkspace(id, o?.category),
        closeWorkspace: () => this.closeWorkspace(),
        activeWorkspace: () => this.activeWs,
        openPalette: () => this.palette.open(),
        openCinematic: () => this.cinematic.open(),
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history)
      });
      this.center = new PlaybackCenter(this.platform, this.store, this.history, this.layout, {
        openCinematic: () => this.cinematic.open(),
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history)
      });
      this.mini = new MiniPlayer(this.platform);
      this.dock = new PlaybackDock(this.platform, this.store, this.timer, {
        toggleMini: () => {
          void this.mini.toggle();
        },
        openCinematic: () => this.cinematic.open(),
        toggleCenter: (tab) => this.center.openTab(tab),
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history),
        openSleepSettings: () => this.openWorkspace("settings", "sleep"),
        toggleFocus: () => this.focus.toggle()
      });
      this.palette = new CommandPalette({
        store: this.store,
        platform: this.platform,
        history: this.history,
        layout: this.layout,
        openSettings: (cat) => this.openWorkspace("settings", cat),
        openHistory: () => this.openWorkspace("history"),
        openCinematic: () => this.cinematic.open(),
        toggleCenter: () => this.center.openTab(),
        toggleFocus: () => this.focus.toggle(),
        openPlaylistIntel: () => openPlaylistIntelligenceModal(this.platform, this.store, this.history),
        openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history)
      });
    }
    bootModule(name, fn) {
      const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        fn();
        this.profiler.recordModule(name, "ok", (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
      } catch (err) {
        this.profiler.recordModule(name, "failed", (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0, err);
      }
    }
    start() {
      const cfg = this.store.get();
      setLocale(detectLocale(cfg.language, this.platform.spotifyLocale(), typeof navigator !== "undefined" ? navigator.language : null));
      this.profiler.setEnabled(cfg.profiling);
      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        const mq = window.matchMedia("(prefers-color-scheme: light)");
        this.theme.setSystemLight(mq.matches);
        const onMq = (e) => {
          this.theme.setSystemLight(e.matches);
          if (this.store.get().appearanceMode === "system") this.theme.apply(this.store.get());
        };
        mq.addEventListener?.("change", onMq);
        this.scope.add(() => mq.removeEventListener?.("change", onMq));
      }
      this.bootModule("theme", () => this.theme.applyNow(cfg));
      this.bootModule("layout", () => this.layout.init());
      this.bootModule("platform", () => this.platform.connect());
      const setRoute = (p) => document.documentElement.setAttribute("data-ob-route", p.split("/").filter(Boolean).find((x) => !/^intl-/.test(x)) ?? "home");
      setRoute(this.platform.route());
      this.scope.add(this.platform.events.on("route", setRoute));
      this.bootModule("history", () => this.history.init());
      this.bootModule("chrome", () => this.chrome.init());
      this.bootModule("titlebar", () => this.titlebar.init());
      this.bootModule("libtabs", () => this.libTabs.init());
      this.bootModule("dock", () => this.dock.init());
      this.bootModule("center", () => this.center.init());
      this.scope.add(this.store.events.on("change", ({ next, keys }) => {
        if (keys.includes("language")) {
          setLocale(detectLocale(next.language, this.platform.spotifyLocale(), typeof navigator !== "undefined" ? navigator.language : null));
          this.chrome.refreshLabels();
          if (this.activeWs) {
            const cur = this.activeWs;
            this.closeWorkspace();
            this.openWorkspace(cur);
          }
        }
        if (keys.includes("profiling")) this.profiler.setEnabled(next.profiling);
        this.profiler.measure("theme.apply", () => this.theme.apply(next));
      }));
      const syncColor = (img) => {
        if (!img) return;
        this.theme.extractArtworkColor(img, this.store.get(), () => this.theme.apply(this.store.get()));
      };
      this.scope.add(this.platform.events.on("song", (s) => syncColor(s.track?.image)));
      syncColor(this.platform.snapshot().track?.image);
      this.scope.interval(() => {
        if (this.store.get().appearanceMode === "daynight") this.theme.apply(this.store.get());
      }, 6e4);
      this.scope.on(document, "keydown", (e) => {
        if (e.key === "Escape") {
          if (this.palette.isOpen) return this.palette.close();
          if (this.cinematic.isOpen) return this.cinematic.close();
          if (this.activeWs) return this.closeWorkspace();
        }
        const target = e.target;
        const tag = target?.tagName || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
        const sc = this.store.get().shortcuts;
        if (matches(e, sc.palette)) {
          e.preventDefault();
          this.palette.toggle();
        } else if (matches(e, sc.settings)) {
          e.preventDefault();
          this.toggleWorkspace("settings");
        } else if (matches(e, sc.cinematic)) {
          e.preventDefault();
          this.cinematic.toggle();
        } else if (matches(e, sc.history)) {
          e.preventDefault();
          this.toggleWorkspace("history");
        } else if (matches(e, sc.center)) {
          e.preventDefault();
          this.center.openTab();
        } else if (matches(e, sc.focus)) {
          e.preventDefault();
          this.focus.toggle();
        } else if (matches(e, sc.shuffle)) {
          e.preventDefault();
          openShufflePreviewModal(this.platform, this.store, this.history);
        }
      });
      if (typeof window !== "undefined") {
        this.scope.on(window, "beforeunload", () => this.dispose());
      }
    }
    toggleWorkspace(id) {
      if (this.activeWs === id) this.closeWorkspace();
      else this.openWorkspace(id);
    }
    openWorkspace(id, category) {
      this.closeWorkspace();
      const host = q("mainView") ?? document.body;
      this.activeWs = id;
      this.profiler.measure(`open.${id}`, () => {
        if (id === "settings") {
          this.wsEl = mountSettingsWorkspace(host, {
            store: this.store,
            platform: this.platform,
            history: this.history,
            theme: this.theme,
            profiler: this.profiler,
            timer: this.timer,
            layout: this.layout,
            initialCategory: category,
            onClose: () => this.closeWorkspace(),
            openHistory: () => this.openWorkspace("history"),
            openShufflePreview: () => openShufflePreviewModal(this.platform, this.store, this.history)
          });
        } else {
          this.wsEl = mountHistoryWorkspace(host, {
            history: this.history,
            platform: this.platform,
            onClose: () => this.closeWorkspace()
          });
        }
      });
    }
    closeWorkspace() {
      this.wsEl?.remove();
      this.wsEl = null;
      this.activeWs = null;
    }
    openCenterTab(tab) {
      this.center.openTab(tab);
    }
    async diagnostics() {
      const report = await buildSanitizedReport({ cfg: this.store.get(), platform: this.platform, history: this.history, theme: this.theme, profiler: this.profiler });
      const g = this.layout.geometry;
      return {
        ...report,
        titlebar: this.titlebar.report(),
        layout: { ...this.layout.measure(), expected: { left: g.leftWidth, main: g.mainWidth, right: g.rightWidth } },
        queue: (() => {
          const m = this.platform.queue().model;
          return { current: m.current ? { uri: m.current.uri, uid: m.current.uid ?? null } : null, next: m.next ? { uri: m.next.uri, uid: m.next.uid ?? null, section: m.nextSection } : null, counts: { queued: m.queued.length, context: m.context.length, autoplay: m.autoplay.length }, droppedCurrent: m.droppedCurrent };
        })()
      };
    }
    dispose() {
      this.closeWorkspace();
      this.palette.dispose();
      this.cinematic.dispose();
      this.center.dispose();
      this.mini.dispose();
      this.dock.dispose();
      this.libTabs.dispose();
      this.titlebar.dispose();
      this.chrome.dispose();
      this.layout.dispose();
      this.focus.dispose();
      this.timer.dispose();
      this.history.dispose();
      this.platform.disconnect();
      this.profiler.dispose();
      this.store.flush();
      this.scope.dispose();
    }
  };
  function bootstrap() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const prev = window.__OBSIDIAN__;
    if (prev?.dispose) {
      try {
        prev.dispose();
      } catch {
      }
    }
    let tries = 0;
    const startNow = () => {
      const app = new ObsidianApp();
      app.start();
      window.__OBSIDIAN__ = {
        version: VERSION,
        releaseName: RELEASE_NAME,
        openSettings: (cat) => app.openWorkspace("settings", cat),
        openHistory: () => app.openWorkspace("history"),
        openCinematic: () => app.cinematic.open(),
        toggleMini: () => app.mini.toggle(),
        toggleFocus: () => app.focus.toggle(),
        setPreset: (name) => app.store.update({ preset: name }),
        getPreset: () => app.store.get().preset,
        openPalette: () => app.palette.open(),
        swapSidebars: () => app.layout.swapSidebars(),
        resetLayout: () => app.layout.resetLayout(),
        diagnostics: () => app.diagnostics(),
        hitTest: () => app.titlebar.audit(false),
        dispose: () => app.dispose()
      };
    };
    const wait = () => {
      if (SpotifyPlatform.isReady() || tries >= 40) return startNow();
      tries++;
      setTimeout(wait, 150);
    };
    wait();
  }
  if (typeof window !== "undefined" && typeof globalThis.process === "undefined") {
    bootstrap();
  }
})();
