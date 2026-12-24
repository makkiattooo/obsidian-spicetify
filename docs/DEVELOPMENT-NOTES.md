# Development notes (verification workflow and status log)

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

## Test harness
- `tests/harness/` serves the built theme with a mocked `Spicetify` in headless Chrome or Edge. It has no account, token or network access, so playback commands are only recorded in `__mock.commands`. Never test playback controls on a live session.
- `npm run build` first, then `npm run test:ui [group]` for scenarios or `npm run bench` (run it alone) for measurements. `node tests/harness/bench.mjs <dir>` measures another build.
- `src/platform/remote.ts` is the only cache for remote reads; `src/playback/progress.ts` is the only progress timer. Do not add a second one.
- RV (deployed build, cold start): start, navigation, Home cards, queue, catalogue search, history, Insights, settings, Playback Center, Cinematic, edit mode on/off. Also verified with real clicks: play/pause, seek, next/previous, volume, mute, native shuffle, repeat, like/unlike, adding to the queue, playing from a Home card, palette search, mini player, Cinematic controls, device list. NOT VERIFIED live: removing, moving and clearing queue items, applying the smart shuffle, transfer to another device, the sleep timer firing, sleep/resume of the computer.
- Never hide or tint native Spotify containers with an inherited property (`visibility`, `color`): each descendant with a transition animates it, which cost seconds per navigation. Use `display: none` on the children of the scroll node: `content-visibility: hidden` still answers Spotify's own size reads and cost up to half of the main-thread time of a page.
- `api.spotify.com` answers the desktop client with a resolved `{ code: 429 }`. Use GraphQL or `Spicetify.Platform` first; `rest()` turns the refusal into an error.
- GraphQL definitions load lazily: `searchDesktop` exists only after the search page was opened, `searchModalResults` from the start. `RecentsAPI.getContents(offset, limit)` takes positional arguments.
- With `current_theme = marketplace`, `spicetify apply` runs the published theme from the CDN, not this folder. Use `spicetify config current_theme Obsidian color_scheme Obsidian` to run local changes.
- Selectors that make every class change expensive: `[class*="…"] *`, and `[role=…]` or `[class*=…]` as the last part of a rule that depends on an `<html>` attribute. Chromium then re-matches the whole page. End such rules in a plain class, or pass values down with custom properties.
- Never give `*` a non-zero `transition-duration`: the default `transition-property` is `all`.
- A covered window gets no animation frames and slow timers. Use `nextFrame()` from `src/core/dom.ts` for anything that must finish. For the same reason, measure the live client only with `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`.
- `LibraryAPI` events `update_item` and `update_artist_view` need `{ uri }`; without it they break the client's shared batch.
- Before blaming the client for a console error, reload once with empty `user.css` and `theme.js`. Known errors that also appear without the theme: `provider:transport resolve error` and the `ProgressBar` aria-label warning. `enqueueSnackbar called with invalid argument` appears only with Marketplace enabled.
- Marketplace updates overwrite the deferred copy: run `npm run marketplace:defer -- --check`.

## 7.0.0
- Window buttons are drawn by `Spotify.dll` over the page; only their background colour follows the theme. `topbar.controls` is `auto`, `native` or `own`. The own set has no Snap Layouts flyout on hover.
- Routes that are still Spotify's: `/preferences`, discography, `/lyrics`, `/concerts`, `/episode/…`, `/queue`.
- `Spicetify.Platform.PrivateSessionAPI` and `OfflineAPI` can be missing at start. Subscribe through `ClientServices`, which retries.
- RV: settings groups and search, Theme Studio, Cinematic panel, private-session lock (on, off, tooltip, menu). NOT VERIFIED: finished download, a video picture (Spotify's servers answered 500), a second Connect device (mock only), real clicks on window buttons.
- Never select a real Connect device in a test. Use the mock.
