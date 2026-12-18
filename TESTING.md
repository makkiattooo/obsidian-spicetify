# Testing & Verification Guide

## Automated Verification

Run the full automated suite:

```powershell
npm run typecheck
npm test
npm run build
```

### Coverage Summary
- **Unit tests (`tests/unit/`)**:
  - `config.test.ts`: schema validation, clamping, enum rejection, `v3`/`v4`/`v5` → `v6` migrations, unknown field preservation, backup & corruption recovery, day/night & system preset resolution, per-category reset, `ConfigStore` diffing.
  - `i18n-color-format.test.ts`: 100% key parity between `en-US` and `pl-PL`, Polish & English pluralization, WCAG contrast & dominant color extraction, time/duration formatting, shortcut parsing & Spotify conflict detection, fuzzy search, DOM text/URL sanitization, lyrics parsing & synchronization & instrumental detection.
  - `shuffle-intel.test.ts`: all 11 Intelligent Shuffle modes, seeded determinism, artist separation, graceful constraint relaxation on small sets, 5,000-track performance benchmark (< 250ms), Playlist Intelligence duplicate detection, Queue analysis.
  - `history-analytics.test.ts`: `ListenTracker` (paused time & seek jumps excluded, completion/skip thresholds), `aggregate` single-pass metrics & Shannon diversity, CSV RFC 4180 + formula-injection neutralization, Spotify Extended & Basic Streaming History importer, overlap deduplication, `AbortSignal` cancellation, 20,000-record import benchmark.
- **Integration tests (`tests/integration/runtime.test.ts`)**:
  - Full `ObsidianApp` lifecycle against a representative DOM harness and mocked `Spicetify` runtime: Chrome/Dock/Center mounting with real track, queue, and lyrics data; automatic Settings dismissal on route change and search input; Cinematic & Command Palette lifecycle; live preset & language switching; repeated init/dispose zero-leak check (`counters.listeners === 0`, `counters.timers === 0`, `counters.observers === 0`); graceful degradation when `Spicetify` is unavailable.

## Manual Spotify Desktop Runtime Verification Checklist

Automated tests use mocked Spicetify APIs and do **not** replace live verification inside Spotify Desktop on Windows 11. After running `spicetify apply`, verify:

1. **Window Chrome & Navigation**:
   - Click Back, Forward, Home, Profile, Notifications, and Obsidian topbar buttons once — verify single-click response (no double-click needed).
   - Drag the empty topbar region to move/snap the window; verify Minimize, Maximize/Restore, and Close buttons do not overlap custom controls.
2. **Settings & Search Lifecycle**:
   - Open Settings (`Alt+O`), then type in the Spotify Search bar — verify Settings closes immediately and Search results are visible.
   - Open Settings, then click a playlist in the Left Sidebar or Home — verify Settings closes immediately.
3. **Playback Dock & Playback Center**:
   - Verify all 5 dock layouts (`floating`, `integrated`, `compact`, `expanded`, `minimal`) look visually distinct and respond to Play/Pause, Next/Prev, Seek, Volume, Mute, Shuffle, Repeat, Favorite.
   - Verify Playback Center tabs (`Now Playing`, `Lyrics`, `Queue`) show real live track, lyrics, and queue data, and the native fallback toggle works.
4. **Cinematic Experience 3.0**:
   - Open Cinematic (`Alt+L`); verify top controls clear Windows window buttons, TV lyrics synchronize while seeking and changing tracks, controls auto-hide on idle, and both Escape and the Exit button close it cleanly.
5. **Context Menus & Card Grids**:
   - Right-click tracks/playlists — verify zero horizontal scrollbars.
   - Inspect Home, Artist, Album, and Playlist pages — verify cards do not touch or overlap and hover states are not clipped.
6. **Runtime Diagnostic Helper**:
   - In Spotify DevTools Console, run `await window.__OBSIDIAN__.diagnostics()` to inspect live selector matches, capability flags, listener/timer/observer counts, and recent sanitized errors.
