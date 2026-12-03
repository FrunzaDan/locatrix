# ADR-0026: Localisation: compile-time `$localize`, one build per language, data served once

**Status:** Accepted (owner decision 2026-12-03: Angular `$localize`, one build per language, `en` source and `ro`,
each under its own path; the defaults of `Documentation/Roadmap/agent-plan-2026-12-03c.md` apply). Foundation by agent T;
the pages are marked by agents U, V, W and the catalog texts come from the pipeline (agent X).

## Context
The app is for Romania first and all its texts were English. Romanian needs translated texts, Romanian number and
date formats (1.721.784, decimal comma), map labels in Romanian (ADR-0019) and downloads whose notes follow the page.
Constraints: static hosting (ADR-0001), 314 MB of published data that must not be duplicated per language, shared
links such as `/gods-eye?place=…` and `/explore?level=lau` that must keep working, WCAG 2.2 AA (ADR-0024).

## Options
1. **Runtime translation library** (ngx-translate, Transloco): one build, JSON loaded at start, switch without reload.
   Every text becomes a pipe/directive call at run time, a translation request before the first paint, missing keys
   only found at run time, and one more dependency to keep current.
2. **Angular `$localize`, compile-time** (chosen): texts marked in templates (`i18n`) and code (`$localize`), extracted
   by the CLI, inlined into one build per language. No run-time cost or request; missing translations reported by the
   build (warning now, error once every area is translated); `@angular/localize` 22.3.2 (MIT) matches Angular.
   Switching language loads the other build (a full page load), which suits a static site.
3. `$localize` with run-time loading of translations: one build, but `loadTranslations` before bootstrap, a request
   before the first paint and no build-time check.

## Decision
- Option 2. `angular.json` `i18n`: source `en` (subPath `en`), `ro` (subPath `ro`) with a **list** of XLIFF 2 files in
  `src/locale/`, one per area (`core`, `maps`, `places`, `data`), so parallel work never conflicts in one file;
  duplicate ids are a build error, ids are custom and prefixed with the area. XLIFF 2 rather than JSON: it keeps the
  description (context for the translator and reviewer) and the source locations (`scripts/i18n-missing.mjs` reports
  what is missing per source folder), and translation tools read it. Conventions: `ai_docs/i18n.md`.
- **Layout** (`npm run build` = `ng build` + `scripts/finish-build.mjs`): `dist/locatrix-web/browser/` holds `en/`,
  `ro/` (each a complete app with base href `/en/`, `/ro/`, its own `index.html` with `<html lang>`), **one** `data/`
  and a root `index.html`. `public/data` is excluded from the Angular assets and cloned once by the script (instant on
  APFS, a copy elsewhere); the script fails if a language folder ever holds `data/`. Small static files (favicon, the
  MapLibre worker) stay per language. The app reads `../data` (`environment.ts`), which is `<app root>/data/` from
  both languages without assuming the domain root; the basemap is `../basemap/` (ADR-0019 "next to the app").
- **Root page and old links**: the root `index.html` sends `/` to the language chosen last (localStorage
  `lx-language`, written by the switch), else the browser's first supported language (`ro*` → ro), else English,
  keeping path, query and fragment: `/gods-eye?place=X` → `/<lang>/gods-eye?place=X`. Languages come from
  angular.json, the app root from the built base href. A folder name that reaches it (host without per-language
  fallback) goes to that language's start page instead of looping.
- **A host must**: serve `<lang>/…` files, and for a path under `<lang>/` without a file and without an extension
  answer `<lang>/index.html` (each language's SPA fallback); serve `data/` (and `basemap/`, ADR-0019) as files only
  (404 when missing, Range/206 for `.pmtiles`); answer the root `index.html` for every other path without an
  extension (old links); redirect `/<lang>` to `/<lang>/`. nginx: `location /en/ { try_files $uri $uri/ /en/index.html; }`
  per language, `location /data/ { try_files $uri =404; }`, `location / { try_files $uri /index.html; }`. Hashed
  bundle names repeat across languages, so cache by path, never by file name alone. `e2e/static-server.mjs` and
  `npm run serve:dist` behave this way.
- **Switch**: a link in the top bar to the same route and query in the other language (`utils/language-url.ts`; the
  address taken at click time), named in that language with `lang`/`hreflang`, keyboard reachable, kept on narrow
  screens (the country chip and the catalog link's text give way). A full page load; the choice is saved.
- **Formats**: every on-screen number, date and percentage goes through `utils/format.ts` with `formatLocale()` (the
  build's `$localize.locale`, the same source as Angular's `LOCALE_ID`; English keeps the British conventions it had).
  Chart axes, the paginator and the slider use it too. Downloads keep machine numbers and English CSV column / JSON
  member names (stable for scripts); the `#` note rows, the JSON `disclaimer`/`computed` notes and the boundary titles
  follow the page language.
- **Map labels**: the self-hosted basemap labels in the build's language (`BasemapService` passes `LOCALE_ID` to
  `@protomaps/basemaps` `lang`; `labelLanguage` in the config can pin one); the archive already has `name:ro`. The
  OpenFreeMap fallback keeps its own labels.
- **Dev**: `ng serve` (English, `/en/` on 4210, data served from `public/` without copying), `npm run start:ro`
  (`/ro/` on 4212), `./run.sh --lang ro|all`; each proxies `/basemap` and the other language's folder.
- **The Romanian**: written by the agents in formal Romanian with ș/ț (comma below), never ş/ţ; texts from data
  (place names) stay as published. A native speaker reviews it before release (plan default); translations of catalog
  texts stay recognisable as ours in the pipeline configuration (agent X).

## Consequences
+ No run-time translation cost; untranslated text is a build warning (an error once U, V, W are merged).
+ One copy of the data and of the basemap, whatever the number of languages; old links keep working.
+ Adding a language: a locale in angular.json, its `<area>.<lang>.xlf` files, a `LANGUAGES` entry.
− Two builds: `ng build` takes about twice as long; `dist` holds two ~3.5 MB app folders.
− `ng serve` serves one language at a time; the switch works in development only with both servers running.
− `index.html`'s `<title>`/description stay English until the router sets the page title.
