# Obsidian 5.0.0 Architecture

## Directory Layout

```text
Obsidian/
├── src/
│   ├── core/          # lifecycle.ts (Scope/Emitter), dom.ts (safe builder), color.ts, format.ts, keys.ts
│   ├── state/         # config.ts (schema v6 + v3/v4/v5 migrations), store.ts (ConfigStore + KV)
│   ├── platform/      # selectors.ts (fallback registry), track.ts (normalizer), spotify.ts (adapter)
│   ├── design-system/ # theme.ts (diffed CSS token engine + bounded artwork color cache)
│   ├── icons/         # map.ts, generated.ts (build-time Material Symbols SVG paths), index.ts
│   ├── components/    # ui.ts (Switch, Slider, Select, Segmented, Modal, Confirm, PresetThumb)
│   ├── i18n/          # index.ts, en.ts, pl.ts (100% key parity, Intl plural/date/number)
│   ├── navigation/    # chrome.ts (topbar + workspace lifecycle), palette.ts (Command Palette)
│   ├── playback/      # dock.ts, lyricsSync.ts, sleepTimer.ts, focusMode.ts
│   ├── queue/         # center.ts (Playback Center: Now Playing, Lyrics, Queue)
│   ├── cinematic/     # cinematic.ts (Cinematic Experience 3.0)
│   ├── shuffle/       # engine.ts (pure Intelligent Shuffle + seeded PRNG)
│   ├── playlists/     # intelligence.ts (pure analyzer), panel.ts (Shuffle & Playlist modals)
│   ├── history/       # tracker.ts (pure state machine), db.ts (IndexedDB), service.ts, workspace.ts
│   ├── analytics/     # aggregate.ts (single-pass metrics + CSV), importer.ts, workspace.ts
│   ├── settings/      # workspace.ts (29-category searchable Settings Workspace)
│   ├── performance/   # profiler.ts (opt-in PerformanceObserver, timings, sanitized errors)
│   ├── diagnostics/   # view.ts (Diagnostics panel + redacted JSON report)
│   └── main.ts        # ObsidianApp orchestrator + Spicetify bootstrap
├── styles/            # 00-tokens.css .. 08-workspaces.css (compiled into user.css)
├── scripts/build.mjs  # Icon extraction + esbuild IIFE bundle + CSS concatenation
└── tests/             # unit/ + integration/ (Node native test runner)
```

## Key Architectural Decisions

1. **Single Platform Boundary (`SpotifyPlatform`)**: No feature module accesses `Spicetify` globals directly. Every capability is feature-detected (`capabilities()`), allowing graceful fallback when Spotify updates or removes internal APIs.
2. **Explicit Disposal (`Scope`)**: Every event listener, timer, and observer is registered on a `Scope`. Calling `dispose()` (on theme reload or `beforeunload`) tears down all resources cleanly with zero leaks.
3. **Diffed Visual Updates**: `ThemeEngine` tracks previously written CSS custom properties and only calls `setProperty` when values actually change, coalesced via `requestAnimationFrame`. `ConfigStore` debounces `localStorage` writes (250ms) independently of immediate visual updates.
4. **No Destructive React Tree Edits**: Obsidian never mutates Spotify's internal React fiber trees. Workspaces mount as overlay regions inside `.Root__main-view`, and the Playback Dock / Playback Center preserve native elements for fallback and native triggers.
5. **Fault Isolation**: `ObsidianApp.bootModule()` wraps each subsystem in try/catch and records initialization status and duration in `Profiler`. One failing module cannot break Spotify playback or navigation.
6. **Extensibility**: Because `HistoryService`, `SpotifyPlatform`, and `ConfigStore` communicate through typed `Emitter` events, optional future integrations (such as JamRelay) can subscribe cleanly without coupling to UI modules. Obsidian remains 100% standalone.
