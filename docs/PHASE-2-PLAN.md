# Phase II: plan and feature matrix

Base: branch `modernization-6.1`, commit `6a8a297`. Client: Spotify 1.3.14, Spicetify 2.46.7.
A row is done only when it was seen working in the real client, not when its tests pass.

State: `todo`, `wip`, `built` (tests only), `live` (checked in the real client), `limit` (blocked by the client, reason given).

## Rules that must not regress
- Row height of native track lists belongs to Spotify's virtualiser. Another layout needs Obsidian's own list.
- No inherited property to hide native trees, no non-zero transition on `*`, no `[class*=…] *` selectors.
- Nothing that must finish may depend only on `requestAnimationFrame`.
- One remote cache, one progress source, history read once.
- Device, like, shuffle and repeat states come from the client, never from the click.
- Numbers come from recorded or Spotify data. Missing data is shown as missing.

## Findings of the audit
| Finding | Cause |
|---|---|
| Dark band above the player | Native player container has its own background, starts where the panels end (y 993) and overflows the window by 8 px |
| Player not aligned with the panels | Dock is inset 8 px inside that container: x 15 to 1830, panels 7 to 1838 |
| Playlist, album, artist, search, browse, genre | Native markup with changed colours only |
| Right panel | Metadata cut to one line, three statistics blocks below the fold |
| Insights | One row of equal tiles; an orphan tile; one track title drawn with decorative Unicode breaks the row |
| Settings | Long flat lists of switches, no preview |
| Cinematic | Fixed composition, empty centre without lyrics |

## Matrix
| # | Area | Scope | State |
|---|---|---|---|
| 1 | Tokens | radius per group (panel, card, button, artwork, floating), presets, spacing, surfaces, states | live |
| 7 | Geometry | one gap token, player aligned with the panels, no foreign background | live |
| 8 | Player | presets, own editor, integrated or floating, every control optional | live |
| 5 | Connect | device list, pending, confirmed and failed states, timeout | live for the list and this computer; transfer, failure and timeout only with a mock (no second device was used) |
| 4 | Right panel | statistics blocks removed, section order and visibility, widths | live |
| 6 | Library | collapse cost, modes, filters, pins, folders, scroll position | live, collapse has no frame above about 50 ms |
| 2 | Playlist | own header, layout switcher, five layouts, columns, duplicates, filters | live |
| 3 | Album, artist | own header, sections, personal statistics, artist page cost | live |
| 14 | Search results | own page, categories, density, stale answers dropped | live |
| 15 | Search dropdown | own component, keyboard, focus, history | live |
| 13 | Browse, genre | own headers, grids, filter | live |
| 9 | Cinematic | six compositions, presets, preview | live |
| 12 | Insights | data path check, views, comparison, export | live |
| 10 | Widgets | every type audited, sizes and options per type | live |
| 11 | Widget catalogue | categories, search, live preview, duplicate, resize | live |
| 16 | Settings | sections, search, preview, reset per section, migration | live |
| 17 | Native leftovers | menus, dialogs, other pages | live: menus and dialogs restyled, tracks, albums, artists and playlists have Obsidian's own menu. limit: podcasts, audiobooks, profiles, concerts, lyrics page, full discography and Spotify's settings stay Spotify's pages in Obsidian's colours |
| 18, 19 | Performance, tests | A/B against `6a8a297` and no theme, long run, window sizes | live, figures in the changelog; minimise and offline were driven through the debugging port |
