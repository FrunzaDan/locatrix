# ADR-0062: Web app: feature folders and import boundaries enforced by ESLint

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0014 (the UI's folder layout).

## Context
- 69 components in one flat `components/` folder and 97 files in `utils/`; the four largest components had
  1,500–3,150 lines. Dependency rules were only written down, and four imports broke them.

## Decision
- Angular style-guide folders: `core/` (config, data, i18n, ids, stores, theme), `shared/` (analytics, charts, colour,
  export, indicators, live, map, ui, url, …), `features/<page>/`, `shell/` beside `app.ts`; `interfaces/` and
  `testing/` unchanged.
- Rules (ESLint `no-restricted-imports`, no new package): features → shared, core, interfaces; shared → core,
  interfaces; core → interfaces; shell → shared, core, interfaces; interfaces → nothing; a page never imports another.
- Placement: a file one page uses lives in its folder; one used by two or more pages lives in `shared/`; helpers core
  needs live in `core/`.
- `max-lines` 600 for TS (specs and generated files excepted), with a shrinking offender list (`NOT_YET_SPLIT`, now
  empty).
- Large pages split into feature-local `@Injectable()` services in the page's `providers`, pure helpers and child
  components, without behaviour changes; each such folder has a `README.md` mapping files to concerns.
- Live feeds are adapters keyed by `LiveLayerInfo.feed` (`shared/live/`); an unknown one is shown and warned once,
  never fetched.

## Consequences
- Violations fail `npm run lint`. XLIFF ids are custom (`@@area.id`), so moved templates kept their translations.
- As built (waves M3–M4, 2026-12-06): God's Eye 3,147 → 308 lines, correlation panel 2,422 → 227, choropleth map
  2,088 → 514, Explore 1,501 → 254; the move touched 643 files and 1,728 import specifiers with no other change.
