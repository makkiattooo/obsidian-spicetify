# Spicetify Marketplace readiness

Checked against the official wiki page "Publishing to Marketplace" (https://github.com/spicetify/marketplace/wiki/Publishing-to-Marketplace) on the release date.

## Requirements and status

| Requirement (from the wiki) | Status |
|---|---|
| Public GitHub repository | **Done**: https://github.com/makkiattooo/obsidian-spicetify |
| Repository topic `spicetify-themes` | Added after the assets were public |
| `manifest.json` in the root with theme keys `name`, `description`, `preview`, `usercss`, `schemes`, `readme` (all required); optional `include`, `branch`, `authors`, `tags` | **Done**. `manifest.json` uses only these keys (`scripts/verify.mjs` enforces it) |
| `preview`: image path relative to the repository root | **Done**: `docs/screenshots/desktop.png` (a screenshot of the running theme) |
| `usercss` / `schemes` | **Done**: `user.css`, `color.ini` (scheme `[Obsidian]`, all standard keys) |
| `include`: array of extension URLs ("GitHub RAW links will **not** work, use GitHub Pages URL") | **Done**: `https://makkiattooo.github.io/obsidian-spicetify/theme.js` (GitHub Pages, branch deployment, no workflows) |
| `authors` (optional; repository owner is used when absent) | `makkiattooo` |

## `theme.js` and `include`

Obsidian's behaviour (layout engine, Playback Center, cinematic mode…) lives in `theme.js`, which Spicetify injects when `inject_theme_js 1`. Marketplace can only fetch extra JavaScript through the manifest's `include` array of **absolute URLs**, and it states that GitHub raw links do not work. So, once the repository exists:

1. Enable GitHub Pages for the repository (branch `main`, folder `/`).
2. Add to `manifest.json`: `"include": ["https://<owner>.github.io/<repo>/theme.js"]`.
3. Confirm the URL serves `theme.js` with a JavaScript content type, then submit.

Without `include`, a Marketplace install would apply only the CSS and color scheme (no Playback Center, cinematic mode, layout engine, etc.), so do not submit before this is done and tested. The manifest in this repository now carries that URL. Re-run the steps above if the repository is renamed or moved.

## Fonts

The font is embedded in `user.css` (data URI), so a Marketplace install that downloads only `user.css`, `color.ini` and the `include` scripts still has Cascadia Code, with no external font request.

## Not done on purpose

The project has not been submitted to Marketplace and no pull request was made.

## Verified end-to-end (6.0.0-beta.1 and beta.2)

Tested in the real Spotify client, installing only through Marketplace: discovery by search, README and preview rendering, install, reload, hosted `theme.js` loaded from GitHub Pages, `user.css` and color scheme injected, Cascadia Code from the embedded font, uninstall (everything removed after reload), reinstall, and persistence across a Spotify restart.

**Prerequisite (not a bug):** Marketplace requires `current_theme = marketplace` in `config-xpui.ini`. With any other value (for example `Obsidian` after a manual install) the install button toggles but nothing is applied. This affects every Marketplace theme; the README documents the commands.

Marketplace lists repositories 100 per page sorted by stars, so a new repository with no stars appears after "Load more" or when searching for its name.

## Finding Obsidian in Marketplace (discoverability)

How Marketplace finds themes (Spicetify Marketplace source, `CustomApps/marketplace`, version as installed in beta.2 testing):

- It asks the GitHub search API for `topic:spicetify-themes` with `per_page=100`, and sorts by the **Sort by** option. The default is **stars**; the other options (newest, last updated, oldest, most stale, A–Z, Z–A) map to GitHub's `updated` sort.
- It loads **one page of 100 results** at a time. The search box only filters the cards that are already loaded, so a repository on a later page cannot be found by searching until **Load more** brings it in.
- The sort choice is remembered on the user's machine.

Measured on 18 Dec 2026 with the same query Marketplace sends (287 repositories carry the topic):

| Sort | Obsidian position | Visible on first page without Load more |
| --- | --- | --- |
| Stars (default) | not in the first 100 | No |
| Last updated | 1st | Yes |

Obsidian appears first only while it stays the most recently updated repository. Every push moves it up, and other theme updates push it down again.

**Workaround for users (no Load more needed):** open Marketplace → Themes, choose the sort option for last updated, then search "Obsidian". If the card is not there, press Load more once.

**Not possible from our side:** sorting by stars would need organic stars. We do not buy or solicit them. Repository topics stay as they are: `spicetify-themes` is the only topic and it is the one Marketplace uses.

**Upstream limitation (requires a Marketplace change):** search does not query GitHub; it only filters loaded cards. Upstream issue #1170 ("Extension not appearing … (topic tag is set)") was closed with the answer that the user should check "load more" or search. A fix would be a server-side or per-query search in Marketplace.

**Deep links:** Marketplace has no install link or per-theme route in the version tested (the only route is `/marketplace`). Users must open the card, so the README links to the repository and the release instead.
