# Obsidian Architecture

## Directory Layout

```text
Obsidian/
├── src/
│   ├── core/          # lifecycle.ts (Scope/Emitter), dom.ts (safe builder), color.ts, format.ts, keys.ts
│   ├── state/         # config.ts (schema v9, migrations from v3), studio.ts (themes, bars, library, macros, profiles), store.ts (ConfigStore + KV)
│   ├── platform/      # selectors.ts (fallback registry), track.ts (normalizer), spotify.ts (adapter)
│   ├── layout/        # engine.ts (authoritative responsive grid, resize handles, collapse, sidebar swap)
│   ├── design-system/ # theme.ts (diffed CSS token engine + bounded artwork color cache)
│   ├── icons/         # map.ts, generated.ts (91 build-time Material Symbols SVG paths), index.ts
│   ├── components/    # ui.ts (Button, Switch, Slider, Custom Dropdown, PopoverMenu, Modal, Confirm)
│   ├── i18n/          # index.ts, en.ts, pl.ts locales/ (15 languages, full key parity, Intl plural/date/number)
│   ├── navigation/    # chrome.ts (topbar + workspace lifecycle), palette.ts (Command Palette)
│   ├── playback/      # dock.ts (single-row dock), lyricsSync.ts, sleepTimer.ts, focusMode.ts
│   ├── queue/         # center.ts (repaired Playback Center: Now Playing, Lyrics, Queue)
│   ├── cinematic/     # cinematic.ts (refined Cinematic mode)
│   ├── shuffle/       # engine.ts (pure Intelligent Shuffle + seeded PRNG)
│   ├── playlists/     # intelligence.ts (pure analyzer), panel.ts (Shuffle & Playlist modals)
│   ├── history/       # tracker.ts, db.ts (IndexedDB), service.ts, utils.ts, workspace.ts
│   ├── settings/      # workspace.ts (searchable Settings Workspace with Layout controls)
│   ├── performance/   # profiler.ts (opt-in PerformanceObserver, timings, sanitized errors)
│   ├── diagnostics/   # view.ts (Diagnostics panel + redacted JSON report)
│   └── main.ts        # ObsidianApp orchestrator + Spicetify bootstrap
├── styles/            # 00-tokens.css .. 12-studio.css (compiled into user.css)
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

## 5.3.0 additions

- **Title bar / hit testing** (`navigation/titlebar.ts`): audits every nav control with `elementFromPoint` and app-region resolution *in DOM order* (a later `drag` layer overrides an earlier `no-drag`). Exposed as `__OBSIDIAN__.hitTest()` and in `diagnostics()`.
- **Layout** (`layout/engine.ts`, `layout/geometry.ts`): grid track is the only width authority; follows Spotify's native library rail (`ICON_ONLY`), side handles (snap / pull-to-collapse) and bottom handles (`sidebarFullHeight`); discrete changes run in a View Transition. Spotify's grid rows (`top-banner`, `global-nav`) must be preserved.
- **Queue** (`queue/parse.ts`): occurrence-aware current/next model (uid based; repeated tracks kept), sections queue/context/autoplay.
- **Connect / mini player / focus** (`platform/spotify.ts` `connectDevices`, `miniplayer/mini.ts`, `playback/focusMode.ts`).
- **Library tabs** (`navigation/libTabs.ts`) drive Spotify's own chips; **settings** have Basic/Advanced modes and grouped navigation.
- **Metadata**: `artistInfo` / `albumInfo` via `Spicetify.GraphQL` (monthly listeners, bio, verified only when `profile.verified === true`, year/type/tracks/duration); never invented.
- **Performance rule**: no `:has()` page selectors over live virtualised lists (measured ~60–147 ms → ~7 ms median frame in a 684-track scroll test); route kind is a root attribute (`data-ob-route`).
- **Limitations**: Spotify exposes no API to unpin library items; native popovers cannot be re-anchored (hence the custom Connect picker); Document PiP needs a user gesture; follow/unfollow of artists is not implemented.

## 6.1.0-beta.2 additions

- `src/history/`: `db.ts` (IndexedDB v5: events, daily_agg, entity_agg, meta), `aggregates.ts` (pure entity-aggregate maths), `service.ts` (live overlay, dedupe, throttle, worker delegation, rankings/header/track/artist/session stats), `worker.ts` + `workerClient.ts` (analytics worker, bundled to a string and started from a Blob URL), `bench.ts` (disposable-database benchmark, opt-in via `window.__OBSIDIAN__.bench(n)`).
- `src/dashboard/`: grid engine, module registry (50 modules), `kit.ts` (shared UI atoms), `chart.ts`, `picker.ts` (module library), `dialog.ts`, `morph.ts`. Presentation lives in `styles/10-home.css` (`oh-*` classes).
- `src/home/`: context engine (periods, seasons, injectable clock) and header controller.
- `src/navigation/sidebar.ts` (left Obsidian section), `src/navigation/toasts.ts` (ToastDock), `src/queue/insights.ts` (right sidebar sections).
- Data flow: tracker -> `HistoryService` (live overlay + IndexedDB) -> subscribers (Home modules, Insights, sidebars, dock). Heavy windows go through the worker; small ones through the exact in-memory path.
- Bundle: `scripts/build.mjs` builds the worker first and injects it with an esbuild `define`.

## Phase II additions

- `src/pages/`: Obsidian's own pages. `view.ts` maps a route to a page, keeps scroll positions, falls back to Spotify's page and handles a missing connection; `collection.ts`, `artist.ts`, `search.ts` and `browse.ts` draw them. Spotify's page stays mounted underneath with `display: none`.
- `src/library/` (left library), `src/navigation/searchBox.ts` (search dropdown), `src/queue/nowPlaying.ts` (right panel sections; replaces `queue/insights.ts`).
- `src/playback/connect.ts` and `devices.ts`: device transfer state machine and list. A device is active only when the client reports it.
- `src/dashboard/form.ts` (module options and preview), `src/settings/editors.ts` (player and panel editors), `styles/11-pages.css`.
- Configuration schema 8. Version 7 is migrated and left in storage.

## 7.0.0 additions

- `src/core/actions.ts` and `catalog.ts`: the one list of actions. The palette, top bar, player, menus, shortcuts and macros refer to an action by id; settings never hold code.
- `src/components/layer.ts`: one stack for menus, panels, dialogs and tooltips. It owns placement, Escape, outside clicks and focus return.
- `src/design-system/tokens.ts`: colours by meaning, computed from nine base colours. `src/settings/themeStudio.ts` edits a draft; nothing is stored before "Save".
- `src/layout/islands.ts`: geometry of joined panels (pure). `LayoutEngine.setWide()` lends the right panel's room to a workspace without touching the configuration.
- `src/navigation/topbar.ts`, `account.ts` and `windowControls.ts`: top bar, account panels and window buttons.
- `src/platform/client.ts`: private session, offline state, profile and preferences. Spotify adds some of these services after the theme starts, so they are looked for again for 20 s.
- `src/playback/video.ts`: hands Spotify's single video element to the surface that wants it most. There is never a second player.
- `src/pages/show.ts`, `src/pages/profile.ts`, `src/downloads/`, `src/playback/details.ts`.
- `src/cinematic/cinematic.ts`: the panel is a sibling of the picture inside `.ob-cine-host`, so opening it scales the picture as a whole and never restyles the composition. `src/settings/cineStudio.ts` draws the panel, and Settings uses the same one. Miniatures are the real markup, scaled.
- `src/settings/workspace.ts`: `SETTINGS_GROUPS` lists the two groups; one search covers both.
- Configuration schema 9. Older versions are migrated and left in storage.

## 7.1.0 additions

- `src/playlists/`: `membership.ts` (one batched answer to where a track is saved) and `editor.ts` (details, cover, collaborators).
- `src/components/trackExtras.ts`: menu entries for Spotify functions beyond play and queue; `src/platform/services.ts` resolves client services that are not on `Spicetify.Platform`.
- `src/dashboard/fit.ts` and `look.ts`: how every Home module uses its space and appearance options ([docs/widgets.md](docs/widgets.md)).
- `src/playback/shuffleMenu.ts`: the three-mode shuffle selector.
- Compatibility with Spotify functions: [docs/functional-parity.md](docs/functional-parity.md) (Polish).

## 8.0.0 additions

**Obsidian Radar** (`src/radar/`) is one feature module with a single entry from the page host (`?radar=<section>` on an artist route).
- `api.ts` is the only Radar GraphQL caller: definitions from Spicetify first, persisted hashes as fallback, three requests at once, timeout, errors classified from the response body.
- `parse.ts` turns answers into the models of `types.ts`; a part with an unexpected shape is marked broken, not empty.
- `service.ts` caches through the shared `RemoteCache`; `store.ts` persists a bounded cache and snapshots; `changes.ts` compares two real reads and treats the first as a baseline.
- `providers.ts` holds the optional external sources; `ui/` renders, with one clock for all countdowns and one `Scope` per section.
