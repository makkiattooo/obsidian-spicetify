# Privacy

Obsidian runs entirely inside your Spotify Desktop client. It has **no telemetry, no analytics, no accounts, no crash reporting and no server of its own**. Your listening history never leaves your computer.

## Network activity

| Destination | When | What for |
|---|---|---|
| Spotify (through the client's own signed-in session: `Spicetify.GraphQL`, `CosmosAsync`, `spclient.wg.spotify.com`) | During normal use | Synchronized lyrics, artist/album facts (monthly listeners, biography, year, track count), queue and Connect device list. Obsidian never reads, stores or transmits your authentication tokens or cookies. |
| `i.scdn.co` (Spotify's image CDN) | Artwork display | Cover and artist images |
| `fonts.googleapis.com` / `fonts.gstatic.com` | **Only if you opt in**: you pick a Google font, paste a Google Fonts link, or press "Show previews" in Settings → Typography | Download the font stylesheet and files. Google can see your IP address. The default Cascadia Code font is bundled and needs no request. |

No other hosts are contacted. `npm run verify` checks the production bundle against this list.

## What is stored locally

| Data | Where | Control |
|---|---|---|
| Settings, custom presets | Spotify's `localStorage`: `obsidian:config:v7` (+ `obsidian:config:backup`, older `obsidian:config:v3..v6` kept for migration) | Settings → Import/Export, Reset |
| Interface state | `localStorage`: `obsidian:settings-mode`, `obsidian:lib-tabs`, `obsidian:mini-size` | cleared with the other keys |
| Artist image URLs (max 200) | `localStorage`: `obsidian:artist-img` | cleared with the other keys |
| Listening history (tracks you played while Obsidian was running; optional) | IndexedDB database `obsidian-history`, store `events`, plus `obsidian:history:pending` for the current session | Settings → Listening History / Privacy: pause collection, set retention, export JSON/CSV, delete observed/imported/all records |
| Lyrics and artwork color caches | Memory only (bounded) | Cleared on restart or "Clear caches" |

Spotify's storage lives in your Spotify user-data folder (on Windows: `%APPDATA%\Spotify`). To remove everything Obsidian stored: delete your history in Settings, reset settings, then `uninstall.ps1`. Spotify's own "clear cache" or reinstall also removes it.

## Imports

Streaming-history JSON files you import are parsed locally and stored in the same local database, tagged `imported`. Imported settings files are validated and clamped before use.

## Safe rendering

Track names, playlist names and imported data are rendered as text. Obsidian uses no `innerHTML`, `eval` or `new Function`; font links are restricted to Google Fonts hosts.
