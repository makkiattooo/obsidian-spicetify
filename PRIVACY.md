# Privacy

Obsidian runs entirely inside your Spotify Desktop client. It has **no telemetry, no analytics, no accounts, no crash reporting and no server of its own**. Your listening history never leaves your computer.

## Network activity

| Destination | When | What for |
|---|---|---|
| Spotify (through the client's own signed-in session: `Spicetify.GraphQL`, `CosmosAsync`, `spclient.wg.spotify.com`, `api.spotify.com`) | During normal use | Synchronized lyrics, artist/album facts, recently played, new releases, search picker, queue and Connect device list. Obsidian never reads, stores or transmits your authentication tokens or cookies. |
| `i.scdn.co` (Spotify's image CDN) | Artwork display | Cover and artist images |
| `lrclib.net`, `lrc.red` | **Only as fallback** when Spotify's lyrics endpoint returns no lyrics or fails | Synchronized/plain lyrics lookup using only public track metadata (title, artist, album, duration). No user account identifiers, cookies or Spotify tokens are sent. |
| `api.github.com` | Once after each start, and when you click "Check for updates" in Settings → Diagnostics | Queries public GitHub Releases for `makkiattooo/obsidian-spicetify` to compare semantic versions and show release notes. The automatic check only shows a notice when a newer version exists; nothing is installed and no personal data is sent. |
| `obsidian.jamrelay.com` | Never by the theme; only if you run the update command yourself | Cloudflare redirect to `u.txt` / `r.txt` / `i.txt` of this repository on GitHub Pages. |
| `fonts.googleapis.com` / `fonts.gstatic.com` | **Only if you opt in**: you pick a Google font, paste a Google Fonts link, or press "Show previews" in Settings → Typography | Download the font stylesheet and files. Google can see your IP address. The default Cascadia Code font is bundled and needs no request. |

No other hosts are contacted. `npm run verify` checks the production bundle against this list.

## What is stored locally

| Data | Where | Control |
|---|---|---|
| Settings, custom presets | Spotify's `localStorage`: `obsidian:config:v9` (+ `obsidian:config:backup`, older `obsidian:config:v3..v8` kept for migration) | Settings → Import/Export, Reset |
| Interface state | `localStorage`: `obsidian:settings-mode`, `obsidian:lib-tabs`, `obsidian:mini-size` | cleared with the other keys |
| Artist image URLs (max 200) | `localStorage`: `obsidian:artist-img` | cleared with the other keys |
| Listening history (tracks you played while Obsidian was running; optional) | IndexedDB database `obsidian-history` v2 (`events`, `daily_agg`, `meta`) with non-PII account hash separation, plus `obsidian:history:pending` for the current session | Settings → Listening History / Insights → Import & Export: pause collection, set retention, rebuild aggregates, export JSON/CSV, delete observed/imported/all records |
| Lyrics and artwork color caches | Memory only (bounded) | Cleared on restart or "Clear caches" |

Spotify's storage lives in your Spotify user-data folder (on Windows: `%APPDATA%\Spotify`). To remove everything Obsidian stored: delete your history in Settings, reset settings, then `uninstall.ps1`. Spotify's own "clear cache" or reinstall also removes it.

Links to your Spotify account and help pages open in your browser, only when you click them.

## Imports

Streaming-history JSON files you import (Spotify Extended Streaming History, Spotify Account Data, or Obsidian JSON) are parsed locally and stored in the same local database, tagged `imported`. Sensitive fields (`ip_addr`, `ip_addr_decrypted`, `user_agent_decrypted`, `conn_country`, `platform`, `username`, `incognito_mode`) are stripped and never stored. Imported settings and dashboard layout files are validated and sanitized before use.

## Safe rendering

Track names, playlist names and imported data are rendered as text. Obsidian uses no `innerHTML`, `eval` or `new Function`; font links are restricted to Google Fonts hosts.

## 6.1.0-beta.2 notes

- The new aggregate store (`entity_agg`) and the analytics worker work only on data already in your local `obsidian-history` database. Nothing is sent anywhere; the worker is created from a local Blob and has no network access in this theme.
- Sidebar statistics and Now Playing sections are computed from the same local history and disappear when history is turned off.
- Context picks and greetings use your local clock and library; no location is requested.
