## Obsidian 7.1.2 — Short Update Address

A shorter way to update a manual install on Windows. Run in PowerShell:

```powershell
irm https://obsidian.jamrelay.com/u | iex
```

It restarts Spotify. To return to the previous version:

```powershell
irm https://obsidian.jamrelay.com/r | iex
```

Marketplace installs only need a Spotify restart.

### Short update address
**Changed**
- The update command is now `irm https://obsidian.jamrelay.com/u | iex`; `.../r` restores the previous version. The address redirects to `u.txt` and `r.txt` of this repository, which run `update.ps1` of the latest release.

The domain belongs to the maintainer. If you prefer not to rely on it, download `update.ps1` from this release and run it, or use `https://makkiattooo.github.io/obsidian-spicetify/u.txt`.

### Known limits

- `update.ps1` is unchanged since 7.1.1. It was tested against a simulated Spicetify, not by applying to a real client.

### Verification & Checksum

- 260 unit and integration tests and 188 interface checks pass, with the typecheck, the production build and the release checks.
- Archive: `obsidian-7.1.2.zip` (1321511 bytes)
- SHA-256: `6bb19aefefabd4ba26317843bbb92614623645a4cbcfb73707f7ef8d33356db7`
