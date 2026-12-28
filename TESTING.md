# Testing & Verification Guide

## Automated verification

```powershell
npm run check     # typecheck + unit/integration tests + production build + release verification
npm run verify    # release verification only (see below)
npm run test:ui   # scenarios in a headless browser with a mocked Spotify client
npm run bench     # interface measurements on the same mock (run it alone)
npm run dist      # build, verify and package dist/obsidian-<version>.zip
```

- **Unit tests (`tests/unit/`)**: configuration validation and migrations (v3–v8), i18n key parity, color/format helpers, Intelligent Shuffle, queue model (current vs. next, repeated tracks), layout geometry (including the icon rail), history tracker/importer, 5.3/6.0 configuration fields.
- **Integration tests (`tests/integration/runtime.test.ts`)**: the full application lifecycle against a DOM harness and a mocked `Spicetify`: mounting, workspace dismissal, Cinematic and command palette lifecycle, live preset/language switching, repeated init/dispose without leaked listeners, timers or observers, graceful behaviour when Spicetify APIs are missing.
- **Release verification (`scripts/verify.mjs`)**: version sync (package, lockfile, runtime constant, bundle banners, changelog), Spicetify Marketplace manifest schema, `color.ini` keys, bundled font integrity (pinned SHA-256 of the official file, byte-for-byte embedding in `user.css`, license present), no external `url()`/`@import` in `user.css`, `theme.js` network hosts within the allow-list, no `eval`, no personal paths in tracked files.

Mocked tests do not replace verification inside Spotify.

## Obsidian Radar

`tests/unit/radar-*.test.ts` cover parsing, errors, countdown, merging, prices, changes, storage, caching and external sources. `node tests/harness/scenarios.mjs radar` checks in a browser that nothing Radar-specific is requested before opening, every section renders, a quick artist switch shows no old data and repeated open/close leaves no elements behind. Radar tests never control playback.

## Manual Spotify Desktop Runtime Verification Checklist

Automated tests use mocked Spicetify APIs and do **not** replace live verification inside Spotify Desktop on Windows 11. After running `spicetify apply`, verify:

1. **Window Chrome & Navigation**:
   - Click Back, Forward, Home, Profile, Notifications, and Obsidian topbar buttons once — verify single-click response (no double-click needed).
   - Drag the empty topbar region to move/snap the window; verify Minimize, Maximize/Restore, and Close buttons do not overlap custom controls.
2. **Settings & Search Lifecycle**:
   - Open Settings (`Alt+O`), then type in the Spotify Search bar — verify Settings closes immediately and Search results are visible.
   - Open Settings, then click a playlist in the Left Sidebar or Home — verify Settings closes immediately.
3. **Playback Dock & Playback Center**:
   - Verify all player presets look distinct and respond to Play/Pause, Next/Prev, Seek, Volume, Mute, Shuffle, Repeat, Favorite.
   - Verify Playback Center tabs (`Now Playing`, `Lyrics`, `Queue`) show real live track, lyrics, and queue data, and the native fallback toggle works.
4. **Cinematic**:
   - Open Cinematic (`Alt+L`): the settings button at the top right opens the panel on the right and scales the whole picture beside it, scenes switch at the top or with keys 1 to 4, window buttons stay at the top right, lyrics follow seeking and track changes, and controls hide while playing.
   - Escape goes back one step at a time: settings panel, Cinematic.
5. **Context Menus & Card Grids**:
   - Right-click tracks/playlists — verify zero horizontal scrollbars.
   - Inspect Home, Artist, Album, and Playlist pages — verify cards do not touch or overlap and hover states are not clipped.
6. **Needs a person at the computer** (automation would take over the mouse):
   - Window buttons: click, maximize and restore, the Snap Layouts flyout, dragging and double-clicking the bar, another display scale such as 125 %.
7. **Runtime Diagnostic Helper**:
   - In Spotify DevTools Console, run `await window.__OBSIDIAN__.diagnostics()` to inspect live selector matches, capability flags, listener/timer/observer counts, and recent sanitized errors.
