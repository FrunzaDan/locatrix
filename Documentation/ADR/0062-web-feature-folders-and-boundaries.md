# ADR-0062: Web app: feature folders and import boundaries enforced by ESLint

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0014 (the UI's folder layout).

## Context
- 69 components in one flat `components/` folder and 97 files in one flat `utils/`; God's Eye's 12 private parts sit
  next to shared UI. The four largest components have 1,500–3,150 lines.
- The dependency rules (components → services/utils/interfaces/constants; utils → interfaces) were only written down;
  four imports broke them (a service importing component types, a util importing a service, constants importing utils).
- Live layers assume earthquakes (one feed parser, its words in God's Eye).

## Options
1. Keep the sibling layout, add subfolders. 2. **Angular style guide feature folders: `core/` (data access, stores,
   config, theme, i18n), `shared/` (ui, map, charts, indicators, analytics, format, colour, export, live),
   `features/<page>/`; `interfaces/` and `testing/` unchanged; boundaries in ESLint.**

## Decision
- Option 2. Rules: features → shared, core, interfaces; shared → core/config, interfaces; core → interfaces;
  interfaces → nothing; a feature never imports another. Enforced with ESLint `no-restricted-imports` (built in, no new
  package). Phase 0 (2026-12-06) added zones for today's folders and fixed two violations; the last two
  (`timetable-clock.service` → component types) are disabled inline until the map's types move.
- `max-lines` 600 for TS (specs and generated files excepted), with a shrinking list of today's offenders.
- Large components split into feature-local services and children without behaviour changes; live feeds become
  adapters keyed by `LiveLayerInfo.kind`.
- The moves happen in one step by one agent (wave 2) after the splits, so no two agents move and edit the same files.

## Consequences
- A page's code is in one folder; shared code has one home per concern; violations fail `npm run lint`.
- XLIFF ids are custom (`@@area.id`), so moved templates keep their translations; `angular.json` area files unchanged.

## Progress (wave M3, 2026-12-06): the large components split
- Pattern: a large page splits into feature-local `@Injectable()` services listed in its `providers` (one instance per
  page), pure helper modules, and child components that inject those services. The page keeps its inputs, its template
  names and its effects (in their original order) and hands its inputs to a state service with `connect()`/`bind()`
  first in its constructor. Each folder has a `README.md` mapping files to concerns; services inject only those listed
  before them, so there are no cycles.
- God's Eye 3,147 → 308 lines (19 services, the overlay list as a child); correlation panel 2,422 → 227 (7 services,
  9 children); choropleth map 2,088 → 514 (15 plain modules the component creates, no injection); Explore 1,501 → 254;
  groups panel 1,155 → 424; place page 914 → 591; compare panel 881 → 587; dashboard 785 → 537; `utils/util.spec.ts`
  split per util. No text, id, URL or look changed.
- `NOT_YET_SPLIT` holds only `environments/correlation-templates.ts`, which leaves the app in contract v4 (ADR-0063).

## Amendment (wave M4, 2026-12-06): the move as made
- Moved by a script (643 files, 1,728 import specifiers, no other content change): `core/` (config, data, i18n,
  stores, theme), `shared/` (analytics, charts, colour, export, indicators, live, map, ui, url), `features/` (about,
  admin, analytics, dashboard, datasets, embed, explore, gods-eye, place), and `shell/` beside `app.ts`.
- Rules as enforced (ESLint `no-restricted-imports`, relative-path patterns): features → shared, core, interfaces;
  shared → core, interfaces (widened from core/config: 99 imports in 53 shared files need the stores, palette, locale
  and format); core → interfaces; shell → shared, core, interfaces; one page never imports another.
- Placement: a file one page uses lives in that page's folder; one used by two or more pages, and generic charts and map
  parts, lives in `shared/`; helpers core code needs live in `core/` (palette in `core/theme`, format and locale in
  `core/i18n`). `ObservationStore` sits in `shared/analytics/` because it needs the value view's `ViewNeed` type.
  The shell is the root's frame, not a page and not core (it uses shared UI). Two specs that test across layers sit in
  the higher layer (`shared/export/download-credits.spec.ts`, `features/dashboard/category-tree.spec.ts`).
- Live feeds are adapters keyed by `LiveLayerInfo.kind` (`shared/live/`, a const map; USGS earthquakes first). An
  unknown kind is shown in the panel and warned once in the console, never fetched or drawn.
- The phase-0 inline disables are gone. `angular.json` was unchanged: translation areas are named, not foldered.
