<h1 align="center">Obsidian</h1>
<p align="center"><strong>Spotify, reimagined.</strong></p>
<p align="center">A customizable Spotify Desktop experience for <a href="https://spicetify.app">Spicetify</a>.<br>Public beta · <code>6.0.0-beta.2</code></p>

<p align="center"><img src="docs/screenshots/desktop.png" alt="Obsidian: album page, collapsed library rail, Playback Center and playback dock" width="900"></p>

> **Public beta.** Obsidian works day to day on the setup it was developed on (see [Compatibility](#compatibility)), but it has had a limited test audience and Spotify changes its desktop app without notice. Expect rough edges and please [report them](#reporting-bugs).

Obsidian is a theme and enhancement layer for Spotify Desktop, installed through Spicetify. It is **not** an independent streaming client: Spotify's own player, account and catalogue are used unchanged. Obsidian is an unofficial modification and is not affiliated with, endorsed by or sponsored by Spotify, Microsoft or Spicetify.

## Features

- **Adaptive layout.** Resizable, collapsible and swappable sidebars with snapping, pull-to-collapse, optional full-height columns and a library rail that follows Spotify's own collapse.
- **Playback dock and Playback Center.** A three-region transport bar, plus a side panel with Now Playing, synchronized Lyrics and Queue. Artist and album facts come from Spotify's own metadata and are shown only when Spotify provides them.
- **Cinematic mode.** Full-screen TV, Lyrics, Artwork, Clock, Now Playing and Ambient screens, AMOLED or blurred-artwork backgrounds, auto-hiding controls and a floating control bar.
- **Intelligent Shuffle and Playlist Intelligence.** Previewable shuffle strategies that only touch your queue when you click apply; duplicate and statistics analysis of a playlist.
- **Local listening history.** Optional, stored only on your computer; exportable and deletable.
- **Focus mode, sleep timer, mini player** (Picture-in-Picture), Spotify Connect device picker, command palette (`Ctrl+K`).
- **Customization.** Presets (including light and AMOLED), custom colors and presets, typography, density, header styles, keyboard shortcuts, English and Polish interface, settings import/export.
- **Cascadia Code** is the default typeface and ships with the theme (see [Fonts](#fonts)).

Default shortcuts: `Ctrl+K` command palette · `Alt+O` settings · `Alt+L` cinematic · `Alt+P` Playback Center · `Alt+F` focus · `Alt+H` history · `Alt+S` shuffle preview.

## Screenshots

| Cinematic Now Playing | Cinematic clock | Playback Center | Settings |
|---|---|---|---|
| <img src="docs/screenshots/preview.png" width="220"> | <img src="docs/screenshots/cinematic-clock.png" width="220"> | <img src="docs/screenshots/playback-center.png" width="110"> | <img src="docs/screenshots/settings.png" width="220"> |

Screenshots were taken from the running application (English interface, Cascadia Code, default dark appearance). More are welcome via issues.

## Requirements

- Spotify Desktop installed the normal way (not the Microsoft Store build) and **Spicetify already installed and working** (`spicetify backup apply` run at least once). See the [Spicetify installation guide](https://spicetify.app/docs/getting-started).
- Windows 11 is the only platform Obsidian has been tested on.

## Installation (Windows, PowerShell)

1. Download `obsidian-6.0.0-beta.2.zip` from the [Releases](https://github.com/makkiattooo/obsidian-spicetify/releases) page and extract it.
2. In PowerShell, from the extracted folder:

   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\install.ps1
   ```

   The script copies the theme to `<Spicetify user data>\Themes\Obsidian`, runs `spicetify config current_theme Obsidian color_scheme Obsidian inject_css 1 replace_colors 1 inject_theme_js 1` and then `spicetify backup apply`. An existing `Obsidian` folder is **moved** to `Obsidian.backup-<timestamp>`, never deleted. Use `-WhatIf` to preview, `-NoApply` to skip applying.

Manual installation (any platform Spicetify supports; only Windows has been tested): copy `user.css`, `theme.js`, `color.ini` and `manifest.json` into `Themes/Obsidian` inside the folder printed by `spicetify path userdata`, then run

```powershell
spicetify config current_theme Obsidian color_scheme Obsidian inject_css 1 replace_colors 1 inject_theme_js 1
spicetify backup apply
```

Obsidian does not require Node.js or npm.

### Installing through Marketplace

Obsidian is listed in Spicetify Marketplace. Open Marketplace → Themes, choose the sort option for **last updated** (the default sorts by stars and Obsidian is not on the first page), then search "Obsidian" and open the card. If it is not there, press **Load more** once. Then press Install. Marketplace only applies themes when Spicetify is configured for it; otherwise it reports *"Set current_theme in config-xpui.ini to marketplace to install themes using Marketplace"* and nothing is applied. Run once:

```powershell
spicetify config current_theme marketplace
spicetify config color_scheme ""
spicetify config inject_css 1 replace_colors 1 inject_theme_js 1
spicetify apply
```

Then install Obsidian from Marketplace and reload (Ctrl+R). Marketplace delivers `user.css`, the color scheme and the hosted `theme.js` (https://makkiattooo.github.io/obsidian-spicetify/theme.js). Only one Marketplace theme is active at a time. Do not combine this with the manual installation: `current_theme` is either `marketplace` or `Obsidian`. To go back, uninstall Obsidian in Marketplace, or after a manual install run `spicetify config current_theme Obsidian` and `spicetify apply`. New repositories appear at the end of the list: search for "obsidian" and press "Load more" if needed. Details: `docs/MARKETPLACE.md`.

## Updating

Download the newer release and run `install.ps1` again. Your settings, custom presets and listening history live in Spotify's own storage (see [Privacy](#privacy)) and are kept; older configuration versions are migrated automatically, with a backup copy.

## Uninstalling and recovery

```powershell
.\uninstall.ps1 -WhatIf     # preview
.\uninstall.ps1             # switch to the default Spicetify theme and re-apply
.\uninstall.ps1 -Restore    # spicetify restore: stock Spotify
.\uninstall.ps1 -RemoveFiles   # also move Themes\Obsidian aside (never deleted)
```

If Spotify misbehaves after an update, run `spicetify restore` and then `spicetify backup apply`. To remove Obsidian's stored data see [Privacy](#privacy).

## Compatibility

Developed and manually verified on: Windows 11, Spotify Desktop `1.3.14.3042`, Spicetify `2.46.7`. Other Spotify or Spicetify versions, macOS and Linux have **not** been tested. Obsidian relies on Spotify's internal page structure and on Spicetify APIs; it detects missing APIs and falls back to the native Spotify controls, but a Spotify update can still break parts of the theme.

## Configuration

Open **Settings** with the gear button in the top bar or `Alt+O`. The *Basic* view shows the common options; *Advanced* shows everything. Settings can be exported and imported as JSON (imports are validated). The runtime exposes `window.__OBSIDIAN__` in Spotify's DevTools: `diagnostics()` (versions, layout measurements, queue state, counters; contains no tokens) and `hitTest()`.

## Customizing Home and the sidebars

- **Edit layout:** Home -> *Customize* (or the left sidebar's *Customize Home*). Drag modules, resize from the corner, use arrow keys / Shift+arrow to move and resize, Delete to remove; Undo/Redo, duplicate, lock, and *Cancel* to discard. Presets and JSON import/export are in the same menu. Your own layout is never replaced automatically.
- **Module library:** *Add module* lists all 50 modules with a description, default and minimum size, and a note when a module needs local history.
- **Home mode:** Settings -> Home -> Obsidian Dashboard (default), Hybrid, or Native Spotify Home. Personalization (greeting, atmosphere, context picks) is in the same page.
- **Left sidebar:** Settings -> Layout -> Obsidian section (items, statistics, streak). **Right sidebar:** Settings -> Center -> Now Playing sections (enable, collapse, reorder).
- **Insights and analytics:** everything is computed locally from your listening history (Settings -> History to turn it off or export/delete). Genre statistics are not shown because Spotify exposes no reliable genre data.

## Troubleshooting and rollback

- Nothing changes after update: `spicetify apply`; if Spotify was started with a debug flag, restart it normally.
- Home shows the native page: Settings -> Home -> choose *Obsidian Dashboard*.
- Roll back: `spicetify config current_theme <previous>` or reinstall the previous release ZIP; your history database (`obsidian-history`) is upgraded in place and older releases ignore the new store.

## Known limitations

- Beta quality; verified mainly on one Windows machine and one Spotify account (Spotify desktop, Polish locale, one display scale).
- 6.1.0-beta.2 was visually verified in the real client only in part: Home, Insights entry, both sidebars, popovers and toasts were; every module in every language, CJK layouts, other display scales and narrow windows were not exhaustively reviewed. Screenshots in `docs/screenshots` predate 6.1 (no public demo-data screenshots of the new Home were produced).
- Analytics benchmarks: measured in the client at 10k and 100k events (one machine). A 1M-event run was only done as a Node-side compute benchmark (about 5.4 s on the main thread, about 780 MB heap), not in the client; very large histories are slower on first open.
- Module descriptions and sidebar texts for non-English languages are machine-assisted drafts.
- Spotify offers no API to unpin library items, to anchor its native popovers to custom controls, or to follow/unfollow artists from the Playback Center, so these are not provided.
- The Picture-in-Picture mini player needs a click to open and its window dragging/vertical layout were not verified.
- Moving playback to another Spotify Connect device is implemented but was not exercised during testing.
- Very narrow windows rely on Spotify's own compact top bar.
- Sidebar snapping and pull-to-collapse (side handles) were not exercised with a real mouse drag during testing.
- The bundled font is large (about 290 KB of the 392 KB `user.css`).

## Reporting bugs

Open an [issue](https://github.com/makkiattooo/obsidian-spicetify/issues) with your Obsidian, Spotify and Spicetify versions, steps to reproduce and, if possible, the output of `await window.__OBSIDIAN__.diagnostics()` from Spotify's DevTools (it contains no credentials). See `CONTRIBUTING.md`.

## Privacy

No telemetry, analytics or accounts. Listening history stays on your computer in Spotify's local IndexedDB (`obsidian-history`); settings are in `localStorage` (`obsidian:*` keys). Obsidian talks only to Spotify through the already signed-in client (lyrics, artist/album facts, artwork from `i.scdn.co`); Google Fonts is contacted **only** if you choose a Google font. Details and how to delete everything: [`PRIVACY.md`](PRIVACY.md).

## Fonts

The default typeface is **Cascadia Code** © Microsoft Corporation (with Reserved Font Name Cascadia Code), licensed under the SIL Open Font License 1.1, bundled unmodified from the [official release](https://github.com/microsoft/cascadia-code/releases/tag/v2407.24) and embedded in `user.css`. Provenance and license: [`fonts/`](fonts/). System fonts and other options remain available in Settings → Typography.

## Third-party software

Material Symbols Rounded (Apache-2.0), esbuild (MIT), TypeScript (Apache-2.0); see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## License

MIT, see [`LICENSE`](LICENSE). Spotify is a trademark of Spotify AB. Obsidian is unofficial and unaffiliated.
