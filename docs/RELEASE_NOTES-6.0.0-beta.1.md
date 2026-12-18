# Obsidian 6.0.0 — Public Beta

**Tag:** `v6.0.0-beta.1` · **Release type:** pre-release

Obsidian introduces a redesigned and highly customizable Spotify Desktop experience, combining adaptive layouts, immersive playback modes, intelligent queue management and a distinctive visual identity.

> This is a **public beta**. It has been verified on one Windows 11 machine with Spotify Desktop 1.3.14.3042 and Spicetify 2.46.7. Spotify changes its desktop app without notice, so parts of the theme may break. Obsidian is an unofficial modification, not affiliated with or endorsed by Spotify, Microsoft or Spicetify.

## Highlights

- **Adaptive layouts**: resizable, collapsible, swappable sidebars with snapping and pull-to-collapse; optional full-height columns; the library icon rail follows Spotify's own collapse.
- **Playback**: a three-region dock; a Playback Center with Now Playing, synchronized lyrics and queue (drop tracks onto the panel to queue them; drag-to-reorder is implemented but was not exercised live); accurate "next track" that never shows the current song; Spotify Connect device picker; Picture-in-Picture mini player.
- **Cinematic experience**: TV, Lyrics, Artwork, Clock, Now Playing and Ambient screens, AMOLED or blurred-artwork backgrounds, auto-hiding floating controls, clock customization.
- **Intelligent Shuffle & Playlist Intelligence**, sleep timer, focus mode with Pomodoro, command palette (`Ctrl+K`).
- **Visual identity**: Cascadia Code ships with the theme (SIL OFL 1.1, official unmodified WOFF2 embedded in `user.css`); eight color presets including light and AMOLED; typography, density and shortcut customization; English and Polish.

## Privacy and local data

No telemetry or analytics. Listening history and settings stay on your computer (Spotify's local storage) and can be exported or deleted from Settings. Google Fonts is contacted only if you choose a Google font. See `PRIVACY.md`.

## Installation

Requires Spicetify already working with Spotify Desktop (Windows 11 tested). Download `obsidian-6.0.0-beta.1.zip`, extract it and run in PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\install.ps1
```

An existing Obsidian folder is moved to a timestamped backup, never deleted. Uninstall with `.\uninstall.ps1` (add `-Restore` for stock Spotify). Updating from 5.x: run the installer; settings and history are kept and migrated.

## Known issues

- Verified mainly on one machine; other OS, Spotify and Spicetify versions are untested.
- Moving playback to another Connect device, mini-player window dragging and its tall layout, and the follow button for artists are not verified or not available.
- Spotify offers no API to unpin library items or re-anchor native popovers.
- Marketplace installation is not available yet (needs GitHub Pages hosting for `theme.js`; see `docs/MARKETPLACE.md`).
- In very narrow windows (below about 1100 px of CSS width) the built-in hit test reports Spotify's own search and browse icons as overlapped by other Spotify SVGs; not investigated further.
- Side-handle snapping and pull-to-collapse were implemented but not exercised with a real mouse drag in testing (vertical handles were).

## Feedback

Please open an issue with your versions, steps to reproduce and, if possible, the output of `await window.__OBSIDIAN__.diagnostics()` (no credentials included). See `CONTRIBUTING.md`.
