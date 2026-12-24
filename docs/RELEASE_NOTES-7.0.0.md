## Obsidian 7.0.0 — Complete Interface

The first stable release. Obsidian now draws its own pages, panels, menus, player and settings, while playback and your account stay with Spotify.

### Highlights

- **Own pages** for playlists, albums, artists, liked songs, search, Browse, podcasts and profiles, with five list layouts, columns, filters and sorting. Each can be handed back to Spotify.
- **Theme Studio**: 55 colours by meaning, a large live preview you can click, HEX/RGB/HSL/OKLCH, a palette generator, a contrast check, undo, comparison, import and export.
- **Cinematic mode**, rebuilt: ten compositions, a small quick panel on the left, and an advanced editor for everything else.
- **Video** through Spotify's own player in the right panel, Cinematic and a Home module.
- **Top bar, player and panels** can be rearranged, joined and saved as interface profiles.
- **Shortcuts and macros** for every action, and a command palette that searches Spotify, your library, settings and commands.
- **Settings** in two groups, Obsidian and Spotify, with one search.
- **Own account menu, notifications, friend activity, downloads and library panel.** An active private session shows a lock in the top bar.
- **Faster and steadier**: opening Home no longer blocks Spotify for seconds, one cache serves every remote read, and views update in place.
- **All 15 languages** are complete.

The [changelog](https://github.com/makkiattooo/obsidian-spicetify/blob/v7.0.0/CHANGELOG.md) lists every change and fix since 6.1.0-beta.5.

### Updating

Your settings, themes, layouts and listening history are kept. The configuration is migrated and the previous copy stays in storage.

- **Manual install:** download the archive below, extract it and run `.\install.ps1`.
- **Marketplace:** `theme.js` updates by itself. Reinstall the card once to update `user.css` and the colour scheme.

### Known limits

- Verified on Windows 11 with Spotify 1.3.14.3042 and Spicetify 2.46.7. macOS and Linux are untested.
- Windows draws the native window buttons, so their icons stay white. Obsidian's optional buttons have no Snap Layouts flyout on hover.
- Preferences, the full discography, lyrics, concerts, single episodes and the full-page queue are still Spotify's own pages in Obsidian's colours.
- Not confirmed on a real device or account: moving playback to a second device (tested with a mock), finishing a download, and a video picture, because Spotify's video servers returned errors during testing.
