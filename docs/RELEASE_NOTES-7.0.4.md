## Obsidian 7.0.4 — Complete Interface

### Added

- Obsidian checks GitHub Releases once after each start. When a newer version exists, it shows a notice and a button in the top bar that reloads Spotify or opens the release. Nothing is installed by itself.

### Updating

Your settings and layouts are kept.

- **Manual install:** download the archive below, extract it and run `.\install.ps1`.
- **Marketplace:** `theme.js` updates by itself. Reinstall the card once to update `user.css`; the new button is styled there.

### Known limits

- Verified on Windows 11 only. macOS and Linux are untested.
- The new-version button has not been seen live yet, as there was no newer release to find.

### Verification & Checksum

- 245 unit and integration tests and 105 interface scenarios pass.
- Archive: `obsidian-7.0.4.zip` (1258588 bytes)
- SHA-256: `3544320dbcc04fe2945241740bd736e31602c11420ffc2e5f0d1d5e92865acfa`
