# Angular Frontend

## What it is

The Angular 22 SPA in `src/UI/` (standalone, zoneless, OnPush, strict templates, `lx-` prefix, SCSS), laid out
like the sibling repos' UIs (ADR-0014). It reads only the published artifacts.

## Key files / paths (`src/UI/src/app/`)

- `components/<name>/<name>.component.{ts,html,scss}`: pages (dashboard, explore, gods-eye, dataset-list,
  dataset-detail, analytics, admin; lazy routes in `app.routes.ts`), their panels, shared UI (choropleth-map,
  charts/*, kpi-card, icon, view-state, …) and `shell`.
- `services/`: `LocatrixDataSource` (abstract) → `StaticDataSource`; signal stores `CatalogStore`, `GeographyStore`, `ObservationStore`. Datasets published per year
  (ADR-0009 amendments): `outline()` lists periods per level from the manifest's `coverage`, `years()`/`request()`
  load only the years shown (`yearsRequest` + `sameYearsRequest` in a `computed` so a one-file dataset never reloads),
  `forPlace()` the dossier's latest years in one go (`placeYears` from the manifest's `earlier`), `index()` all years (time series only). `ObservationIndex.holds(period)`
  tells "not loaded" from "no value". `utils/dataset-outline`, `utils/observation-parts`; specs use `PerYearDataSource`.
- `interfaces/`: artifact contract (mirrors `Locatrix.Domain`). `constants/`: `APP_CONFIG`, nav items, icon paths.
- `utils/`: pure, unit-tested: analytics (`ObservationIndex`, stats, insights, `placeProfile`, bivariate), format, palette, export, `valueOf()`.
- `testing/FakeDataSource`: fictional country "XX" for specs.
- Rules: components → services/utils/interfaces/constants; utils → interfaces; interfaces → nothing. Pages never
  import each other; shared components take inputs and inject no services.

## How it works

- State: signals + `rxResource`/`linkedSignal` (ADR-0008). Query params bind to inputs (`withComponentInputBinding`).
- **Read resources with `valueOf(resource)`**: `resource.value()` throws in the error state; show `resource.error()`.
- UI kit: Angular Material + CDK (ADR-0010); never PrimeNG/PrimeIcons/PrimeUIX (commercial key). Buttons
  `matButton="filled|outlined"`/`matIconButton` + `<lx-icon matButtonIcon />`; `mat-select` with `[value]`/`(valueChange)`;
  `mat-table` + `MatSort`/`MatPaginator` wired in effects. Theme and tokens: `src/styles.scss`.
- Icons: inline SVG paths in `constants/icons.constants.ts` (Material Symbols, Apache-2.0, viewBox `0 -960 960 960`).
- Map (`lx-choropleth-map`, MapLibre 6): worker from `vendor/maplibre/` (`setWorkerUrl`), feature-state recolouring,
  a notice without WebGL2. Levels from `levels[].hasBoundaries`; never hard-code `'nuts3'`/`'lau'`.
- God's Eye (`components/gods-eye`): coarse level filled below `DETAIL_ZOOM` (8), fine above (fetched on first
  need); search via `fold()` (`utils/text.ts`); all state in query params (`map-url-state.ts`), rewritten only
  once data loaded; basemaps from `APP_CONFIG.basemaps`; boundary attribution from `boundarySources`.
- Basemap (ADR-0019): `APP_CONFIG.basemaps[].sources` in order (`pmtiles` self-hosted folder `baseUrl`, then a `style`
  URL); `BasemapService.styleOf()` checks each once and the page passes `[basemapStyle]` (null = boundaries only) to the
  map. Style from `@protomaps/basemaps` in `utils/basemap-style.ts` (3D buildings, credits). Host change = `baseUrl`.
- Analytics URL (`utils/analytics-url-state.ts`): `?tab=compare|correlation&indicator=<ds>/<ind>&places=<id>,…` (≤ 6;
  `places=` = none) `&x=&xperiod=&y=&yperiod=`. The page owns the URL (`replaceUrl`); each panel resolves its params and
  reports `{state, notices, query}` (a report for older params is ignored). Bad values fall back with a dismissible notice.
- Bad-link notice (`lx-link-notice`, "Parts of this link could not be used.") on Analytics, Explore and God's Eye: each
  page says in words which parameter it could not use and what it shows instead. Explore derives it from its params;
  God's Eye judges the opening link once (`checkLink()`), when `ready()`, before it rewrites the URL.
- Tiled overlays (`info.tiles`, ADR-0016): drawn from `pmtiles://` (protocol registered with the worker), GeoJSON never
  fetched; `MapFeatureLayer.data` is a collection or `{url, layer}`; tile errors → `featureLayerFailed` → "could not be loaded".
- `style.ordered` (ADR-0022, the population grid): ordered classes on `SEQUENTIAL_ORANGE` (neutral, no icon) and
  `MapFeatureLayer.solid` (75 % opacity, no outlines, no fill antialiasing, so adjacent cells show no seams).
- Tiled boundaries (`country.boundaryTiles[level]`, ADR-0016 amendment; UATs today): the map's `boundaries` / `MapOverlay`
  take a collection or `{url, layer, ids}` (`isTiled`); feature-state uses `sourceLayer`. Places are framed from
  `bounds-<level>.json` (`GeographyStore.bounds`), never from tile geometry; `boundaryTilesFailed` → GeoJSON fallback;
  Explore's export fetches the GeoJSON on click.
- Overlays: `catalog.overlays` toggles (`?overlays=`, fetched on use), points clickable (`?feature=`), polygons
  hover-only; `utils/overlay-format.ts`; bivariate `?compare=`; "Colour by" `?measures=<overlay>:<prop>`. A property
  with `bands` uses `STATUS` colours + icon + label (`utils/value-bands.ts`), else quantiles on `SEQUENTIAL_ORANGE`.
  The card drops a property `group` with no value for the feature (`cardProperties`; ADR-0013 amendment).
- Own licence (ADR-0018): `mapAttribution()` (`utils/attribution.ts`) adds the linked "© OpenStreetMap contributors" and
  licence to the map attribution for a dataset/overlay with `licence`; overlays offer "Download the data (GeoJSON)".
- Source flags (ADR-0009 amendment): `ObservationIndex.flag()`, `utils/flags.ts` (`valueFlag`, `flagLookup`, legend) and
  `lx-value-flag` (word + code on hover, neutral colours) in tables, map tooltips (`flagOf`), dossier, entity panel, CSVs.
- Charts: ngx-echarts, tree-shaken in `components/charts/echarts-setup.ts`; ECharts 6 uses `outerBoundsMode`.

## Gotchas / conventions

- Colour: categorical slots in fixed order (≤ 6), colour follows the entity, icon + label for status; every chart
  has a table view and CSV export with attribution. Fills use `indicatorScale()`: an indicator with a catalog
  `direction` diverges around the national value (`referenceScale`, `DIVERGING` blue = better / red = worse, legend
  groups + thumbs, tooltip/panel/dossier text; ADR-0015), others neutral blue quantiles. Owner's preference.
- Restart `ng serve` after editing `angular.json`.
