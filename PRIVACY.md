# Privacy & Local Storage Architecture

Obsidian 5.0.0 is designed to operate **100% locally** inside your Spotify Desktop client.

## Guarantees
- **Zero telemetry**: No analytics pixels, usage tracking, crash reporters, or remote logging.
- **Zero external servers**: No cloud sync, no external APIs, and no CDN asset requests at runtime (all Material Symbols Rounded SVG paths are bundled locally into `theme.js`).
- **Zero credential collection**: Obsidian never reads, stores, or transmits Spotify passwords, cookies (`sp_dc`), or OAuth tokens.
- **Safe rendering**: All track/playlist/imported metadata is sanitized and rendered via `textContent` / `createElementNS`. No `eval` or `new Function` is used anywhere.

## Local Storage Locations

| Data Category | Storage Mechanism | Key / Database | User Control |
|---|---|---|---|
| Configuration & Custom Presets | `Spicetify.LocalStorage` / `localStorage` | `obsidian:config:v6` | Export, Import, Reset in Settings |
| Migration Backup | `Spicetify.LocalStorage` / `localStorage` | `obsidian:config:backup` | Kept locally for safe recovery |
| Pending Active Session | `localStorage` | `obsidian:history:pending` | Cleared on clean exit |
| Listening History (Observed & Imported) | IndexedDB | Database `obsidian-history`, store `events` | Toggle collection, set retention, export JSON/CSV, or delete observed/imported/all records with confirmation in **Settings → Privacy** |
| Lyrics & Artwork Color Caches | In-memory `Map` (bounded: 60 lyrics, 80 colors) | RAM only | Cleared on restart or via **Clear caches** |

## Spotify Streaming History Import
- Imported JSON files (`Streaming_History_Audio_*.json` / `StreamingHistory*.json`) are parsed locally in your browser/Electron process and stored solely in your local `obsidian-history` IndexedDB.
- Imported records are tagged with `source: "imported"` and deduplicated against locally observed playback (`source: "observed"`) within a ±90-second window to prevent double-counting.
