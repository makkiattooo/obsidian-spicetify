# Changelog

## 5.0.0 — Intelligence & Unified Experience (2026-12-18)

### Architecture & Tooling
- Replaced the monolithic `theme.js` / `user.css` with a modular TypeScript (`src/`) and modular CSS (`styles/`) architecture compiled via `scripts/build.mjs` (`esbuild`).
- Added centralized `Scope` lifecycle management (zero-leak disposal of listeners, timers, observers), `SpotifyPlatform` capability-checked adapter, `SELECTORS` fallback registry, and fault-isolated module startup.
- Added configuration schema **v6** with automatic, backup-preserving migrations from schemas **v3, v4, and v5**.

### Critical Runtime Fixes
- **Window Chrome & Single-Click Navigation**: Enforced `-webkit-app-region: no-drag` on all topbar interactive containers and reserved `148px` clearance for native Windows minimize/maximize/close controls.
- **Settings / Search Overlap**: Workspaces mount inside `.Root__main-view` and automatically dismiss on Spotify route changes, topbar/library navigation clicks, or typing in the search bar.
- **Playback Center**: Rebuilt right sidebar (`Now Playing`, `Lyrics`, `Queue`) driven directly by `SpotifyPlatform` state with loading/empty/error states and one-click native Spotify panel fallback.
- **Context Menus**: Fixed horizontal scrollbars via `overflow-x: hidden`, content-adaptive width, and viewport-safe `max-width`/`max-height`.
- **Card Grids**: Scoped `--grid-gap` strictly to shelf/card containers without breaking unrelated Spotify grids.
- **Cinematic 3.0 Clearance**: Added top-bar clearance (`46px` non-fullscreen) so controls never collide with native Windows window buttons.

### New & Rebuilt Features
- **Material Symbols Rounded**: Locally bundled 85 genuine Google Material Symbols Rounded glyphs (`FILL 0` & `FILL 1`) with zero external CDN requests.
- **Playback Dock**: Complete 3-section rebuild with 5 genuinely distinct layouts (`floating`, `integrated`, `compact`, `expanded`, `minimal`), 44–56px primary play/pause control, and rAF-interpolated seek updates without full-dock rerenders.
- **Cinematic Experience 3.0**: 6 display modes (`tv`, `lyrics`, `artwork`, `clock`, `nowplaying`, `ambient`), 6 background modes, TV-scale typography, real syllable highlighting when available, auto-hide idle controls, and fullscreen lifecycle support.
- **Obsidian Intelligent Shuffle & Smart Queue**: 11 modes (including deterministic seeded testing, artist separation, graceful constraint relaxation, metadata-based Flow, and queue preview before applying).
- **Local Listening History & Music Analytics**: IndexedDB (`obsidian-history`) event tracker excluding paused time and seeks, 10 time ranges, KPIs + period comparison, activity/hourly/weekday charts, 16-week calendar heatmap, drill-downs, Listening Goals, CSV/JSON export, and local Spotify Extended/Basic Streaming History JSON importer with overlap deduplication and cancellation.
- **Playlist Intelligence**: Read-only duplicate detection (exact URI + normalized title/artist), artist/album distribution, diversity score, and local play insights.
- **Sleep Timer, Focus Mode, Audio Profiles, Privacy Center, Diagnostics & Opt-in Profiler**.
- **Complete `en-US` and `pl-PL` Localization** with `Intl` formatting and pluralization.

## 4.0.0 — Desktop Reimagined
- Initial monolithic release with schema v5, basic settings workspace, and presets.
