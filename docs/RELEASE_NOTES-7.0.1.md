## Obsidian 7.0.1 — Complete Interface

Cinematic mode has new scenes and settings, videos start reliably, and backgrounds really use the colour of the cover.

### Highlights

- **Four scenes instead of ten presets:** Cover, Lyrics, Video and Clock, switched at the top of the view or with the keys 1 to 4. Each remembers its own settings.
- **One new settings panel.** The whole picture stays in view beside it, the common choices are on top, and the details open one topic at a time.
- **New options:** vinyl cover, plain or serif typeface, current line in the cover's colour, other lines out of focus, colour intensity and film grain.

### Fixed

- A chosen video did not start, going back to sound was not respected, and titles were missing right after a switch.
- Cover backgrounds were grey: they used the accent of the theme, always at maximum performance and sometimes right after a start.
- "Whole cover" was blurred, the clock size had no effect outside the clock composition, and a cover on the left or right could stand in the middle.
- The cover could overlap lyrics, the clock, the player or the buttons in small windows.
- Browse appeared twice in the top bar when the search field was in the centre.

The [changelog](https://github.com/makkiattooo/obsidian-spicetify/blob/v7.0.1/CHANGELOG.md) lists every change since 7.0.0.

### Updating

Your settings and layouts are kept. Your Cinematic composition becomes the scene it resembles.

- **Manual install:** download the archive below, extract it and run `.\install.ps1`.
- **Marketplace:** `theme.js` updates by itself. Reinstall the card once to update `user.css`; the new Cinematic panel needs it.

### Known limits

- Verified on Windows 11 only. macOS and Linux are untested.
- Playing a video in the new Video scene, and moving playback from another device to this computer, were tested with a mocked client only. The video start itself was confirmed in Spotify before the scenes were added.

### Verification & Checksum

- 245 unit and integration tests and 105 interface scenarios pass.
- Archive: `obsidian-7.0.1.zip` (1257346 bytes)
- SHA-256: `d4535650e1a85e7367581e7b9d5cdbac9203577e02e5d9374c51917cedeedf56`
