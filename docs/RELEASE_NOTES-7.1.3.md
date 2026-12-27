## Obsidian 7.1.3 — One-Command Setup

With Spotify already installed (from spotify.com, not the Microsoft Store) and opened once, run in PowerShell:

```powershell
irm https://obsidian.jamrelay.com/i | iex
```

Already using Obsidian and only want the update? `irm https://obsidian.jamrelay.com/u | iex`

### One-command setup
**Added**
- `irm https://obsidian.jamrelay.com/i | iex` (Windows): installs Spicetify with its official installer if it is missing, then the latest Obsidian release, checked by SHA-256. An existing install is only updated.

The theme itself is unchanged since 7.1.2.

### Known limits

- Windows only.
- The setup was tested against a simulated Spotify and Spicetify, not on a clean computer.
- Spicetify's installer is third-party code from [spicetify/cli](https://github.com/spicetify/cli); it is run as published and is not checksum-verified. It asks its own questions, including whether to add Marketplace.

### Verification & Checksum

- 263 unit and integration tests and 188 interface checks pass, with the typecheck, the production build and the release checks.
- Archive: `obsidian-7.1.3.zip` (1321757 bytes)
- SHA-256: `5c344d4d0c0bd0324f7fc5e906dba710669cac14418e46b3fbf6c26b04fa93f5`
