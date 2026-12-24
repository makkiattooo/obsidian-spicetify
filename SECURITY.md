# Security Policy

Obsidian runs inside the Spotify Desktop renderer through Spicetify, with the same privileges as other Spicetify themes and extensions. It never reads or transmits Spotify credentials or tokens, collects no telemetry and sends listening history nowhere.

## Reporting a vulnerability

Please **do not** open a public issue for a security problem. Use GitHub's private vulnerability reporting ("Security" tab → "Report a vulnerability") on this repository. If that is unavailable, open an issue asking for a private contact channel without including details. This is a volunteer-maintained project: expect a first response within about a week.

## Scope

In scope: unsafe HTML/script injection through track metadata, imported settings or history files; unsafe handling of user-provided font links; leaking of credentials or listening data; anything that makes Obsidian load code from an unexpected host.

Out of scope: vulnerabilities in Spotify, Spicetify or other extensions.

## Hardening already in place

- All dynamic text is rendered with `textContent`/DOM construction; no `innerHTML`, `eval` or `new Function`.
- Imported configuration and presets are validated and clamped (`validateConfig`); font links are accepted only for `fonts.google.com` / `fonts.googleapis.com` and re-validated before use.
- `npm run verify` fails the release if `theme.js` references any host outside the audited allow-list.
