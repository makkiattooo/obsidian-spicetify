<h1 align="center">Obsidian</h1>
<p align="center"><strong>Spotify Desktop, engineered for control, clarity, and focus.</strong></p>

<p align="center">
  <a href="https://github.com/makkiattooo/obsidian-spicetify/releases"><img src="https://img.shields.io/badge/release-6.1.0--beta.4-8ab4ff?style=flat-square" alt="Release 6.1.0-beta.4"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-52525b?style=flat-square" alt="MIT License"></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/telemetry-none-22c55e?style=flat-square" alt="No Telemetry"></a>
  <a href="docs/TRANSLATING.md"><img src="https://img.shields.io/badge/languages-15-52525b?style=flat-square" alt="15 Languages"></a>
</p>

<p align="center">
  <img src="docs/screenshots/hero-vogue.png" alt="Obsidian Home Dashboard running inside Spotify Desktop" width="100%">
</p>

Obsidian is a modular interface and enhancement suite for Spotify Desktop built on [Spicetify](https://spicetify.app). Rather than applying surface-level CSS overrides, Obsidian introduces a customizable Home dashboard, local listening analytics, multi-provider synchronized lyrics, adaptive sidebars, a custom playback dock, and full-screen Cinematic modes — all running directly on top of Spotify's native playback engine and account session.

> **Public beta.** Developed and verified on Windows 11 with Spotify Desktop and Spicetify. Spotify updates its client without notice; if a Spotify update disrupts layout or controls, run `spicetify restore` followed by `spicetify backup apply`. Obsidian is an unofficial project and is not affiliated with Spotify, Microsoft, or Spicetify.

---

## Why Obsidian

Most Spicetify themes stop at colors and spacing. Obsidian is designed as a cohesive desktop workspace:

- **Modular Home Dashboard (57 modules):** Replace or augment Spotify's home screen with a 12-column responsive grid. Drag, resize, lock, undo/redo, switch between 6 built-in presets (*Minimal*, *Productivity*, *Discovery*, *Analytics*, *Classic*, *Custom*), or export/import layouts as JSON. Switch live between **Obsidian Dashboard**, **Hybrid Home**, and **Native Spotify Home** without restarting.
- **Local Listening Analytics (Obsidian Insights):** Track qualified plays, listening time, streaks, completion/skip/repeat rates, and rankings entirely in local IndexedDB (`obsidian-history`). Large histories are processed off the main thread in a Web Worker, and Spotify Extended Streaming History / Account Data JSON imports strip sensitive PII fields automatically.
- **Multi-Provider Synchronized Lyrics:** Real-time line highlighting, container-only auto-scroll, click-to-seek, and manual-scroll pause with *Resume sync* across Home, Playback Center, and Cinematic Mode. Uses Spotify `color-lyrics/v2` with automatic fallback to **LRCLIB** and **lrc.red**.
- **Signature Typography & Application-Wide Font Engine:** Ships with bundled **Cascadia Code** enabled out of the box (no OS install required) and applies a unified font token across both Obsidian and native Spotify surfaces — including search, library, menus, and charts. Switch live to any system or Google font without restarting.
- **Adaptive Sidebars & Custom Playback Dock:** Resizable, collapsible, and swappable left/right sidebars with native icon-rail support, horizontal library filter navigation, and an accessible single-row floating playback dock with integrated Spotify Connect device transfer.
- **Personalization at Scale:** 8 built-in color presets (*Obsidian*, *AMOLED*, *Tokyo Night*, *Midnight*, *Arctic*, *Graphite*, *Aurora*, *Dynamic*), custom presets, dynamic album-art accents, configurable keyboard shortcuts, and **15 supported languages** with 100% key parity.

---

## Product Views

### Cinematic Mode
Full-screen distraction-free listening with TV, Lyrics, Artwork, Clock, Now Playing, and Ambient views, Pure AMOLED Black or blurred-artwork backgrounds, and auto-hiding playback controls.

<p align="center">
  <img src="docs/screenshots/cinema-blur-let-it-happen.png" alt="Obsidian Cinematic Mode with blurred artwork and synchronized lyrics" width="100%">
</p>

### Obsidian Insights
Live listening analytics updated while tracks play, backed by incremental per-day entity aggregates and local-only storage.

<p align="center">
  <img src="docs/screenshots/insights.png" alt="Obsidian Insights local listening analytics" width="100%">
</p>

See all 10 verified views (including album pages, presets, settings, and additional Cinematic modes) in the **[Full Interface Gallery](docs/GALLERY.md)**.

---

## Installation

### Prerequisites
- **Spotify Desktop** (standard desktop installer, not Microsoft Store).
- **Spicetify** installed and initialized (`spicetify backup apply` run at least once). See the [Spicetify Getting Started Guide](https://spicetify.app/docs/getting-started).
- Node.js / npm are not required for installation.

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
1. Download `obsidian-6.1.0-beta.4.zip` from [GitHub Releases](https://github.com/makkiattooo/obsidian-spicetify/releases) and extract it.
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
- **Marketplace installs:** `theme.js` updates via GitHub Pages; reinstall the card in Marketplace to update `user.css` and `color.ini`.
- **Manual installs:** Download the latest release archive and run `.\install.ps1` again.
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

Open **Obsidian Settings** via the top-bar gear icon or `Alt+O`. Switch between **Basic** and **Advanced** views, or export/import your full configuration as validated JSON.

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
- [Architecture](docs/ARCHITECTURE.md)
- [Marketplace Readiness](docs/MARKETPLACE.md)
- [Translating Guide](docs/TRANSLATING.md)
- [License (MIT)](LICENSE) · [Third-Party Notices](THIRD_PARTY_NOTICES.md)
