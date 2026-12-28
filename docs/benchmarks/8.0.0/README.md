# Obsidian 8.0.0 — Radar benchmark

## Synthetic (headless browser, mocked Spotify, 40 ms request latency)
Median of 15 interleaved runs per version, 7.1.3 against 8.0.0.

| Measure | 7.1.3 | 8.0.0 |
| --- | --- | --- |
| Home ready after page start | 547 ms | 577 ms |
| Artist page shown | 250 ms | 262 ms |
| Long tasks while opening the artist page | 0 ms | 0 ms |
| JS heap on Home after GC | 4.9 MB | 5.8 MB |
| GraphQL/API requests at start | 7 | 7 |
| theme.js | 2,640 KB | 2,769 KB |
| user.css | 559 KB | 572 KB |

Radar (median of 7 runs): cold open after the artist page 29 ms and 0 requests (the overview is shared); warm open 6 ms and 0 requests. Main-thread time over 5 idle seconds with a countdown on screen: 94 ms (7.1.3 artist page: 95 ms). Between 10 and 20 open/close cycles, listeners and DOM nodes did not change.

## Live (Spotify Desktop, one machine, not a before/after comparison)
- Opening Radar from the artist page: no additional Pathfinder request.
- Live events tab: one `ArtistConcerts`. Merchandise tab: three `queryAlbumMerch`. Reopening Radar: no request.
- Between 8 and 16 open/close cycles: heap 133 MB and 7,439 nodes both times, no request.

CPU load of the whole client and frame timing were not measured.
