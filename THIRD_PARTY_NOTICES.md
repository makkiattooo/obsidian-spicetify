# Third-Party Notices

Obsidian incorporates or builds with the following open-source projects:

## Material Symbols Rounded (`@material-symbols/svg-400`)
- **Author**: Google LLC (packaged by `@material-symbols/svg-400`)
- **License**: Apache License 2.0
- **Usage**: 93 Rounded iconography glyphs (`FILL 0` and `FILL 1`, weight 400, grade 0, optical size 24) are extracted at build time into `src/icons/generated.ts` and bundled locally into `theme.js`. No external CDN is used at runtime.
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
- **Author**: Microsoft Corporation (Copyright (c) 2019 - Present, with Reserved Font Name Cascadia Code)
- **License**: SIL Open Font License 1.1 (`fonts/OFL.txt`)
- **Source**: official release v2407.24, https://github.com/microsoft/cascadia-code (`woff2/CascadiaCode.woff2`, SHA-256 `3ec1f7e7250c055d35504a1500e8a9ba12b26f25214a86da6537e28abc60dccc`)
- **Usage**: the unmodified variable WOFF2 is embedded byte-for-byte in `user.css` and also shipped in `fonts/`. See `fonts/README.md` for the redistribution analysis.
