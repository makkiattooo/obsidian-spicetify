# Contributing to Obsidian

Thanks for helping with the public beta.

## Bug reports

Please include: Obsidian version (Settings → About), Spotify version, Spicetify version (`spicetify -v`), OS, steps to reproduce, expected vs. actual behaviour, and a screenshot if it is visual. The output of `await window.__OBSIDIAN__.diagnostics()` (Spotify DevTools console) is very helpful; it contains no credentials, but check it before posting.

## Development setup

Requirements: Node.js 20+ and npm.

```powershell
npm install
npm run check      # typecheck + tests + production build + release verification
npm run build:dev  # unminified theme.js for debugging
npm run dist       # production zip in dist/
```

Source is TypeScript in `src/` (bundled by esbuild into `theme.js`) and CSS in `styles/` (concatenated into `user.css`). Both generated files and `fonts/` are committed because Spicetify Marketplace installs from the repository directly: **run `npm run build` and commit the result with your change.**

To try a change in Spotify, copy `theme.js` and `user.css` to your Spicetify `Themes/Obsidian` folder and run `spicetify apply`. Spotify can be started with `--remote-debugging-port=9222` to drive and inspect it over the Chrome DevTools Protocol.

## Guidelines

- Keep changes focused; do not reformat unrelated code.
- No telemetry, no new network hosts, no external CDNs (the allowed-host list is enforced by `scripts/verify.mjs`).
- Render text with `textContent`/the `h()` helper, never `innerHTML`.
- Every listener, observer and timer must be owned by a `Scope` so it is released on dispose.
- Add or update tests in `tests/` for logic changes, and verify visual changes in the running application; say what you verified in the PR.
- Keep English and Polish translations in sync (`tests/unit/i18n-color-format.test.ts` checks key parity).
