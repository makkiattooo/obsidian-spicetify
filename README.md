# Obsidian 5.0.0 — Intelligence & Unified Experience

A production-grade Spotify Desktop experience for **Spicetify 2.46.7** on Windows 11, built with a modular TypeScript architecture, unified Design System, official **Material Symbols Rounded** (locally bundled — zero CDN), rebuilt Playback Dock & Playback Center, **Cinematic Experience 3.0**, **Intelligent Shuffle**, **Smart Queue**, local **Listening History** (IndexedDB), **Music Analytics**, **Playlist Intelligence**, and full **Polish (`pl-PL`) & English (`en-US`)** localization.

## Installation (Spicetify)

The repository already ships with compiled `theme.js`, `user.css`, `color.ini`, and `manifest.json`. Apply directly with:

```powershell
spicetify config current_theme Obsidian
spicetify config color_scheme Obsidian
spicetify config inject_theme_js 1
spicetify apply
```

Available schemes in `color.ini`: `Obsidian`, `AMOLED`, `TokyoNight`, `Midnight`, `Arctic`, `Graphite`, `Aurora`, `Dynamic` (plus unlimited custom presets live in Settings).

## Building from Source & Testing

Requires Node.js 22+ (tested on Node 26.12.1).

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

- `npm run build` extracts 85 official Material Symbols Rounded SVG paths (`FILL 0` & `FILL 1`) from `@material-symbols/svg-400`, bundles `src/main.ts` into `theme.js` via `esbuild`, and compiles `styles/*.css` into `user.css`.
- `npm test` runs all unit, performance, and mocked-runtime integration tests using Node's native test runner.

## Keyboard Shortcuts (Default)

| Action | Shortcut |
|---|---|
| Command Palette | `Ctrl+K` |
| Obsidian Settings | `Alt+O` |
| Cinematic Experience 3.0 | `Alt+L` |
| Music Analytics | `Alt+A` |
| Listening History | `Alt+H` |
| Playback Center | `Alt+P` |
| Focus Mode | `Alt+F` |
| Intelligent Shuffle Preview | `Alt+S` |

All shortcuts are customizable in **Settings → Keyboard Shortcuts** with automatic Spotify conflict detection.

## Rollback to Obsidian 4.0.0

A local Git baseline tag `v4.0.0-baseline` was created before the 5.0.0 refactor. To roll back:

```powershell
git checkout v4.0.0-baseline -- theme.js user.css color.ini manifest.json README.md CHANGELOG.md
spicetify apply
```

Your previous configuration is also preserved in `localStorage` under `obsidian:config:backup` during schema migration (`v3`/`v4`/`v5` → `v6`).

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Module layout, adapters, lifecycle, performance design.
- [TESTING.md](./TESTING.md) — Automated tests and manual Spotify Desktop runtime checklist.
- [PRIVACY.md](./PRIVACY.md) — Local-only storage model and data controls.
- [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) — Open-source licenses (Material Symbols Rounded Apache-2.0, etc.).
- [CHANGELOG.md](./CHANGELOG.md) — Version history.
