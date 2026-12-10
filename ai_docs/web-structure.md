# Web structure (Angular)

## What it is

The Angular 22 SPA in `src/UI/` (standalone, zoneless, OnPush, strict templates, `lx-` prefix, SCSS) in feature
folders (ADR-0062, amending ADR-0014). It reads only the published artifacts.

## Key files / paths (`src/UI/src/app/`)

- `core/` (app-wide, no UI): `config/` (`APP_CONFIG`, content shapes, icons, languages, nav items), `data/`
  (`LocatrixDataSource` → `StaticDataSource`, `catalog-text`, `observation-parts`, `download-credits`, `indicator-kind`),
  `stores/` (`CatalogStore`, `ContentStore`, `GeographyStore`, `PlaceStore`, `FreshnessStore`, `NavStateService`,
  `valueOf()`, `category-tree`, `whats-new`), `theme/` (`ThemeService`, `palette`), `i18n/` (`locale`, `format`, `collation`, `text`).
- `shared/` (used by two or more pages): `ui/` (icon, view-state, source-chip, page-header, kpi-card, period-player,
  geo-value-table, …), `map/` (choropleth-map, map-legend, nearby-points, basemap, map helpers), `charts/` (line-chart, sparkline, …),
  `indicators/` (indicator-select, -description, traits, concepts, search), `analytics/` (`ObservationStore`,
  `ObservationIndex`, stats, insights, value views, bivariate), `colour/`, `export/`, `url/` (app links, embed and
  Explore URL state), `live/` (live layers).
- `features/<page>/`: about, admin, analytics (+ `compare/`, `correlation/`, `groups/`, `links/`), dashboard, datasets,
  embed, explore, gods-eye (+ `live/`, `scenes/`, `timetable/`, `dossier/`, `overlays/`), place, category; lazy routes in
  `app.routes.ts`. A page's private parts (children, page-provided services, pure helpers) live in its folder; a
  large page is split (ADR-0062 progress): services in its `providers`, inputs handed over with `connect()`; README.
- `shell/`: the root's frame (`lx-shell`, global search palette, shortcuts sheet, route progress, language switch).
- UX wave 3 shared parts: `shared/map/small-multiples/` (`lx-small-map`, SVG from GeoJSON, no MapLibre),
  `shared/place-preview/` (hover cards), `core/stores/page-tabs.service.ts` (a page's tabs for the palette).
  UX wave 4: `shared/ui/tab-bar/` (place and dataset tabs, swipe), `shared/ui/pin-place/` and
  `core/stores/my-places.service.ts` (pins in `localStorage` `locatrix.myPlaces`, max 12, nothing sent).
- `interfaces/`: artifact contract; `generated/artifacts.ts` comes from `schema/` (`npm run schema:types`, never
  edited), `contract.ts` checks the hand-written interfaces against it (ADR-0033). `testing/`: `FakeDataSource`
  (fictional country "XX"), fixtures. Specs sit beside their file.
- Rules (ESLint `no-restricted-imports`, `src/UI/eslint.config.js`): features → shared, core, interfaces; a page
  never imports another page or the shell; shell → shared, core, interfaces; shared → shared, core, interfaces;
  core → interfaces; interfaces → nothing; only specs import `testing/`. Code used by two pages goes to `shared/`.
- Catalog (ADR-0044): `catalog()` = core plus, off English, `catalog-texts/<lang>.json`; `catalogDetails()` once on
  first need (`CatalogStore.loadDetails()`, `datasetDetails(id)`, `overlayDetails(id)`; dataset page, About, God's
  Eye feature card). A file of another build is fetched once more with `?reload=`, then refused; schema ≠ 3 refused.
  `lx-indicator-description` loads its dataset's `catalog-descriptions/` file after first render
  (`CatalogStore.loadDescriptions`); specs use `testDetails()`.
- Observations per year (ADR-0009 amendments): `outline()` periods per level from the manifest's `coverage`;
  `years()`/`request()` load only the years shown (`sameYearsRequest` in a `computed`: a one-file dataset never
  reloads); `forPlace()` the dossier's latest years (`placeYears`); `index()` all years. `ObservationIndex.holds(p)`
  tells "not loaded" from "no value". Specs use `PerYearDataSource`.
- Levels: `CatalogStore.boundaryLevels()`, `levelName()`, `levelPlural()` (content, else catalog), `levelCount()` (ADR-0029).
- Country content (ADR-0063): `ContentStore` reads `content/<CC>.json` on start (dashboard, level plurals, coverage
  words, `byName()` collation) and only the build language's `content/<CC>.examples.<lang>.json` on `loadExamples()`
  (ADR-0065; plain strings). Headline indicators: `CatalogStore.featured()` = the content's KPIs then rankings (a v3
  catalog's `featured`); `catalog()` waits for the content a v4 catalog names. No dataset id or `'nuts3'` in the app: ESLint `NO_COUNTRY_IDS` refuses `'ro-…'` strings.
- Freshness (ADR-0034): `FreshnessStore` (`loadChangelog()`/`loadChecks()`), `whats-new.ts`; [web-views](web-views.md).

## How it works

- State: signals + `rxResource`/`linkedSignal` (ADR-0008). Query params bind to inputs (`withComponentInputBinding`).
- **Read resources with `valueOf(resource)`**: `resource.value()` throws in the error state; show `resource.error()`.
- UI kit: Angular Material + CDK (ADR-0010); never PrimeNG/PrimeIcons/PrimeUIX (commercial key). Buttons
  `matButton="filled|outlined"`/`matIconButton` + `<lx-icon matButtonIcon />`; `mat-select` with `[value]`/`(valueChange)`;
  indicator pickers are `lx-indicator-select` (`shared/indicators/indicator-search.ts`: folded, ranked name >
  dataset > category > unit/tags; recent 5; 60 rows then more on scroll/↓); `mat-table` + `MatSort`/`MatPaginator`.
- Icons: SVG paths in `core/config/icons.constants.ts` (Material Symbols, Apache-2.0). Charts: ngx-echarts, tree-shaken
  in `shared/charts/echarts-setup.ts` (ECharts 6). `lx-place-representation`: MPs, cdep.ro and senat.ro credited.
- Languages (ADR-0026, [i18n](i18n.md)): one build per language (`/en/`, `/ro/`), custom area ids, translations in
  `src/locale/<area>.ro.xlf` (by area, not by folder: a move keeps them); numbers/dates only via `core/i18n/format.ts`.
- Theme (D12, ADR-0040): `ThemeService` (system/light/dark, `lx-theme`; `data-theme` on `<html>` set before first
  paint; light while printing; `overrideWith` for the embed). Drawing code reads `COLOR_THEME`, colours from
  `core/theme/palette.ts`; CSS colours are `--lx-*` `light-dark()` tokens in `styles.scss`, never a hex.
- First download (`main`, 695 kB warning, 720 kB error): it holds the one copy of `@angular/core`/`forms`, so a lazy
  page using a feature `main` lacks (`afterRenderEffect`, `ngModel`) grows `main`; compare `--stats-json` inputs.
- Analytics defaults: axes and compare start from `CatalogStore.featured()`, then `rankedFirst` (`featuredFirst`).
