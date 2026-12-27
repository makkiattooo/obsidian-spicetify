## Obsidian 7.1.1 — Update Hotfix

Fixes updating. No other changes.

### If you installed manually (7.0.4 or 7.1.0): run this once

The update button in those versions only reloads Spotify and cannot install anything. Run in PowerShell:

```powershell
$f="$env:TEMP\obsidian-update.ps1"; iwr -UseBasicParsing "https://github.com/makkiattooo/obsidian-spicetify/releases/download/v7.1.1/update.ps1" -OutFile $f; powershell -ExecutionPolicy Bypass -File $f
```

It restarts Spotify. Settings, layouts and listening history are kept. To go back, run it again with `-Rollback` at the end.

### If you use Marketplace

Restart Spotify. Marketplace downloads `theme.js` and `user.css` at every start; the stylesheet comes through a CDN and can be up to 12 hours late. Going back to an older version needs a manual install.

### Updating from inside the app
**Fixed**
- The update button of a manual install only reloaded Spotify, which installs nothing, and the notice stayed. It now opens **How to update** with the steps that really install the release.
- The notice goes away only when the running code and the stylesheet are both the new version; Obsidian then says which version is running.

**Added**
- `update.ps1`: downloads the release, checks its SHA-256, backs up the installed version, applies it, confirms Spotify's own copy and restores the backup if anything fails. `-Rollback` returns to the previous version.

### Known limits

- `update.ps1` is for Windows. It was tested against a simulated Spicetify, including failed installs, not by applying to a real client.
- The SHA-256 comes from GitHub, like the archive: it catches a damaged download, not a compromised repository.
- Versions 7.0.4 and 7.1.0 cannot be fixed remotely in a manual install; the command above is required once.

### Verification & Checksum

- 260 unit and integration tests and 188 interface checks pass, with the typecheck, the production build and the release checks.
- Archive: `obsidian-7.1.1.zip` (1321506 bytes)
- SHA-256: `0dd828442642c9ae9f6a2db54b7d1dfe74bd9560a3ad9410a98d8db123368827`
