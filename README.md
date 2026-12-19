<h1 align="center">Obsidian</h1>
<p align="center"><strong>Spotify, reimagined.</strong></p>
<p align="center">A modular, customizable Spotify Desktop experience powered by <a href="https://spicetify.app">Spicetify</a>.</p>

<p align="center">
  <a href="https://github.com/makkiattooo/obsidian-spicetify/releases"><img src="https://img.shields.io/badge/version-6.1.0--beta.3-1c2433?style=flat-square&labelColor=0f0f12&color=8ab4ff" alt="Version 6.1.0-beta.3"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1c2433?style=flat-square&labelColor=0f0f12" alt="MIT License"></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/telemetry-none-1c2433?style=flat-square&labelColor=0f0f12" alt="No Telemetry"></a>
  <img src="https://img.shields.io/badge/languages-15-1c2433?style=flat-square&labelColor=0f0f12" alt="15 Languages">
</p>

<p align="center">
  <img src="docs/screenshots/hero-vogue.png" alt="Obsidian Home Dashboard with synchronized lyrics, queue, Spotify Connect, and Playback Center" width="960">
</p>

> **Public beta.** Obsidian is developed and tested on Windows 11 with Spotify Desktop and Spicetify. Spotify updates its desktop client without notice, so occasional regressions are possible — please report issues on GitHub.

Obsidian is an enhancement layer and interface architecture for Spotify Desktop installed via Spicetify. It is **not** a standalone streaming client: Spotify's own playback engine, account session, and catalog are used directly. Obsidian is unofficial and is not affiliated with, endorsed by, or sponsored by Spotify, Microsoft, or Spicetify.

---

## Highlights

### Customizable Home Dashboard (50 Modules)
Switch live between **Obsidian Dashboard**, **Hybrid Home**, and **Native Spotify Home** without restarting Spotify.
- 12-column responsive grid with pointer drag-and-drop, horizontal and vertical resizing, deterministic collision resolution, keyboard editing (`Arrow` / `Shift+Arrow` / `Delete`), Undo/Redo, locking, and JSON layout import/export.
- **50 production modules** across 5 categories: Playback (11), Library (9), Discovery (7), Utility (6), and Analytics (16).
- **6 built-in presets** (Minimal, Productivity, Discovery, Analytics, Classic, Custom) plus context-aware greetings and optional ambient atmosphere.

### Live Listening Analytics & Insights
All analytics are computed **100% locally** in your browser's IndexedDB (`obsidian-history`) — nothing leaves your machine.
- Live overlay updates today's listening time, rankings, and streaks while a track is still playing.
- Incremental per-day entity aggregates (`daily_agg`, `entity_agg`) and an off-main-thread Web Worker keep large histories responsive.
- Interactive charts, activity heatmap, top tracks/artists/albums, and Spotify Extended Streaming History / Account Data JSON import (with PII fields stripped automatically).

### Synchronized Lyrics (Multi-Provider)
- **Home Lyrics module**, **Playback Center Lyrics tab**, and **Cinema Mode** all share synchronized line highlighting, smooth container-only auto-scroll, click-to-seek, manual scroll detection with *Resume sync*, and immediate updates on track changes.
- Multi-provider chain: **Spotify `color-lyrics/v2`** → **LRCLIB** → **lrc.red**, with distinct states for loading, unavailable media types, missing lyrics, and retryable provider errors.

### Spotify Connect Integration
- Built-in device picker in the playback dock and dedicated Home Connect module with localized device types and one-click transfer (`ConnectTransferAPI` + `ConnectAPI`).
- Remote track-change detection, timestamped progress fallback for remote playback, and mid-track hand-off splitting in listening analytics so playback time is never double-counted.

### Playback Dock, Playback Center & Cinema Mode
- **Floating single-row Playback Dock** with accessible keyboard navigation (hidden native controls are marked `inert` and `aria-hidden` while active).
- **Playback Center** right sidebar with Now Playing, synchronized Lyrics, and Queue tabs, plus configurable artist/album/session sections.
- **Cinema Mode** (`Alt+L`) with TV, Lyrics, Artwork, Clock, Now Playing, and Ambient views, AMOLED or blurred-artwork backgrounds, and auto-hiding controls.

### Adaptive Sidebars, Personalization & 15 Languages
- Resizable, collapsible, and swappable left/right sidebars with icon-rail support and a configurable Obsidian navigation section.
- **8 built-in color presets** (Obsidian, AMOLED, Tokyo Night, Midnight, and more), custom presets, dynamic album-art accents, bundled **Cascadia Code** font (plus optional Google Fonts), density controls, and custom keyboard shortcuts.
- **15 supported languages** with 100% raw key parity: English, Polish, Czech, German, Spanish, French, Indonesian, Italian, Japanese, Korean, Dutch, Portuguese (Brazil), Turkish, Ukrainian, and Simplified Chinese.

---

## Interface Gallery

| Home Dashboard (Warm Dynamic Accent) | Synchronized Lyrics |
|---|---|
| <img src="docs/screenshots/home-double-fantasy.png" alt="Home Dashboard with warm dynamic artwork gradient" width="460"> | <img src="docs/screenshots/lyrics-let-it-happen.png" alt="Synchronized Home Lyrics" width="460"> |

| Cinema Mode (Pure AMOLED Black) | Cinema Mode (Blurred Artwork) |
|---|---|
| <img src="docs/screenshots/cinema-after-hours.png" alt="Cinema Mode Pure AMOLED Black" width="460"> | <img src="docs/screenshots/cinema-blur-let-it-happen.png" alt="Cinema Mode Blurred Artwork" width="460"> |

| Cinema Mode (Now Playing) | Album View |
|---|---|
| <img src="docs/screenshots/cinema-atm.png" alt="Cinema Mode Now Playing" width="460"> | <img src="docs/screenshots/album-nitrous.png" alt="NITROUS Album View" width="460"> |

| Local Insights | Appearance & Presets |
|---|---|
| <img src="docs/screenshots/insights.png" alt="Obsidian Insights" width="460"> | <img src="docs/screenshots/settings-appearance.png" alt="Appearance and Color Presets" width="460"> |

| Layout & Sidebars Settings |
|---|
| <img src="docs/screenshots/settings.png" alt="Layout and Sidebars Settings" width="460"> |

Default shortcuts: `Ctrl+K` Command Palette · `Alt+O` Settings · `Alt+L` Cinema Mode · `Alt+P` Playback Center · `Alt+F` Focus Mode · `Alt+H` Listening History · `Alt+S` Intelligent Shuffle.

---

## Installation

### Requirements
- **Spotify Desktop** (standard installer, not Microsoft Store).
- **Spicetify** installed and initialized (`spicetify backup apply` run at least once). See the [Spicetify Getting Started Guide](https://spicetify.app/docs/getting-started).
- Node.js / npm are **not** required to install Obsidian.

### Option 1: Spicetify Marketplace (Recommended)
Marketplace requires Spicetify to use the `marketplace` theme slot. Run once:

```powershell
spicetify config current_theme marketplace
spicetify config color_scheme ""
spicetify config inject_css 1 replace_colors 1 inject_theme_js 1
spicetify apply
```

Then in Spotify:
1. Open **Marketplace → Themes**.
2. Change **Sort by** to **Last updated** (the default sorts by stars).
3. Search for **Obsidian** (press **Load more** once if needed), click **Install**, and reload Spotify (`Ctrl+R`).

Marketplace delivers `user.css`, `color.ini`, and loads the hosted `theme.js` from GitHub Pages (`https://makkiattooo.github.io/obsidian-spicetify/theme.js`). See [docs/MARKETPLACE.md](docs/MARKETPLACE.md) for details.

### Option 2: Manual Installation (Windows PowerShell)
1. Download `obsidian-6.1.0-beta.3.zip` from [GitHub Releases](https://github.com/makkiattooo/obsidian-spicetify/releases) and extract it.
2. Run in PowerShell from the extracted folder:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\install.ps1
```

`install.ps1` copies Obsidian to `<Spicetify userdata>\Themes\Obsidian` (moving any previous folder to a timestamped backup), configures Spicetify, and runs `spicetify backup apply`. Use `-WhatIf` to preview or `-NoApply` to skip applying.

To install manually on other platforms, copy `user.css`, `theme.js`, `color.ini`, and `manifest.json` into `<spicetify path userdata>/Themes/Obsidian` and run:

```powershell
spicetify config current_theme Obsidian color_scheme Obsidian inject_css 1 replace_colors 1 inject_theme_js 1
spicetify backup apply
```

---

## Updating & Uninstalling

- **Marketplace installs:** `theme.js` is served directly from GitHub Pages; reinstall/update the card in Marketplace to pull updated `user.css` and `color.ini`.
- **Manual installs:** Download the newer release archive and run `.\install.ps1` again.
- **Data preservation:** All settings, custom presets, dashboard layouts, and IndexedDB listening history live in Spotify's local storage and are preserved automatically across upgrades (with schema migration and backup).

To uninstall:

```powershell
.\uninstall.ps1 -WhatIf       # preview
.\uninstall.ps1               # switch back to default Spicetify theme
.\uninstall.ps1 -Restore      # restore stock Spotify
.\uninstall.ps1 -RemoveFiles  # move Themes\Obsidian aside (never deleted)
```

---

## Privacy & Local Storage

Obsidian has **no telemetry, no analytics server, no accounts, and no crash reporting**.
- Listening history is stored solely in local IndexedDB (`obsidian-history`) and can be paused, exported (JSON/CSV), or deleted at any time in **Settings → Listening History**.
- Fallback lyrics providers (`lrclib.net`, `lrc.red`) are contacted **only** when Spotify's lyrics endpoint returns no lyrics or fails, using only public track metadata (title, artist, album, duration) — never cookies, tokens, or account identifiers.
- Google Fonts are contacted **only** if you explicitly choose a Google font in Settings.

Full details: [PRIVACY.md](PRIVACY.md).

---

## Compatibility & Troubleshooting

- **Verified platform:** Windows 11, Spotify Desktop `1.3.14.3042`, Spicetify `2.46.7`. macOS and Linux have not been formally tested.
- **After a Spotify update:** Run `spicetify restore` followed by `spicetify backup apply`.
- **Diagnostics:** Open **Settings → Diagnostics** to copy a redacted diagnostic report (versions, active capabilities, counters, and recent errors — no tokens or personal data).

---

## Documentation & License

- [Changelog](CHANGELOG.md)
- [Privacy Policy](PRIVACY.md)
- [Marketplace Readiness](docs/MARKETPLACE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Translating Guide](docs/TRANSLATING.md)
- [License (MIT)](LICENSE) · [Third-Party Notices](THIRD_PARTY_NOTICES.md)
