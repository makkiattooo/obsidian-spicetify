<h1 align="center">Obsidian</h1>
<p align="center"><strong>Spotify Desktop, engineered for control, clarity, and focus.</strong></p>

<p align="center">
  <a href="https://github.com/makkiattooo/obsidian-spicetify/releases"><img src="https://img.shields.io/badge/release-7.1.3-8ab4ff?style=flat-square" alt="Release 7.1.3"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-52525b?style=flat-square" alt="MIT License"></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/telemetry-none-22c55e?style=flat-square" alt="No Telemetry"></a>
  <a href="docs/TRANSLATING.md"><img src="https://img.shields.io/badge/languages-15-52525b?style=flat-square" alt="15 Languages"></a>
</p>

<p align="center">
  <img src="docs/screenshots/album-page.png" alt="An album page in Obsidian with the right panel" width="100%">
</p>

Obsidian is a modular interface and enhancement suite for Spotify Desktop built on [Spicetify](https://spicetify.app). It replaces Spotify's pages, panels, menus and player bar with its own, and leaves playback and your account to Spotify itself.

> Developed and verified on Windows 11 with Spotify Desktop and Spicetify. Spotify updates its client without notice; if a Spotify update disrupts layout or controls, run `spicetify restore` followed by `spicetify backup apply`. Obsidian is an unofficial project and is not affiliated with Spotify, Microsoft, or Spicetify.

---

## Why Obsidian

Most Spicetify themes stop at colors and spacing. Obsidian is a complete interface layer:

- **Own pages:** Playlists, albums, artists, liked songs, search, Browse, podcasts and profiles, with five track-list layouts, columns, filters and sorting. Any page can be handed back to Spotify.
- **Modular Home (59 modules):** A 12-column grid you can drag, resize, lock and undo, with presets and JSON export. Switch live between Obsidian, Hybrid and Spotify's own Home.
- **Theme Studio:** 55 colors by meaning, a live preview you can click, HEX/RGB/HSL/OKLCH, a palette generator, a contrast check, undo, comparison, import and export. Eight built-in themes.
- **Layout and player:** Choose and order the buttons of the top bar and the player, join panels into one surface, and save the whole interface as a profile. The top bar editor has a live preview at different window widths and a visibility priority for every button.
- **Playlists:** Edit details and cover, manage collaborators, start a Blend invitation, and see on every track which playlists already hold it.
- **Cinematic mode:** Four scenes (Cover, Lyrics, Video, Clock) that remember their own settings, with one panel beside the live picture for everything from the background to fine details.
- **Command palette and shortcuts:** `Ctrl+K` searches Spotify, your library, settings and commands. Every action can get its own shortcut, and macros combine them.
- **Obsidian Insights:** Listening time, streaks, rankings and trends from a history kept only on your computer. Imports Spotify's own history export.
- **Synchronized lyrics:** From Spotify, with LRCLIB and lrc.red as fallback.
- **Typography:** Cascadia Code is bundled; any system or Google font can replace it.
- **15 languages**, all complete.

---

## Product Views

### Cinematic Mode
Full-screen listening with controls that hide by themselves. The button at the top left opens the quick panel.

<p align="center">
  <img src="docs/screenshots/cinematic-panel.png" alt="Cinematic mode with the 7.0.0 quick panel open" width="100%">
</p>

### Theme Studio
Click any part of the preview to change its color. Nothing is stored until you save.

<p align="center">
  <img src="docs/screenshots/theme-studio.png" alt="Theme Studio with the live preview and color picker" width="100%">
</p>

### Obsidian Insights
Live listening analytics updated while tracks play, backed by incremental per-day entity aggregates and local-only storage.

<p align="center">
  <img src="docs/screenshots/insights.png" alt="Obsidian Insights local listening analytics" width="100%">
</p>

More views are in the **[Full Interface Gallery](docs/GALLERY.md)**.

---

## Installation

### Prerequisites
- **Spotify Desktop** (standard desktop installer, not Microsoft Store).
- **Spicetify** installed and initialized (`spicetify backup apply` run at least once). See the [Spicetify Getting Started Guide](https://spicetify.app/docs/getting-started).
- Node.js / npm are not required for installation.

### Quick setup (Windows)

With Spotify from spotify.com installed and opened once, run in PowerShell:

```powershell
irm https://obsidian.jamrelay.com/i | iex
```

It redirects to [i.txt](i.txt), which runs `setup.ps1` of the latest release: Spicetify is installed with [its official installer](https://github.com/spicetify/cli) if missing (third-party code, not checksum-verified), then Obsidian. New in 7.1.3 and not yet tried on a clean computer.

### Option 1: Spicetify Marketplace (Recommended)
Configure Spicetify to use the `marketplace` theme slot once:

```powershell
spicetify config current_theme marketplace
spicetify config color_scheme ""
spicetify config inject_css 1 replace_colors 1 inject_theme_js 1
spicetify apply
```

In Spotify:
1. Open **Marketplace → Themes**.
2. Change **Sort by** to **Last updated**.
3. Search for **Obsidian** (click **Load more** once if needed), click **Install**, and reload Spotify (`Ctrl+R`).

Marketplace delivers `user.css` and `color.ini` and loads the hosted `theme.js` from GitHub Pages. Details: [docs/MARKETPLACE.md](docs/MARKETPLACE.md).

### Option 2: Manual Installation (Windows PowerShell)
1. Download `obsidian-7.1.3.zip` from [GitHub Releases](https://github.com/makkiattooo/obsidian-spicetify/releases) and extract it.
2. Run in PowerShell from the extracted folder:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\install.ps1
```

`install.ps1` copies Obsidian to `<Spicetify userdata>\Themes\Obsidian` (backing up any existing folder), configures Spicetify, and runs `spicetify backup apply`. Pass `-WhatIf` to preview or `-NoApply` to skip applying.

On other platforms, copy `user.css`, `theme.js`, `color.ini`, and `manifest.json` into `<spicetify path userdata>/Themes/Obsidian` and run:

```powershell
spicetify config current_theme Obsidian color_scheme Obsidian inject_css 1 replace_colors 1 inject_theme_js 1
spicetify backup apply
```

---

## Updating & Uninstalling

- **Check for updates in-app:** Open **Settings → Diagnostics → Updates** to check GitHub Releases (supports both `beta` and `stable` channels with SemVer comparison and release notes).
- **Marketplace installs:** restart Spotify; `theme.js` and `user.css` are downloaded at every start (the stylesheet can be up to 12 hours late).
- **Manual installs (Windows):** reloading Spotify installs nothing. Run in PowerShell; it checks the download, keeps a backup and restarts Spotify:

```powershell
irm https://obsidian.jamrelay.com/u | iex
```

To restore the previous version: `irm https://obsidian.jamrelay.com/r | iex`. Both redirect to [u.txt](u.txt) and [r.txt](r.txt), which you can read first.
- **Data preservation:** Settings, custom presets, dashboard layouts, and IndexedDB listening history are stored in Spotify's local storage and preserved automatically across upgrades.

To uninstall:

```powershell
.\uninstall.ps1 -WhatIf       # preview
.\uninstall.ps1               # revert to default Spicetify theme
.\uninstall.ps1 -Restore      # restore stock Spotify
.\uninstall.ps1 -RemoveFiles  # move Themes\Obsidian aside (never deleted)
```

---

## Configuration & Shortcuts

Open **Settings** with the gear in the top bar or `Alt+O`. Obsidian's settings and Spotify's own are two groups with one search. The whole configuration can be exported and imported as JSON. All shortcuts can be changed; these are the defaults:

| Shortcut | Action |
|---|---|
| `Ctrl+K` | Command Palette: catalogue, library, pins, history, devices and commands (`>` for commands only, `Ctrl+Enter` to play) |
| `Alt+O` | Obsidian Settings |
| `Alt+L` | Cinematic Mode |
| `Alt+P` | Toggle Playback Center |
| `Alt+F` | Focus Mode |
| `Alt+H` | Listening History |
| `Alt+S` | Intelligent Shuffle Preview |

---

## Privacy, Compatibility & Troubleshooting

- **Zero telemetry:** Obsidian sends no analytics, crash reports, or account identifiers anywhere. Fallback lyrics queries (`lrclib.net`, `lrc.red`) send only public track metadata when Spotify returns no lyrics; GitHub Releases is contacted only when you click *Check for updates*. Full details: [PRIVACY.md](PRIVACY.md).
- **Compatibility:** Developed and verified on Windows 11, Spotify Desktop `1.3.14.3042`, Spicetify `2.46.7`. macOS and Linux have not been formally tested.
- **Slow start with Marketplace:** Spicetify Marketplace downloads its whole catalogue at every start. From a copy of this repository, `npm run marketplace:defer` followed by `spicetify apply` postpones that until you open the store (`npm run marketplace:defer -- --restore` undoes it). Obsidian itself does not need Marketplace.
- **Known limits:** Windows draws the native window buttons, so their icons stay white. Preferences, discography, lyrics, concerts, single episodes and the full-page queue are still Spotify's pages in Obsidian's colors. See the [changelog](CHANGELOG.md).
- **Troubleshooting:** Open **Settings → Diagnostics** to copy a redacted diagnostic report (versions, capabilities, counters, recent errors — no tokens or personal data).

---

## Contributing & Documentation

Contributions, bug reports, and native translation reviews are welcome. To build and test locally (requires Node.js 22+):

```powershell
npm install
npm run check   # typecheck + unit/integration tests + build + release verification
```

- [Interface Gallery](docs/GALLERY.md)
- [Changelog](CHANGELOG.md)
- [Privacy Policy](PRIVACY.md)
- [Architecture](ARCHITECTURE.md)
- [Marketplace Readiness](docs/MARKETPLACE.md)
- [Translating Guide](docs/TRANSLATING.md)
- [License (MIT)](LICENSE) · [Third-Party Notices](THIRD_PARTY_NOTICES.md)
