# Obsidian 5.1.1 — Layout Engine Recovery

A cohesive, responsive Spotify Desktop experience for **Spicetify 2.46.7** on Windows 11, focused on layout stability, native compatibility, and refined visual craft.

## Key Capabilities
- **Authoritative Responsive Layout Engine**: Resizable, collapsible, and swappable Left Library & Right Playback Center sidebars (`grid-template-areas` without reparenting Spotify's React tree), automatic responsive collapse on narrow windows, and one-click layout reset.
- **Compact Single-Row Playback Dock**: ~72–76px vertically centered bar (`Artwork | Metadata | Save | Shuffle | Prev | Play/Pause | Next | Repeat | Elapsed | Seek | Duration | Compact Volume | Utilities + Overflow Menu`), zero glowing borders, smooth rAF timeline updates.
- **Repaired Playback Center**: Synchronized Now Playing, Lyrics, and Queue tabs (with async `PlayerAPI.getQueue()` fallback, explicit empty/error states, one-click native Spotify panel toggle, swap, cinematic, and collapse controls).
- **Reliable Workspace Lifecycle**: Custom workspaces (Settings, Listening History) close immediately on Home click (even when already on `/`), Back/Forward, Search focus/input, Library clicks, Escape, or Close button.
- **Unified Component System & Material Symbols Rounded**: 91 locally bundled official Material Symbols Rounded glyphs (zero external CDN), custom accessible Dropdowns (replacing native `<select>` popups), switches, sliders, and scrollbar-free context menus.
- **Restored Home & Cohesive Artist/Album/Playlist Pages**: Tonal card hierarchy, consistent 12–16px spacing, preserved native virtualization and interactions.
- **Cinematic Mode, Intelligent Shuffle, Playlist Intelligence, Local Listening History (IndexedDB), Sleep Timer, Focus Mode, Audio Profiles, Privacy Center, Diagnostics, and full `pl-PL` / `en-US` localization**.

## Installation (Spicetify)

```powershell
spicetify config current_theme Obsidian
spicetify config color_scheme Obsidian
spicetify config inject_theme_js 1
spicetify apply
```

## Build & Test from Source

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

## Rollback

Git checkpoints are available locally (`v5.0.0-archive`, `v4.0.0-baseline`), and previous configurations are backed up in `localStorage` under `obsidian:config:backup`.

```powershell
git checkout v4.0.0-baseline -- theme.js user.css color.ini manifest.json README.md CHANGELOG.md
spicetify apply
```

## 5.3.0 highlights

Floating dock with three regions, Library tabs and a single collapse cycle, full-height columns (drag a column's bottom edge), Focus Mode with Pomodoro, custom Connect device picker, Picture-in-Picture mini player, cinematic island styles + clock settings, Basic/Advanced settings, font for the whole app, artist/album facts in the Playback Center (real Spotify data only).

Runtime check: launch Spotify with `--remote-debugging-port=9222`, run `await __OBSIDIAN__.diagnostics()` and `__OBSIDIAN__.hitTest()` in DevTools. See `CHECKLIST-5.2.0.md` for verification status and known gaps.
