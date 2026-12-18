# Obsidian 4.0.0 — Desktop Reimagined

A complete, modular Spicetify `2.46.7` theme for Spotify Desktop on Windows. Built with zero external dependencies, zero telemetry, local-only persistence, and full Polish (`pl-PL`) and English (`en-US`) localization.

## What's New in 4.0.0

- **Rebuilt Playback Dock**: Geometrically centered transport controls, configurable album artwork (`56–72px`) with click action (`navigate`, `cinematic`, `fullscreen`), prominent play/pause button (`44–52px`), and 4 distinct layouts: **Floating Dock**, **Integrated Dock**, **Compact Player**, and **Expanded Player**.
- **Playback Center (Right Sidebar)**: Cohesive 3-tab header (**Now Playing** | **Lyrics** | **Queue**) with inline synchronized lyrics, configurable visibility of artist bio/credits/related sections, and independent sidebar width.
- **Obsidian Library (Left Sidebar)**: Refined hierarchy, consistent artwork sizing across `compact`/`comfortable`/`spacious` densities, configurable width, optional hiding of identifiable podcasts/audiobooks, and full preservation of native drag-and-drop, folders, and context menus.
- **Cinematic Experience 2.0**:
  - **4 Display Modes**: `TV Mode` (balanced 36%/64% artwork + large responsive lyrics), `Lyrics Only`, `Artwork Only`, and `Minimal Clock`.
  - **5 Background Modes**: True pure `#000000` `AMOLED`, `Static Color`, `Ambient Artwork Gradient`, `Blurred Artwork`, and `Dark Gradient`.
  - Dedicated cinematic playback dock with seek bar, timestamps, volume, mode switcher, native `requestFullscreen()`, configurable sync offset (`-2000ms` to `+2000ms`), and auto-hide inactivity timer.
- **15-Category Settings Workspace (`Alt + O`)**: Properly contained inside `.Root__main-view` without obscuring the playback dock or global navigation. Includes live search, realistic miniature app preset previews, custom preset creation/deletion, `.json` file export/import, per-category reset, and confirmed full reset.
- **Command Palette (`Ctrl + K`)**: Fast keyboard access to settings, presets, dock layouts, cinematic mode, navigation, and playback actions.
- **Safe Schema Migration**: Automatically migrates Obsidian `3.0.0` (`v3`) and `3.1.0` (`v4`) settings into `schemaVersion: 5` (`obsidian:config:v5`).

## Installation

1. Ensure the theme directory is located at `%APPDATA%\spicetify\Themes\Obsidian`.
2. Enable theme JavaScript injection and apply in PowerShell:

```powershell
spicetify config current_theme Obsidian
spicetify config color_scheme Obsidian
spicetify config inject_theme_js 1
spicetify apply
```

## Default Keyboard Shortcuts (Configurable)

- **Obsidian Settings**: `Alt + O`
- **Cinematic Experience**: `Alt + L`
- **Command Palette**: `Ctrl + K` (can be disabled in Settings → Navigation if you prefer Spotify's native binding)
- **Exit Active Overlay**: `Escape`

## Compatibility & Known Platform Limitations

- **Target**: Spotify Desktop (Windows) + Spicetify `2.46.7`.
- **Standalone Mini-Player**: Spotify Desktop controls native Picture-in-Picture via its internal window API; Obsidian preserves Spotify's native PiP/Miniplayer button rather than attempting unsupported window spawning.
- **Word-by-Word Lyrics**: Enabled strictly when genuine word/syllable timing data (`syllables`) is present in Spotify's lyrics response. Obsidian never fabricates word timings.
- **Dynamic Album Colors**: Requires CORS-accessible album art; if blocked by CDN headers, Obsidian safely falls back to your active preset accent color.

## Troubleshooting

- **Settings / Cinematic / Command Palette do not open**: Verify `spicetify config inject_theme_js 1` is enabled and re-run `spicetify apply`.
- **Want zero blur or instant interactions**: Toggle **Performance Mode** via `Ctrl + K` or Settings → Performance.

## License

MIT — see [LICENSE](LICENSE).
