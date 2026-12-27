## Obsidian 7.1.0 — Complete Interface

A release about Home widgets, playlists and the top bar.

### Home widgets
**Changed**
- A widget stays where you drop it. The grid no longer pulls widgets upwards or moves their neighbours; **Tidy up** does that only when you ask.
- Lists and grids show the items that fit completely, with **Show all** for the rest. Scroll and carousel are available as options.
- Card format (automatic, square, horizontal, compact) and cover size, spacing and accent tint, chosen beside a larger live preview.

**Fixed**
- Recommendation widgets could stay empty or show an error when Spotify was still starting.
- Listening Overview cut off its content.

### Playlists and tracks
**Added**
- Playlist editor: name, description, cover with crop, public and profile visibility.
- Collaborator list with roles and removal, and a copyable invitation link.
- Blend invitation, folder rename and moving, taste profile exclusion, track credits.
- Shuffle selector with Spotify's three modes: play in order, Shuffle and Smart Shuffle.
- Keyboard actions for the focused track.

**Changed**
- Playlist membership is asked for only for what is on screen, in one batch, through Spotify's curation API. Playlists are no longer read at start-up.
- Column widths can be resized and reset; selection and context menus gained more actions.

### Top bar
**Added**
- A rebuilt editor: live preview with simulated window widths, three drag-and-drop zones, a priority on every button, and a list of the buttons that are not on the bar.
- The download button unfolds to the left on hover and shows the real progress.

**Changed**
- In a narrow window buttons hide by priority. Back, Forward and Home stay.
- The library-width and right-panel buttons are no longer in the default bar. A bar you arranged yourself is kept.

**Fixed**
- At some display scalings every button was moved into the "…" menu although there was room.
- A second click on a button now closes its menu or panel, another button switches with one click, and navigation closes open menus and dialogs.

### Updating

Your settings and layouts are kept.

- Obsidian 7.0.4 shows a button with the new version after it starts. That button only reloads Spotify or opens this page; it does not install anything.
- **Manual install:** download the archive below, extract it and run `.\install.ps1`.
- **Marketplace:** `theme.js` updates by itself. Reinstall the card once to update `user.css`, which changed a lot in this release.

### Known limits

- Most of the new behaviour is verified against a simulated Spotify client only. On the real client, only adding and removing a track through the curation API, the loading of recommendation widgets and an earlier build of the top bar were checked.
- The download percentage, the new shuffle selector and the new top bar editor have not been tried on a real client.
- Performance on a real account has not been measured. In the simulation (200 playlists), start-up requests for membership fell from 206 to 8.
- Verified on Windows 11 only. macOS and Linux are untested.

### Verification & Checksum

- 253 unit and integration tests and 183 interface checks pass, together with the typecheck, the production build and the release checks.
- Archive: `obsidian-7.1.0.zip` (1311567 bytes)
- SHA-256: `3ec4a98f8e2dcb3718d2820035c2c6233d49af4ceff71baea292364a6f7f9a42`
