# Changelog

## 4.0.0 — Desktop Reimagined
- **Architecture**: Refactored `theme.js` into 12 clean internal modules with `schemaVersion: 5` and automatic migration from `v3` and `v4`.
- **Playback Dock**: Complete rebuild with 4 distinct layouts (`floating`, `integrated`, `compact`, `expanded`), configurable artwork size (`56–72px`), configurable play button (`44–52px`), artwork click actions, and consistent SVG iconography.
- **Playback Center**: Added 3-tab right sidebar bar (`Now Playing`, `Lyrics`, `Queue`), inline synchronized lyrics panel, and configurable visibility of artist bio, credits, and related sections.
- **Obsidian Library**: Improved artwork sizing across densities, configurable left/right sidebar widths, and optional podcast/audiobook visibility toggle.
- **Cinematic Experience 2.0**: Added 4 display modes (`TV`, `Lyrics Only`, `Artwork Only`, `Minimal Clock`), 5 background modes (including true pure `#000000` AMOLED), dedicated playback dock with seek/volume/fullscreen, sync offset (`-2000ms` to `+2000ms`), race-condition-safe lyrics loading, and invisible scrollbars.
- **Settings Workspace**: Expanded to 15 logical categories inside `.Root__main-view`, realistic miniature app preset previews, custom preset management, `.json` file import/export, collapsible advanced JSON editor, per-category reset, and confirmed full reset.
- **Command Palette**: Added `Ctrl + K` quick command palette.
- **Localization**: Complete `en-US` and natural `pl-PL` dictionaries with validated key parity.
- **Grid Spacing**: Fixed touching quick-access and shelf cards across Home, Search, Library, and Marketplace (`14–16px` consistent gaps).

## 3.1.0
- Integrated settings view, `pl-PL`/`en-US` localization, and initial TV-inspired cinematic lyrics mode.

## 3.0.0
- Initial 8 presets, `theme.js` settings modal, and dynamic artwork color extraction.

## 0.2.0
- Floating playback bar, `Segoe UI Variable` typography, and CSS design tokens.

## 0.1.0
- Initial Obsidian OLED `#09090b` and ice-blue `#60a5fa` implementation.
