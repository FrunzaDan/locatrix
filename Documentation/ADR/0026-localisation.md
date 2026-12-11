# ADR-0026: Localisation: compile-time `$localize`, one build per language, data served once

**Status:** Accepted (owner, 2026-12-03: Angular `$localize`, one build per language, `en` source and `ro`, each
under its own path). Conventions: `ai_docs/i18n.md`.

## Context
Romanian needs translated texts, Romanian number and date formats, Romanian map labels and downloads that follow the
page. Constraints: static hosting, hundreds of MB of data that must not be duplicated per language, old links such as
`/gods-eye?place=…` must keep working. A runtime library (ngx-translate, Transloco) or runtime-loaded `$localize` cost
a request before first paint and lose build-time checks.

## Decision
- `$localize` compile-time (`@angular/localize`, MIT). `angular.json` `i18n`: `en` (subPath `en`), `ro` (subPath `ro`)
  with one XLIFF 2 file per area in `src/locale/`; ids custom and area-prefixed; `scripts/i18n-missing.mjs` reports gaps.
- **Layout** (`npm run build` = `ng build` + `scripts/finish-build.mjs`): `dist/.../browser/` holds `en/`, `ro/`, one
  `data/` and a root `index.html`. The app reads `../data` and `../basemap/`.
- **Root page**: sends `/` and old links to the last chosen language (`localStorage` `lx-language`), else the
  browser's, else English, keeping path, query and fragment.
- **A host must**: per language, answer `<lang>/index.html` for extension-less paths under `<lang>/`; serve `data/`
  and `basemap/` as files only (404 when missing, Range/206 for `.pmtiles`); answer the root `index.html` for other
  extension-less paths; redirect `/<lang>` to `/<lang>/`. nginx: `location /en/ { try_files $uri $uri/ /en/index.html; }`,
  `location /data/ { try_files $uri =404; }`, `location / { try_files $uri /index.html; }`. Cache by path.
- **Formats**: every number and date through `format.ts` with the build's locale. Downloads keep machine numbers and
  English column names; notes follow the page language.
- **Map labels** follow the build's language (ADR-0019).
- **Romanian**: formal, ș/ț with comma below; place names as published; a native speaker reviews before release.

## Consequences
+ No runtime translation cost; one copy of data and basemap whatever the number of languages; old links work.
+ A new language = a locale in angular.json, its `.xlf` files, a `LANGUAGES` entry.
− Two builds (about twice the build time); `ng serve` serves one language at a time.
