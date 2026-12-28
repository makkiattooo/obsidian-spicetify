# Changelog

## 8.0.0-beta.1 — Obsidian Radar

- Artist page: three tabs (Overview, Discography, About) instead of one long page.
- Radar: Music DNA, a graph of the artist's collaborators and similar artists that unfolds on click.

### Obsidian Radar (Beta)
**Added**
- A **Radar** button on artist pages opens an information centre for that artist: upcoming release with a live countdown and tracklist, concerts with filters and calendar export, merchandise, statistics, release history, profile activity and a list of changes observed since your earlier visits.
- Optional external sources (Wikidata, iTunes), **off by default**.
- **Settings → Radar**: on/off, button, local cache and its lifetime, lazy loading, manual refresh, external sources, notifications, concert region.

**Changed**
- The artist page and Radar share one `queryArtistOverview` answer.

Radar asks Spotify for nothing until you open it, and there is no background scanning. Existing settings are kept; the new ones start at their defaults.

### Known limits
- Radar uses undocumented Spotify operations. When Spotify changes one, that section says so and the others keep working.
- Spotify exposes one announced release per artist, the overview lists ten concerts until the full list is opened, and it reports no stock, shipping or sale stage.
- Changes are noticed only when you open Radar. A statistics chart needs measurements from at least two days.

## 7.1.3 — One-Command Setup

### One-command setup
**Added**
- `irm https://obsidian.jamrelay.com/i | iex` (Windows): installs Spicetify with its official installer if it is missing, then the latest Obsidian release, checked by SHA-256. An existing install is only updated.

## 7.1.2 — Short Update Address

### Short update address
**Changed**
- The update command is now `irm https://obsidian.jamrelay.com/u | iex`; `.../r` restores the previous version. The address redirects to `u.txt` and `r.txt` of this repository, which run `update.ps1` of the latest release.

## 7.1.1 — Update Hotfix

### Updating from inside the app
**Fixed**
- The update button of a manual install only reloaded Spotify, which installs nothing, and the notice stayed. It now opens **How to update** with the steps that really install the release.
- The notice goes away only when the running code and the stylesheet are both the new version; Obsidian then says which version is running.

**Added**
- `update.ps1`: downloads the release, checks its SHA-256, backs up the installed version, applies it, confirms Spotify's own copy and restores the backup if anything fails. `-Rollback` returns to the previous version.

## 7.1.0 — Complete Interface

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

## 7.0.4 — Complete Interface

### Updates

**Added**
- Obsidian checks GitHub Releases once after each start. A newer version shows a notice and a button in the top bar that reloads Spotify or opens the release.

## 7.0.3 — Complete Interface

### Top bar

**Fixed**
- The window could not be dragged by the top bar (broken in 7.0.2).

## 7.0.2 — Complete Interface

### Top bar

**Fixed**
- Buttons could stay hidden although there was room: the search field was not centred right after a start, mostly on a smaller screen, until the window was moved to another one.
- Hidden buttons left their separators behind.

## 7.0.1 — Complete Interface

### Cinematic

**Added**
- **Four scenes**: Cover, Lyrics, Video and Clock. Switch them at the top of the view or with the keys 1 to 4. Each scene remembers its own settings, can be restored on its own, and any look can be saved as your own scene.
- **New options**: a rounded, sharp or vinyl cover, a plain or serif typeface, the current line in the cover's colour, other lines out of focus, colour intensity and film grain.
- When a track has no video, or plays on another device, the Video scene shows the cover and says why. On another device it also offers a button that moves playback to this computer.

**Changed**
- **One settings panel, rebuilt.** It replaces the ten presets, the quick panel and the six-tab editor. The whole picture stays in view beside it, the common choices are on top, and the details open one topic at a time with only the options that have an effect.
- Choices that exclude each other settle themselves: the one just made stays and the other moves.
- A composition from 7.0.0 is kept and becomes the scene it resembles.

**Fixed**
- Videos: a chosen video scene did not start the video, going back to sound was not respected, and titles were missing right after a switch.
- Backgrounds from the cover used the accent of the theme instead of the cover's colour, always at maximum performance and sometimes right after Spotify started.
- "Whole cover" was blurred like "Blurred cover".
- The size of the clock had no effect outside the clock composition.
- A cover on the left or right stood in the middle when one line or no lyrics were shown.
- The cover could cover lyrics, the clock, the player or the buttons in small windows.

### Top bar

**Fixed**
- Browse appeared twice when the search field, which has its own Browse button, was in the centre.

## 7.0.0 — Complete Interface

First stable release. It covers everything since 6.1.0-beta.5: Obsidian now draws its own pages, panels, menus and settings, and starts and navigates faster. Settings, themes, layouts and history from earlier versions are kept; the configuration moves from schema 7 to 9 and the old copy stays in storage.

### Interface and controls

**Added**
- **Theme Studio**: every colour of the interface by meaning (55 tokens), with a large live preview you can click, a colour picker (HEX, RGB, HSL, OKLCH), a palette generator with nine schemes, colours from a cover or picture, effects, a contrast check with colour-blindness views, undo, comparison, import and export. Themes can follow the time of day, the system, the cover or the current view.
- **Shortcuts for everything**: one list of actions behind the palette, buttons, menus and keys. Any action can have several combinations, up to three presses long, with conflict warnings, plus macros made of those actions (no custom code).
- **Top bar**: choose, order and group its buttons, set size and spacing. Account menu, notifications and friend activity are Obsidian's own panels. A lock shows an active private session and can end it.
- **Player bar**: move every control between three zones, set position, width, height, cover and buttons, and assign gestures. Add the current track to several playlists at once, and open details that keep Spotify's data and your own listening apart.
- **Islands**: join the library, main view, right panel, player and top bar in any combination; borders, corners and gaps follow.
- **Library panel**: sections you can order, limit and collapse, eight looks, saved filters and collections.
- **Video**: Spotify's own picture is shown in the right panel, Cinematic and a Home module. There is one player, and its restrictions stay in force.
- **Downloads**: what Spotify keeps offline on this computer, with progress and errors, through Spotify's own mechanism only.
- **Profile and podcast pages**, interface profiles, and Spotify's own preferences inside Obsidian's settings.
- Home's header can be shortened, aligned, given its own text or hidden.
- Horizontal lists have arrows, Shift + scroll and keyboard support.

**Changed**
- **Settings** have two groups, Obsidian and Spotify, with one search over both.
- **Cinematic** has a small quick panel on the left: compositions drawn as they really look, background, lyrics, cover, player, audio or video, and hiding the controls while listening. Everything else is in the advanced editor behind one button. The picture does not move when the panel opens.
- Menus, tooltips and dialogs share one system. They stay inside the window, return focus and close in order with Escape.
- Resize handles sit in the gap between panels instead of on a panel's edge.
- Window buttons blend with the top bar in every theme. Obsidian's own set is optional and used in Cinematic.

**Fixed**
- Videos could not be watched, because Obsidian hid the only surface Spotify draws them on.
- The state of the private session and of downloads was missed when Spotify offered those services only after the theme had started.
- Escape in Cinematic closed the whole view instead of the open panel.

**Known limits**
- Windows draws the native window buttons itself, so their icons are always white. Obsidian's own buttons do not show the Snap Layouts flyout on hover; `Win+Z`, dragging and `Win` + arrows work.
- Preferences, the full discography, lyrics, concerts, single episodes and the full-page queue are still Spotify's own pages in Obsidian's colours.
- Not tested on a real device or account: moving playback to a second device (tested with a mock), finishing a download, and a video picture, because Spotify's video servers answered with errors during testing. The fallback for that case works.
- Verified on Windows 11 with Spotify 1.3.14.3042 and Spicetify 2.46.7 only.

### Product redesign

**New pages and panels**
- Playlists, liked songs, albums, artists, search results, Browse and its categories are Obsidian's own pages. Track lists have five layouts (Classic, Compact, Detailed, Gallery, Analytics), a choice of columns and density, filters (artist, liked, not played, duplicates, video), sorting and search. Each page can be handed back to Spotify in Settings, and a page that cannot be loaded falls back by itself.
- The left library is rebuilt: own views, filters, sorting, search, pins and folders.
- The search box has its own dropdown with history and keyboard control.
- The right panel shows the cover, artist, album and what is next, in the order you choose. Its statistics moved to Insights.
- The player has presets, an editor and your own saved presets. It lines up with the panels.
- Cinematic mode is new: Album, Lyrics, Minimal, Ambient, Immersive and Stage, plus custom presets.
- Insights, the module catalogue and Settings are rebuilt. Modules have their own options and a live preview; there are 59 types.
- Spotify Connect shows a device as active only after Spotify confirms it, with pending, failed and timed-out states. Tested with a mock, not with a second real device.
- Corner radii, spacing and surfaces come from one set of tokens and can be changed in Settings.
- All 15 languages are complete.

**Fixed**
- Without a connection an unopened page says so after 1.5 s and opens by itself when the connection returns, instead of showing placeholders. Pictures that fail to load no longer show a broken image icon and are fetched again.
- Tracks passed over before they made a sound no longer count as unique, discovered or logged listens. They still count as skips, so some totals are lower than before.
- "Duplicates" no longer treats live versions, remixes and demos as the same track.
- Collapsed panels can no longer receive keyboard focus.

**Performance** (*live*, Spotify 1.3.14, medians of 3; time until the full content is there: without the theme / after the first round of work below / after the redesign. Measured before the additions above.)
- Album 162 / 157 / 86 ms, artist 384 / 403 / 107, playlist 217 / 168 / 189, liked songs 354 / 426 / 136, search 292 / 370 / 130, Home 770 / 327 / 333.
- After a reload the first Home images appear after 1.38 s (2.65 s without the theme; medians of 4).
- Over 210 navigations Obsidian's own listeners, timers and observers stay constant; idle use of the main thread is 0.6 %.

### Performance and stability

Figures come from `npm run bench`: a headless browser with a mocked Spotify client (400 tracks, 600 library items, 3000 listens, 60 ms latency), before → after. They are not measurements of the live client; entries marked *live* were measured in Spotify 1.3.14.

**Performance**
- *Live:* opening Home no longer freezes Spotify for seconds. Native Home was hidden with `visibility`, an inherited property that every Spotify element with a transition then animated (3–9 s per navigation in the published build, now 0.3–0.5 s). It is now hidden with `content-visibility`.
- *Live:* "Maximum performance" was the slowest mode. It gave every element a 0.01 ms transition, so every style change started one; opening an album from Home spent 534 ms on styles, now 176 ms.
- *Live:* two kinds of selectors made any class change or navigation re-match the whole page (23 to 45 ms each time, now 0.3 to 2.5 ms).
- *Live*, medians of 4 against the same client without the theme: Home with its images after a reload 1.29 s (2.41 s without), going Home 392 ms (679), album 165 ms (153), playlist 177 ms (188), search 336 ms (335), liked songs 380 ms (353), artist 452 ms (306).
- *Live:* over 210 navigations Obsidian's own listeners, timers and observers stay constant. Memory grows about 5 MB per 60 navigations, and by as much without the theme.
- `npm run marketplace:defer` (optional): Spicetify Marketplace downloads every extension, theme and app manifest at each start, with more than 900 workers. The script removes only that warm-up from the local copy and can undo it. CPU time in the first 20 s: 82.8 s before, 30.9 s after, 26.8 s for Spotify without Spicetify (single runs).
- One cache for every remote read: concurrent callers share a request, stale values show at once and refresh behind, failures back off, a 429 pauses all reads. Requests at start 19 → 13, duplicates 3 → 0.
- Home stays alive while hidden instead of being rebuilt: re-opening it 126 → 28 ms, 1688 → 0 new elements, 4 → 0 requests.
- Cards, dock, queue and lyrics update in place. Track change 123 → 72 ms, a second of playback 54 → 19 ms, pause/resume 12 → 5 ms, a queue change 36 → 16 ms.
- A finished listen is added to the in-memory history instead of re-reading 90 days of it.

**Synchronisation**
- A single interpolated progress source drives the dock, Home, Cinematic, the mini player and lyrics. Passive updates never send a playback command (covered by tests).
- Each track change is announced once, whichever Spotify event reports it first. The library, queue and device are read again after sleep or reconnecting; going offline and coming back is announced.
- *Live:* library changes are noticed through the `update` event. The listener used before broke the client's own "is it saved?" stream, so hearts could stop updating and the console filled with errors.
- The dock names the device that is playing when it is not this computer.

**Added**
- The command palette searches the Spotify catalogue, your library, pins, history and devices, and remembers recent choices.
- Pins: keep any track, album, artist or playlist locally, with a *My Pins* Home module.
- One context menu for tracks, albums, artists and playlists across Home, history, queue and the palette.
- Listening History loads in pages, updates live, and searches and exports the whole history.

**Fixed**
- *Live:* mute did nothing in the dock, Cinematic and the palette, because Spicetify's function clicks a button Spotify no longer has.
- *Live:* in a covered or minimised window the start sequence stopped half way and Home stayed empty until the window was shown.
- *Live:* 14 header, track list and column options did nothing or broke the layout on album, artist and playlist pages. All of them work now, without changing the row height Spotify relies on.
- *Live:* library cards could show the wrong kind of item, because Spotify's numeric filter ids differ between versions.
- "Accent from artwork" had no effect when a custom accent was set.
- Muted text is at least 3:1 in every preset; axis labels, statistics and the heatmap no longer get cut; listens under 30 seconds show seconds instead of "0 min"; a reload no longer splits a listening session.
- *Live:* catalogue search, new releases and recently played were empty, because `api.spotify.com` refuses the desktop client with an answer that looked like "no results". They now use Spotify's own GraphQL and Recents APIs, and a refused REST call no longer pauses every other source.
- *Live:* the Home queue card stayed empty after a cold start.
- *Live:* playlists without their own cover show Spotify's four-cover mosaic; history entries skipped before their metadata arrived get a title.
- Period comparisons were multiplied by 100 twice (−589 % instead of −6 %).
- The listening streak was limited to the selected period; it now covers the whole history everywhere.
- "Try again" did nothing for a while after a failed request. Failed cards now also recover on their own.
- Narrow Home layouts no longer leave holes at the right edge.
- The dock's progress bar was clipped, settings rows were too tall, and titles were cut by space reserved for a hidden play button.
- The track and artist statistics in the Playback Center were not connected.
- One failing part no longer stops the rest from being cleaned up when switching themes.

**Removed**
- The *Genre Breakdown* module: Spotify gives themes no reliable genre data.
- 10 KB of unused CSS and 58 unused strings in each language.

**Tests**
- `tests/unit/client-contracts.test.ts` holds rules learned from the real client that a mock does not enforce by itself; the mocked client now behaves like the real one for mute, library events and filter ids.
- `npm run test:ui` runs end-to-end scenarios (sync, controls, network failures, edge-case data, widths) against the mocked client.

## 6.1.0-beta.5 — Performance & Lifecycle Update (pre-release)

- **Explicit lifecycle state machine & CSS readiness gate:** Added `idle → preparing → initializing → ready → disposing → failed` states (`data-ob-state`, `window.__OBSIDIAN__.state()`) and a `--ob-css-ready: 1` CSS readiness check in `src/main.ts` so custom UI never mounts before Obsidian's stylesheet is effective, preventing FOUC, oversized artwork, and duplicated controls. Failed CSS loads transition cleanly to `failed` and leave native Spotify intact.
- **Cooperative non-blocking bootstrap:** Split non-critical initialization (`history`, `titlebar`, `toasts`, `sidebar`, `libtabs`, `center`, `home`) into cancellable animation-frame slices while keeping critical theme, layout, platform, chrome, and dock synchronous (<10 ms median).
- **Complete teardown & Marketplace switch detection:** Added `ThemeEngine.dispose()` and extended `LayoutEngine.dispose()`, `TitlebarGuard.dispose()`, and `ObsidianApp.dispose()` to restore previously existing Spotify/Marketplace inline CSS variables (`--spice-*`, `--left-sidebar-width`, `--right-sidebar-width`) and remove all Obsidian-owned `data-ob-*` attributes, `--ob-*` variables, and managed font links. Added a lightweight `MutationObserver` on `style.marketplaceCSS.marketplaceUserCSS` so switching away from Obsidian in Spicetify Marketplace triggers automatic clean teardown.
- **Safe CSS minification:** Enabled `esbuild` CSS minification in `scripts/build.mjs`, reducing pure CSS rules from `162.5 KB` to `127.6 KB` (`-21.5%`, total `user.css` `447.5 KB → 412.7 KB`) while preserving bundled `CascadiaCode.woff2` (`285.1 KB`, offline, SHA-256 verified) and all 15 languages.
- **Regression tests:** Added lifecycle transition, CSS readiness gate, failure timeout, idempotency, cancellation, CSS variable restoration, and Marketplace teardown observer tests in `tests/unit/bootstrap-async.test.ts` (`146/146` tests passing).

## 6.1.0-beta.4 — Signature Cascadia Code Typography & Responsive Polish (pre-release)

- **Restored Cascadia Code as Obsidian's default typeface:** Bundled `CascadiaCode.woff2` is enabled immediately on clean installs (`fontFamily: "Cascadia Code"`, `fontEverywhere: true`) and restored for users upgrading from `beta.3` via `typographyRev: 2`, while preserving any explicitly chosen custom font and live font switching.
- **Unified application-wide typography:** Applied `--ob-font` to `:root`, Spotify Encore font stacks (`--encore-*-font-stack`), SVG chart text, Home (`--oh-font`), Insights, and Spotify's native search suggestions / recent searches dropdown.
- **Responsive Now Playing hero controls:** Grouped transport controls in `.oh-hero-transport` (`flex-wrap: nowrap`) so Shuffle, Previous, Play, Next, and Repeat never wrap onto separate rows when both sidebars are expanded.
- **Tests:** Added permanent typography regression guard (`tests/unit/typography-guard.test.ts`); 140/140 tests passing.

## 6.1.0-beta.3 — Home Lyrics, Spotify Connect, Insights i18n & Presentation (pre-release)

**Home Lyrics & multi-provider fallback**
- Fixed the Home Lyrics module passing a bare track ID instead of a `spotify:track:` URI to `platform.lyrics()`, which previously caused every track to show *"No lyrics available."*
- Added a multi-provider fallback chain: Spotify `color-lyrics/v2` → **LRCLIB** (`/api/get` and `/api/search`) → **lrc.red** (`/match.json` + TTML), with dedicated parsers (`parseLrc`, `parsePlainLyrics`, `parseTtml`).
- Upgraded the Home Lyrics module with synchronized line highlighting, automatic container-only scrolling, click-to-seek, manual-scroll pause with *Resume sync*, immediate updates on track/playback changes, and distinct states for loading, unavailable media, missing lyrics, and retryable provider errors.

**Spotify Connect & accessibility**
- Added `aria-hidden="true"` and `inert = true` to the hidden native `.main-nowPlayingBar-nowPlayingBar` while Obsidian's dock is mounted (restored on unmount), removing duplicate controls from the accessibility tree and keyboard Tab order while preserving native clicks and anchors.
- Added `ConnectTransferAPI` support in `transferDevice()` and upgraded the Home Connect module to use `connectTransfer()` and localized device type labels across all 15 languages.
- Added remote track-change detection (`PlayerAPI._events` `"update"`) and `positionAsOfTimestamp + timestamp` progress fallback for Spotify Connect remote playback.
- Split mid-track Spotify Connect hand-offs cleanly in listening analytics so playback time is never double-counted.

**Runtime & Insights reliability**
- Fixed the negative active-timer counter (`timers: -118`) in `Scope.timeout()` where naturally fired timeouts were decremented a second time on `scope.dispose()`.
- Replaced untracked `setTimeout` calls in `PlaybackDock` with `scope.timeout()`.
- Rebuilt Insights charts, heatmap, and series rendering; improved native popover and toast centering.

**Localization & documentation**
- Localized all new Home Lyrics states and 13 Spotify Connect device types across all 15 supported languages (100% raw key parity).
- Documented `lrclib.net` and `lrc.red` fallback lyrics lookups in `PRIVACY.md` and updated `scripts/verify.mjs` host allowlist.
- Rebuilt `README.md` with complete product presentation and updated installation/Marketplace instructions.

**Tests**: 132 unit and integration tests passing (`npm run check`).

## 6.1.0-beta.2 — Home, sidebars and live analytics (pre-release)

**Home**
- Obsidian Home presentation rebuilt (`styles/10-home.css`, `src/dashboard/kit.ts`, `chart.ts`, `picker.ts`, `dialog.ts`). Root cause of the transparent dialogs and gray cards: `--ob-s1..s8` are spacing tokens, not surfaces.
- Obsidian Home is the default after install/upgrade (one-time migration of a persisted "native" mode); Native Home remains an explicit opt-out in Settings -> Home and is never overwritten on later starts. Existing layouts are preserved.
- Clean header with greeting and short context line (7 time-of-day periods, seasonal/holiday variants, 8 greetings each); no date, weekday or clock in the header. Optional atmosphere and a "Context picks" module built only from your library and local history. Settings -> Home -> Personalization.
- Module library shows an individual, localized description for each of the 50 modules, plus default/minimum size, option count and an availability note when local history is off.
- Charts fixed (bar heights, range chips), unified typography (proportional default, monospace only for numbers).

**Live analytics and performance**
- Today's listening, rankings and streaks include the track that is playing right now; no waiting for a play to finish.
- IndexedDB `obsidian-history` v5: `events`, `daily_agg`, `entity_agg` (per day/artist/track/album rows, maintained in the same transaction as each event), `meta`. Non-destructive migration; aggregates are rebuilt from events when needed.
- Large windows (> 5000 estimated events) are computed in a Web Worker (started from a Blob URL, reads IndexedDB itself). Requests are deduplicated, cancelled when superseded, and fall back to the main thread if workers are unavailable.
- One shared analytics service feeds Home, Insights, both sidebars, mini player, Cinematic and the dock.

**Sidebars**
- Left sidebar: collapsible "Obsidian" section (Home, Insights, History, Smart Shuffle, Settings, Customize Home) with active state and live stats (today's time, qualified plays, streak). Items, stats and streak are configurable; icon-only rail supported.
- Right sidebar (Now Playing): optional sections This track, This artist, Recent tracks by this artist, This session, Activity. Order, visibility and collapsed state are configurable and persisted. Unknown data shows "—", never an invented zero.

**Native UI**
- Add to playlist is one surface (generic context-menu card no longer nests in the form). Context menus, sort picker and profile menu share one surface. Toasts are measured against the real player (14 px clearance, centred over the main view).
- One authoritative playback duration (stream length) in Home, dock and Cinematic.

**Localization**
- 15 languages with full key parity; all new strings, greetings, sidebar texts and 50 module descriptions translated (machine-assisted drafts, native review welcome - see docs/TRANSLATING.md).

**Tests**: 118 unit/integration tests (aggregates equal the reference analytics; live overlay; worker request protocol; config migrations; key parity; module descriptions in all 15 locales).

## 6.1.0-beta.1 — Home & Insights Update

Major feature release introducing **Obsidian Home** (modular customizable dashboard) and **Obsidian Insights** (local listening analytics).

**Obsidian Home & Modular Dashboard Engine**
- Three Home modes switchable live without restarting Spotify: **Obsidian Dashboard**, **Hybrid Home** (Obsidian modules above native Spotify recommendations), and **Native Spotify Home**.
- Reusable 12-column responsive grid engine with dedicated **Edit Layout** mode: pointer drag-and-drop, horizontal & vertical resizing, deterministic collision resolution, optional auto-compaction, keyboard editing (Arrow keys / Shift+Arrow / Delete), Undo/Redo, module duplication, locking, per-module settings, and JSON layout import/export with schema validation and prototype-pollution protection.
- 6 built-in editable presets: **Minimal**, **Productivity**, **Discovery**, **Analytics**, **Classic**, and **Custom**.
- 49 production-ready modules across 5 categories: Playback (11), Library (9), Discovery (7), Utility (6), and Analytics (16), plus a searchable Module Picker.

**Obsidian Insights & Listening Analytics Engine**
- Dedicated full-page **Obsidian Insights** workspace (`Alt+I`) with Overview, Activity (daily/hourly/weekday charts, calendar heatmap, session timeline), Rankings (by duration or qualified plays), Records & Trends, and local Import & Export.
- Upgraded `ListenTracker` (schema v2) using monotonic timing (`performance.now()`) to resist wall-clock jumps, ignore sleep/stale observation gaps (>15s), handle repeat-one loops and Connect device handoffs, and separate Spotify accounts via a non-PII local hash.
- Upgraded IndexedDB (`obsidian-history` v2) with non-destructive v1→v2 migration, batched writes, incremental `daily_agg` store, aggregate rebuilding, and storage usage reporting.
- Local Spotify history importer supporting Extended Streaming History (`Streaming_History_Audio_*.json`), Account Data (`StreamingHistory*.json`), and Obsidian JSON exports with preview, duplicate detection, cancellation, and automatic stripping of sensitive fields (IP address, user agent, country, device ID).
- Full English and Polish localization parity.

---

## 6.0.0-beta.2 — Public Beta

Installation fix release; no features changed.

- **Marketplace install works end to end.** Marketplace only applies themes when Spicetify's `current_theme` is `marketplace` (see README, "Installing through Marketplace"). This is a Spicetify prerequisite, not a defect in the theme; documented with the exact commands and a troubleshooting section.
- The layout engine re-syncs its viewport width shortly after start. A script that is injected late (Marketplace `include`) could read the window size before Spotify finished sizing it and report a 16 px drift until the first resize.

## 6.0.0-beta.1 — Public Beta

First public beta. Build on 5.3.0; no features were removed.

**Release**
- Version `6.0.0-beta.1`; About shows "Public Beta", tagline and an unofficial-modification disclaimer. `manifest.json` reduced to the Spicetify Marketplace theme schema.
- **Cascadia Code is bundled**: the unmodified official variable WOFF2 (Microsoft, SIL OFL 1.1, v2407.24) is embedded in `user.css`; no CDN or OS-installed font is needed. Default typeface for new and existing users who never chose a font; explicit choices (including "system") are preserved. Custom typography no longer touches icon elements.
- Google Fonts are now strictly opt-in: previews load only after pressing "Show previews"; choosing a Google font or pasting a link is the other trigger.
- Production `theme.js` is minified (466 KB → 346 KB).
- Added `npm run verify` / `npm run dist`, `install/install.ps1`, `install/uninstall.ps1` (never delete user data), README, CONTRIBUTING, SECURITY, PRIVACY, Marketplace notes.

**Fixes**
- Library-tab observer replaced instead of stacked when Spotify re-renders its filter chips (no growing observer count).
- Layout diagnostics no longer report a false 2 px overlap when the library is hidden.
- Artist biographies no longer show HTML entities such as &amp;.
- Light schemes: dark scrims on Home and filter chips, unreadable playlist header text.

---

## 5.3.0 — Desktop Experience

Verified at runtime on Spotify 1.3.14.3042 / Spicetify 2.46.7 (CDP) unless marked otherwise.

**Fixed**
- Top bar: nav row collapse (kept Spotify's `top-banner` grid row), click-through search layer, drag-region override of back/forward/Marketplace, stale drag regions under the dock and overlays (cinematic buttons "half dead").
- Startup crash from throwing Spicetify getters; route changes now close workspaces (late History/PlayerAPI hooks).
- Next track no longer shows the current track (uid-based queue model); repeated tracks are kept.
- Library: one collapse cycle (icons → hidden → show), grid follows Spotify's collapse, no double scrollbar, tabs survive re-renders; layout changes cross-fade (View Transitions) instead of jumping.
- Toasts skinned as a single card; lyric click no longer scrolls the page.
- Long-playlist scrolling: removed `:has()` page selectors (median frame ~60–147 ms → ~7 ms in a synthetic 684-track test).

**New**
- Custom Connect device picker; mini player (Picture-in-Picture); Focus Mode v2 (Pomodoro/custom timer); full-height columns and vertical drag with snapping; cinematic island styles and clock settings; Basic/Advanced settings with grouped navigation; library tabs; artist avatars (GraphQL, cached); custom font option; Playback Center section options; three-region floating dock; DJ/no-duration progress state.

**Not verified / known gaps**: device transfer, mini-player drag and tall layout, light presets screen by screen, artist page on all artists, Pomodoro phase transitions end to end. See `CHECKLIST-5.2.0.md`.

### 5.2.0 (in progress, folded into 5.3.0)

Implemented and unit-tested (NOT yet runtime-verified in Spotify 1.3.14.3042; no debug port is available):
- Next-track bug: new pure queue model (`src/queue/parse.ts`) removes the current occurrence from the upcoming list by uid (head-URI fallback when uids are missing, never under repeat-one) and keeps legitimately repeated tracks. Queue refreshes also on player `update` events (shuffle/repeat/context), coalesced.
- Title bar: `TitlebarGuard` hit-tests every nav control, marks controls swallowed by the drag region `no-drag`, re-audits on remounts/resizes, measures caption-button width, records nav pointer events. `window.__OBSIDIAN__.hitTest()` and `diagnostics()` expose it. Settings button now toggles.
- Layout: grid track is the single width authority (removed duplicate width declarations); `layout.measure()` reports measured vs expected rects and overlaps in diagnostics.

Not done yet (see task list in the session report): Playback Center redesign, settings workspace redesign, dock rebalance, playlist/artist/album/home pages, Cinematic refinements, lyrics scroll controls, panel docking preview polish, perf profiling.

# Changelog

## 7.0.1 — Complete Interface

### Cinematic

**Added**
- **Four scenes**: Cover, Lyrics, Video and Clock. Switch them at the top of the view or with the keys 1 to 4. Each scene remembers its own settings, can be restored on its own, and any look can be saved as your own scene.
- **New options**: a rounded, sharp or vinyl cover, a plain or serif typeface, the current line in the cover's colour, other lines out of focus, colour intensity and film grain.
- When a track has no video, or plays on another device, the Video scene shows the cover and says why. On another device it also offers a button that moves playback to this computer.

**Changed**
- **One settings panel, rebuilt.** It replaces the ten presets, the quick panel and the six-tab editor. The whole picture stays in view beside it, the common choices are on top, and the details open one topic at a time with only the options that have an effect.
- Choices that exclude each other settle themselves: the one just made stays and the other moves.
- A composition from 7.0.0 is kept and becomes the scene it resembles.

**Fixed**
- Videos: a chosen video scene did not start the video, going back to sound was not respected, and titles were missing right after a switch.
- Backgrounds from the cover used the accent of the theme instead of the cover's colour, always at maximum performance and sometimes right after Spotify started.
- "Whole cover" was blurred like "Blurred cover".
- The size of the clock had no effect outside the clock composition.
- A cover on the left or right stood in the middle when one line or no lyrics were shown.
- The cover could cover lyrics, the clock, the player or the buttons in small windows.

### Top bar

**Fixed**
- Browse appeared twice when the search field, which has its own Browse button, was in the centre.

## 5.1.1 — Layout Engine Recovery (2026-12-18)

### Layout Engine & Docking Panels
- **Synchronized Native Spotify Layout Variables**: `LayoutEngine` now writes both Obsidian variables (`--ob-left-w`, `--ob-right-w`, `--ob-left-gap`, `--ob-right-gap`) and Spotify's native `--left-sidebar-width` / `--right-sidebar-width` on `<html>` and `.Root__top-container`, locking each panel strictly to its grid track (`width: var(--ob-*-w) !important; min-width: 0`) so sidebars can never overflow into main content.
- **Zero Unexplained Gaps**: Replaced fixed grid `column-gap` with conditional panel margins (`0px` when collapsed, `8px` when expanded) and pure continuous constraint solving (`src/layout/geometry.ts`).
- **VS Code-Style Resizable & Dockable Panels**: Full-height 10px invisible resize separators with 2px centered hover/drag indicators, pointer capture, `rAF` throttling, double-click to reset default width, `collapsed` / `expanded` / `maximized` states (restoring previous width on expand), and drag-from-header Left/Right docking with visual drop-zone preview.

### Playback Center & Playback Dock
- **Playback Center Runtime Recovery**: Enforced `display: flex` on `.Root__right-sidebar`, switched `.ob-center` from absolute overlay to flex-fill with sibling native-panel hiding ONLY while active (`data-ob-center-active="true"`), added a narrow non-subtree `MutationObserver` on `.Root__right-sidebar` to recover from Spotify React remounts, expanded `SpotifyPlatform.snapshot()` track fallbacks (`Player.data.item` / `track` / `Queue.track` / `PlayerAPI._state.item`), and added automatic fallback to the native Spotify panel on any render error.
- **Balanced Single-Row Playback Dock**: Enlarged transport icons (`24px` Prev/Next, `28px` Play/Pause in a `44px` button, `38px` hit targets), gave track metadata generous width (`280–380px`), capped timeline width (`max-width: 440px`) so the seek bar never stretches excessively, and widened the volume slider to `96px`.

### Regression Testing
- Added continuous layout geometry, overlap, clipping, and width-conservation regression tests across `600px–2560px` viewports (`tests/unit/layout-regression.test.ts`).

## 5.1.0 — Foundation, Reliability & Design Recovery (2026-12-18)

### Removed
- Removed the dedicated **Music Statistics / Analytics** feature (`src/analytics/`), its topbar button, library shortcut, Settings category, Listening Goals settings, and Command Palette entry. Existing local IndexedDB listening history (`obsidian-history`) is preserved intact for Listening History, Track Insights, Playlist Intelligence, and Intelligent Shuffle.
- Removed `hideHomeRecommendations` and decorative multi-row dock/border bloat.

### Layout, Navigation & Playback Recovery
- **Authoritative Responsive Layout Engine (`src/layout/engine.ts`)**: CSS Grid-based resizable (`220–460px` / `280–480px`), collapsible, and swappable (`sidebarSwap`) Left & Right sidebars with accessible drag/keyboard resize handles, automatic narrow-window collapse (`< 1100px` / `< 820px`), persistence, and Reset Layout.
- **Single-Row Playback Dock (`src/playback/dock.ts`, `styles/05-dock.css`)**: Replaced the multi-row dock with a clean ~72–76px single-row bar (`Artwork | Metadata | Save | Shuffle | Prev | Play/Pause | Next | Repeat | Elapsed | Seek | Duration | Compact Volume | Utilities + Overflow Menu`) and responsive narrow-window fallback.
- **Repaired Playback Center (`src/queue/center.ts`)**: Always falls back to `PlayerAPI.getQueue()` when `Spicetify.Queue` is empty, performs bounded post-boot hydration, adds Swap/Collapse/Cinematic/Native-panel controls, and never renders an empty void.
- **Bulletproof Workspace Dismissal (`src/navigation/chrome.ts`)**: Workspaces now close immediately on capture-phase `pointerdown` on Home (even if already on `/`), Back/Forward, Library items, Search `focusin`/`input`, `popstate`, and `History.listen`.
- **Custom Accessible Dropdowns (`src/components/ui.ts`)**: Replaced native `<select>` popups in Settings and Cinematic with styled Obsidian popover menus supporting keyboard navigation, outside-click/Escape dismissal, and viewport clamping.
- **Home & Page Restoration (`styles/03-pages.css`)**: Restored tonal card hierarchy on Home with consistent 12–16px spacing and cohesive Artist/Album/Playlist headers.
- **Cinematic Refinement**: Aligned artwork & metadata on the same visual axis, replaced native dropdowns, compacted volume control, and kept pure AMOLED black free of gradients.
- **Configuration Schema v7**: Automatic backup-preserving migration from `v3`/`v4`/`v5`/`v6` → `v7`.

## 5.0.0 — Intelligence & Unified Experience
- Modular TypeScript architecture, Material Symbols Rounded, Intelligent Shuffle, local IndexedDB Listening History, and `pl-PL`/`en-US` localization.

## 4.0.0 — Desktop Reimagined
- Initial monolithic release.

### 5.2.0 runtime finding (verified via CDP on Spotify 1.3.14.3042)
- Root cause of "top bar cuts content": our `grid-template-areas` override dropped Spotify's `top-banner` row, so the `global-nav` row collapsed to 0px and the 64px nav overlapped panels (measured: nav y=8..72, panels y=16). Fixed by keeping the full native row set. After fix: nav y=0..64, panels start y=64.
- Startup crash (`Spicetify` getters throw while booting) left `window.__OBSIDIAN__` undefined; getters now guarded.
- Open: now-playing bar bottom = 1210 > viewport 1202 (8px overflow) still to investigate.
