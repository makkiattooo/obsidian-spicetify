# Obsidian 5.3.0 — implementation checklist & continuation notes (started as 5.2.0)

Status key: **RV** runtime verified (Spotify 1.3.14.3042 via CDP, `--remote-debugging-port=9222`) · **T** unit tested · **I** implemented, not verified · **TODO**

## Runtime workflow
Launch `Spotify.exe --remote-debugging-port=9222 --remote-allow-origins=*`, copy `theme.js`/`user.css` to `%APPDATA%\Spotify\Apps\xpui\` (or `spicetify apply`), then drive the page over CDP (`Runtime.evaluate`, `Input.dispatchMouseEvent`, `Page.captureScreenshot`). `window.__OBSIDIAN__.hitTest()` / `.diagnostics()` expose in-app checks.

## Done
- RV Nav row collapse (grid areas must keep Spotify's `top-banner` row); panels start below the 64px bar.
- RV Startup crash from throwing Spicetify getters (`Player.data`, `Queue.track`) guarded.
- RV Top-bar click-through (absolute full-width `searchSection` overlay set to `pointer-events:none`); search input focus.
- RV Stale drag regions under overlays (dock `app-region:drag`) removed; cinematic forces no-drag outside overlay.
- RV Route changes now close workspaces (History/PlayerAPI hooks retried until Spotify exposes them).
- T Queue model: current vs next by uid; repeats preserved; sections (queue/context/autoplay).
- RV Playback Center: icon tabs, artist avatars (GraphQL `queryArtistOverview`), compact multi-artist chips, queue rows.
- RV Cinematic island + live shuffle/repeat/play state; RV custom mini player (Document PiP, resizable, volume, like, size memory).
- RV Settings: grouped nav, Basic/Advanced switch, restyled rows. RV 3-region dock. RV album meta/gradient.
- I Accent contrast guard for light presets.

## TODO / not verified
- Light presets screen-by-screen pass; playlist/artist page redesign beyond hero cap + gradient; library panel restyle.
- Panel docking preview polish; lyrics manual-scroll/resume; queue drag-reorder UI; sleep-timer surface redesign.
- Perf profiling numbers (none measured); more regression tests (DOM-level); README/ARCHITECTURE refresh.
- Mini player: window dragging by body and tall layout not verified on a real PiP window.

## Update (later session)
- RV Layout changes (own and Spotify's collapse/expand) cross-fade once via View Transitions instead of jumping; library collapse is one cycle (icons -> hidden -> show).
- RV Connect picker (ConnectDevicesAPI); transfer itself not exercised. RV vertical column drag (down: full height, up: give back).
- RV Focus Mode v2 (free / Pomodoro / custom timer, bar with ring, break restores UI, Esc exits) - timer phases not run to completion.
- MEASURED long-playlist scroll (684 tracks, 60 x 400px steps, synthetic): median frame 59.8-146.6 ms with `:has()` page rules -> ~7 ms median / p95 ~111-128 ms after replacing `:has()` with a root route attribute. Single machine, noisy; not a benchmark suite.

## Final pass (5.3.0)
- RV Sleep timer control surface (ring, presets, end of track/queue, custom stepper, cancel).
- RV Light scheme (Arctic): home scrims/chips, playlist header text, action bar; `data-ob-scheme` attribute.
- RV Center: real artist facts (monthly listeners, bio, verified only if the API says so), album year/type/tracks/duration; queue drag-and-drop reorder implemented (not exercised with a live queue).
- I Browse tiles muted; cinematic art size / artist toggle; tests 44 passing.
- NOT DONE: follow/unfollow artist, unpinning library items, click-to-play queue item, per-row column picker for playlists.
