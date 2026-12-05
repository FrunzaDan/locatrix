# Web structure (Angular)

## What it is

The Angular 22 SPA in `src/UI/` (standalone, zoneless, OnPush, strict templates, `lx-` prefix, SCSS), laid out
like the sibling repos' UIs (ADR-0014). It reads only the published artifacts.

## Key files / paths (`src/UI/src/app/`)

- `components/<name>/<name>.component.{ts,html,scss}`: pages (dashboard, explore, gods-eye, dataset-list,
  dataset-detail, analytics, admin; lazy routes in `app.routes.ts`), their panels, shared UI (choropleth-map,
  charts/*, kpi-card, icon, view-state, …) and `shell`.
- Catalog (ADR-0044): `catalog()` = core plus, off English, `catalog-texts/<lang>.json`; `catalogDetails()` = details
  plus details texts, once, on first need (`CatalogStore.loadDetails()`, `detailsResource`, `datasetDetails(id)`,
  `overlayDetails(id)`; readers: dataset page, About, the God's Eye feature card). A file of another build is fetched
  once more with `?reload=`, then refused; schema version ≠ 3 refused. Indicator descriptions:
  `lx-indicator-description` loads its dataset's `catalog-descriptions/` file after first render (`LocatrixDataSource.descriptions(id)`,
  `CatalogStore.loadDescriptions`/`descriptionsState`); pages that asked for the details (dataset page, About) read them there (`detailsRequested`). `localiseCatalog`/`localiseDetails`; specs use `testDetails()`.
- `services/`: `LocatrixDataSource` (abstract) → `StaticDataSource`; signal stores `CatalogStore`, `GeographyStore`, `ObservationStore`. Datasets published per year
  (ADR-0009 amendments): `outline()` lists periods per level from the manifest's `coverage`, `years()`/`request()`
  load only the years shown (`yearsRequest` + `sameYearsRequest` in a `computed` so a one-file dataset never reloads),
  `forPlace()` the dossier's latest years in one go (`placeYears` from the manifest's `earlier`), `index()` all years (time series only). `ObservationIndex.holds(period)`
  tells "not loaded" from "no value". `utils/dataset-outline`, `utils/observation-parts`; specs use `PerYearDataSource`.
- `interfaces/`: artifact contract; `generated/artifacts.ts` comes from `schema/` (`npm run schema:types`, never edited)
  and `contract.ts` checks the hand-written interfaces against it at compile time; value unions are re-exported from it
  (ADR-0033). `constants/`: `APP_CONFIG`, nav items, icon paths.
- Levels and their words: `CatalogStore.boundaryLevels()` (coarse first), `levelName()` (catalog), `levelPlural()`
  (`APP_CONFIG.countryContent.levelPlurals`, else the name), counts via `levelCount()` (catalog `counts`, ADR-0029;
  "1 county", not "1 counties"). Dashboard features: `countryContent.dashboard`; correlation examples: `countryContent.correlationTemplates` (a loader: lazy chunk). Romania's
  values: `environments/country-content.ts`. Never `'nuts3'`/`'lau'`, "county" or "municipality" in components.
- Freshness (ADR-0034 amendment): `FreshnessStore` (changelog and build report, fetched on `loadChangelog()`/`loadChecks()`),
  `utils/whats-new.ts` (`versionDate`, `lastChecks`, `recentChanges`). Dataset list/page: "Last changed" (version date,
  `formatUtcDate`) and "Last checked" (only with a `freshness` check); dashboard "Recently changed" (changelog, else version dates); the wave 11 dashboard: [web-views](web-views.md).
- `utils/`: pure, unit-tested: analytics (`ObservationIndex`, stats, insights, `placeProfile`, bivariate), format, palette, export, `valueOf()`.
- `testing/FakeDataSource`: fictional country "XX" for specs.
- Rules: components → services/utils/interfaces/constants; utils → interfaces; interfaces → nothing. Pages never
  import each other; shared components take inputs and inject no services (exceptions: `lx-indicator-description`,
  `lx-indicator-select` read `CatalogStore`).


## How it works

- State: signals + `rxResource`/`linkedSignal` (ADR-0008). Query params bind to inputs (`withComponentInputBinding`).
- **Read resources with `valueOf(resource)`**: `resource.value()` throws in the error state; show `resource.error()`.
- UI kit: Angular Material + CDK (ADR-0010); never PrimeNG/PrimeIcons/PrimeUIX (commercial key). Buttons
  `matButton="filled|outlined"`/`matIconButton` + `<lx-icon matButtonIcon />`; `mat-select` with `[value]`/`(valueChange)`;
  indicator pickers are `lx-indicator-select` (autocomplete; `utils/indicator-search.ts`: folded, ranked name > dataset >
  category > unit/tags; recent 5 in `lx-recent-indicators`; 60 rows then more on scroll/↓; `noneLabel`/`noneValue`);
  `mat-table` + `MatSort`/`MatPaginator` wired in effects. Theme and tokens: `src/styles.scss`.
- Icons: inline SVG paths in `constants/icons.constants.ts` (Material Symbols, Apache-2.0, viewBox `0 -960 960 960`).
- `lx-place-representation` (wave 15 M, area `representation`): the deputies' card on county pages and, as the county's,
  on UAT pages (`LocatrixDataSource.representation(country)`, `utils/representation.ts`), with cdep.ro credited and linked.
- Charts: ngx-echarts, tree-shaken in `components/charts/echarts-setup.ts`; ECharts 6 uses `outerBoundsMode`.
- Languages (ADR-0026, [i18n](i18n.md)): one build per language (`/en/`, `/ro/`), texts marked with `i18n`/`$localize`
  and custom area ids, translations in `src/locale/<area>.ro.xlf`; numbers/dates only via `utils/format.ts`
  (`formatLocale()`); the shell's switch keeps route and query; data read from `../data`, shared by the builds.
- Restart `ng serve` after editing `angular.json`.
- Theme (D12, ADR-0040): `ThemeService` (system/light/dark in `localStorage` `lx-theme`; `data-theme` on `<html>`, set
  by `index.html` before first paint; light while printing; `overrideWith` for the embed's `theme=`); the switch is in
  the shell (area `theme`). Drawing code reads `COLOR_THEME`. CSS colours are `--lx-*` `light-dark()` tokens in
  `styles.scss`: never a hex in component SCSS.
- Analytics defaults (wave 16 X): the axes and the compare indicator start from the catalog's `countries[].featured`
  (KPIs, then rankings) when ranked and observed, then `rankedFirst` (`utils/indicator-groups.ts` `featuredFirst`).
