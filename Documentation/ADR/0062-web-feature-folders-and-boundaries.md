# ADR-0062: Web app: feature folders and import boundaries enforced by ESLint

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0014 (the UI's folder layout).

## Decision
- Angular style-guide folders: `core/` (config, data, i18n, ids, stores, theme), `shared/` (analytics, charts, colour,
  export, indicators, live, map, ui, url, …), `features/<page>/`, `shell/` beside `app.ts`; `interfaces/` and
  `testing/`.
- Rules (ESLint `no-restricted-imports`; violations fail `npm run lint`): features → shared, core, interfaces; shared →
  core, interfaces; core → interfaces; shell → shared, core, interfaces; interfaces → nothing; a page never imports
  another.
- Placement: a file one page uses lives in its folder; one used by two or more pages lives in `shared/`; helpers core
  needs live in `core/`.
- `max-lines` 600 for TS (specs and generated files excepted).
- Large pages split into feature-local `@Injectable()` services in the page's `providers`, pure helpers and child
  components; each such folder has a `README.md` mapping files to concerns.
- Live feeds are adapters keyed by `LiveLayerInfo.feed` (`shared/live/`); an unknown one is shown and warned once,
  never fetched.
