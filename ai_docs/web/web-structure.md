# Web structure (Angular)

Read when: you add or move a component, store or page, or use the UI kit.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

The Angular 22 SPA in `src/UI/` (standalone, zoneless, OnPush, strict templates, `lx-` prefix, SCSS) in feature
folders (ADR-0062). It reads only the published artifacts.

## Key files / paths (`src/UI/src/app/`)

- `core/` (app-wide, no UI): `config/` (`APP_CONFIG`, nav, icons), `data/` (`LocatrixDataSource` → `StaticDataSource`,
  `catalog-text`, `download-credits`, `indicator-kind`), `stores/` (`CatalogStore`, `ContentStore`, `GeographyStore`,
  `PlaceStore`, `FreshnessStore`, `valueOf()`, My places, saved views), `theme/` (`palette.ts`), `i18n/` (`format.ts`).
- `shared/` (used by two or more pages): `ui/`, `map/`, `charts/`, `indicators/` (traits, concepts, search),
  `analytics/` (`ObservationStore`, `ObservationIndex`, stats, value views), `geography/` (`PlaceNames`: name a place
  with it, [web-analytics](web-analytics.md)), `colour/`, `export/`, `url/`, `live/`.
- `features/<page>/`: one folder per lazy route (`app.routes.ts`); a page's private parts live in its folder; large
  pages split into page-provided services with a README (ADR-0062). `shell/`: frame, search palette, language switch;
  `shell/sidebar/` (`lx-sidebar`). A component nearing the 6 kB `anyComponentStyle` budget gets child components, not a
  higher budget. Form-field defaults (`FORM_FIELD_DEFAULTS`) and ECharts (`ECHARTS_PROVIDER`) are provided per component, not
  in `app.config.ts`, so they stay out of the initial bundle; `core/config/lazy-providers.spec.ts` checks it.
- `interfaces/`: contract; `generated/artifacts.ts` from `schema/` ([artifact-contract](../pipeline/artifact-contract.md)).
  `testing/`: `FakeDataSource` (fictional country "XX"), fixtures. Specs sit beside their file. A page spec that
  steps a timeout uses `fakeTimeoutsOnly()`, never bare `toFake: ['setTimeout']`: jsdom 31.1+ runs frames on
  `setTimeout`, so change detection would stall and `whenStable()` never settle.
- Import rules (ESLint `no-restricted-imports`): features → shared, core, interfaces; a page never imports another
  page or the shell; shared → shared, core, interfaces; core → interfaces; only specs import `testing/`.
  `NO_COUNTRY_IDS` refuses `'ro-…'` strings; never `'nuts3'`/`'lau'` in the app.

## How it works

- State: signals + `rxResource`/`linkedSignal` (ADR-0008); query params bind to inputs. **Read resources with
  `valueOf(resource)`**: `resource.value()` throws in the error state.
- A repeated query parameter is read as its first value (`core/config/single-value-url-serializer.ts`), so every query input is a text.
- Catalog (ADR-0044): `catalog()` = core + `catalog-texts/<lang>.json`; `catalogDetails()` and per-dataset
  descriptions load on first need. A file of another build is refetched once with `?reload=`, then refused.
- Observations per year (ADR-0009): `years()`/`request()` load only the years shown; `forPlace()` the dossier's;
  `ObservationIndex.holds(p)` tells "not loaded" from "no value". Specs use `PerYearDataSource`. Files hold one series
  per indicator and period; only `core/data/observation-table.ts` decodes them (`rows` is built at each read, never kept).
- Levels: `CatalogStore.boundaryLevels()`, `levelName()`, `levelPlural()`. Country content (ADR-0063, ADR-0065):
  `ContentStore` reads `content/<CC>.json`, examples per language on `loadExamples()`; `CatalogStore.featured()`.
- UI kit: Angular Material + CDK (ADR-0010); never PrimeNG (commercial key). Charts: ngx-echarts tree-shaken in
  `shared/charts/echarts-setup.ts`. Empty states: `lx-view-state` with a `reason` and a text that ends with the next step.
- Icons (ADR-0082): Material Symbols paths in `core/config/icons.constants.ts` (shell, `core/`, `shared/ui`; first download) and
  `icons-more.constants.ts` (the rest; lazy routes use `withIcons()`); add one with `npm run icons:add -- <name>`. Which one:
  `shared/indicators/thing-icons.ts` (layers), `topic-icons.ts` (indicators: words of its id, else its dataset's, else the
  category). Check with `npm run icons:report` and in the gallery (`/admin#icons`, `features/admin/icon-gallery/`: reads the
  tables and the catalog; only a new marker state or legend is added by hand).
- Theme (ADR-0040): `ThemeService`; CSS colours are `--lx-*` `light-dark()` tokens, drawing code reads `COLOR_THEME`;
  hex values only in `core/theme/palette.ts` ([web-colour-a11y](web-colour-a11y.md)). Languages: [i18n](i18n.md).
- Design scale (ADR-0095): only `--lx-fs-*`, `--lx-radius*`, `--lx-shadow-*` tokens, no `h2` size; paddings, margins and gaps from one row of px
  steps, layout changes at 600, 760, 960 and 1200 px (`design-scale.spec.ts` holds both and names the exceptions). The brand gradient is the logo's only.
- Page header (`lx-page-header`): eyebrow with the page's nav icon, title, subtitle; what acts on the whole view (save, copy, download) is
  projected into it, never a row above the map or chart. A breadcrumb stands before it.
  A map's legend has its own column (`floatingLegend`: God's Eye only). Ranges: `core/i18n/range-text.ts`.
- Layout (ADR-0081): the shell column is `minmax(0, 1fr)`; `.content` has `overflow-x: clip` and `position: relative`
  as a safety net only: `e2e/layout-overflow.spec.ts` (`@smoke`, en, 1440/1024/390) ignores it and fails on anything
  past the column's edge outside a scroll box. `lx-value-flag` wraps between words; compact `lx-source-chip` is `max-width: 100%`;
  a hidden `<table>` goes inside a `.lx-visually-hidden` div (tables ignore the 1 px width). An icon-only
  `matIconButton` holds a bare `lx-icon` (no `matButtonIcon`): `styles.scss` centres it; an empty host that is a
  flex item hides itself (`:host:empty`), or it adds a second gap.
  A box that scrolls sideways (table wrappers) carries `lxScrollHint` (`shared/ui/scroll-hint/`): it fades at an edge
  with more past it. `lx-tab-bar` takes a second line above 960 px instead of scrolling.
  A `mat-tab-group` whose labels page carries `lxTabInView`, or a far tab opened by a link stays under the arrow.
- Lists never squeeze a name: `lx-bar-list` puts row flags on their own line and says flags common to all rows once
  ("All values:", `sharedFlags`); place names wrap to two lines with a `title`, never a one-line ellipsis.
  `lx-sparkline [fluid]` draws at the element's width; the composition key drops the shared title (`legendLabels`).
- First download (`main`, 695 kB warning): a lazy page using an Angular feature `main` lacks grows `main`; compare
  `--stats-json`. Never import `@angular/material/core` in `app.config.ts`. `lx-place-picker`: find one place by name.
