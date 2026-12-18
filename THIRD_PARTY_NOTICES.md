# Third-Party Notices

Obsidian 5.0.0 incorporates or builds with the following open-source projects:

## Material Symbols Rounded (`@material-symbols/svg-400`)
- **Author**: Google LLC (packaged by `@material-symbols/svg-400`)
- **License**: Apache License 2.0
- **Usage**: 85 Rounded iconography glyphs (`FILL 0` and `FILL 1`, weight 400, grade 0, optical size 24) are extracted at build time into `src/icons/generated.ts` and bundled locally into `theme.js`. No external CDN is used at runtime.
- **License URL**: https://www.apache.org/licenses/LICENSE-2.0

## esbuild
- **Author**: Evan Wallace
- **License**: MIT License
- **Usage**: Build-time TypeScript bundler (`devDependency` only; not shipped in runtime bundle).

## TypeScript
- **Author**: Microsoft Corporation
- **License**: Apache License 2.0
- **Usage**: Build-time static type checking (`devDependency` only; not shipped in runtime bundle).

## Cascadia Code (bundled font)

`fonts/cascadia-code-*.woff2` — Cascadia Code, Copyright (c) Microsoft Corporation, licensed under the SIL Open Font License 1.1 (`fonts/OFL-Cascadia-Code.txt`). Obtained from the `@fontsource/cascadia-code` 5.3.1 npm package (latin and latin-ext subsets, weights 400 and 700) and embedded into `user.css` as data URIs at build time.
