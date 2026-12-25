# ADR-0026: Localisation: compile-time `$localize`, one build per language, data served once

**Status:** Accepted (owner, 2026-12-03). Conventions: `ai_docs/web/i18n.md`.

## Decision
- `$localize` compile-time; one build per language under its own path (`en/`, `ro/`), one shared `data/` and
  `basemap/`, a root `index.html` that sends `/` and old links to the last chosen language, else
  `DEFAULT_LANGUAGE`, keeping path, query and fragment. That is Romanian since 2026-12-21 (owner); before, the
  browser's language, else English.
- **A host must**: per language, answer `<lang>/index.html` for extension-less paths under `<lang>/`; serve `data/`
  and `basemap/` as files only (404 when missing, Range/206 for `.pmtiles`); answer the root `index.html` for other
  extension-less paths; redirect `/<lang>` to `/<lang>/`. nginx: `location /en/ { try_files $uri $uri/ /en/index.html; }`,
  `location /data/ { try_files $uri =404; }`, `location / { try_files $uri /index.html; }`.
- Downloads keep machine numbers and English column names; notes follow the page language.
- A new language = a locale in angular.json, its `.xlf` files, a `LANGUAGES` entry.
