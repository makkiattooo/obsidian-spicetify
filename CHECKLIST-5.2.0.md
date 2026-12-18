# Obsidian 5.2.0 — implementation checklist & continuation notes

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
