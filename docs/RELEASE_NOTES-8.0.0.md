## Obsidian 8.0.0 — Obsidian Radar (Beta)

With Spotify already installed (from spotify.com, not the Microsoft Store) and opened once, run in PowerShell:

```powershell
irm https://obsidian.jamrelay.com/i | iex
```

Already using Obsidian and only want the update? `irm https://obsidian.jamrelay.com/u | iex`

### Obsidian Radar (Beta)
**Added**
- A **Radar** button on artist pages opens an information centre for that artist: upcoming release with a live countdown and tracklist, concerts with filters and calendar export, merchandise, statistics, release history, profile activity and a list of changes observed since your earlier visits.
- Optional external sources (Wikidata, iTunes), **off by default**.
- **Settings → Radar**: on/off, button, local cache and its lifetime, lazy loading, manual refresh, external sources, notifications, concert region.

**Changed**
- The artist page and Radar share one `queryArtistOverview` answer.

Radar asks Spotify for nothing until you open it, and there is no background scanning. Existing settings are kept; the new ones start at their defaults.

**Also in this release**
- **Music DNA**: a graph of shared recordings and similar artists, with zoom, pan, hover cards and click-to-unfold.
- Merchandise rebuilt as a shop with shelves by kind.
- The artist page is split into Overview, Discography and About tabs.

### Known limits
- Radar uses undocumented Spotify operations. When Spotify changes one, that section says so and the others keep working.
- Spotify exposes one announced release per artist, the overview lists ten concerts until the full list is opened, and it reports no stock, shipping or sale stage.
- Changes are noticed only when you open Radar. A statistics chart needs measurements from at least two days.
