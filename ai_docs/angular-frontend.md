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
- Levels and their words: `CatalogStore.boundaryLevels()` (coarse first), `levelName()` (catalog), `levelPlural()`
  (`APP_CONFIG.countryContent.levelPlurals`, else the name). Dashboard features: `countryContent.dashboard`. Romania's
  values: `environments/country-content.ts`. Never `'nuts3'`/`'lau'`, "county" or "municipality" in components.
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
- "Copy link" (`lx-copy-link`, CDK `Clipboard` + snackbar): copies `location.href` (the view is all in the query) on
  Explore, God's Eye (panel, table, collapsed buttons), Analytics and a dataset; confirms by snackbar (silent) and its
  own live region; if the copy is refused, shows the link selected in a read-only field. Explore writes `dataset`,
  `indicator`, `level` (shown level) after a choice, never on opening; its period and place are not in the link yet.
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
  `places=` = none) `&x=&xperiod=&y=&yperiod=&level=`. Correlation levels: catalog levels with boundaries that both
  indicators have (coarsest by default, toggle for the others; never a hard-coded `'nuts3'`). The page owns the URL (`replaceUrl`); each panel resolves its params and
  reports `{state, notices, query}` (a report for older params is ignored). Bad values fall back with a dismissible notice.
- Bad-link notice (`lx-link-notice`, "Parts of this link could not be used.") on Analytics, Explore and God's Eye: each
  page says in words which parameter it could not use and what it shows instead. Explore derives it from its params;
  God's Eye judges the opening link once (`checkLink()`), when `ready()`, before it rewrites the URL.
- Place ids from a link (God's Eye `place`, Analytics `places`) go through `GeographyStore.currentId()`: an entity's
  `formerIds` (ADR-0023) open the place silently and the URL is rewritten to the current id.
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
- Downloads carry credits (`utils/download-credits.ts`): per dataset/overlay/boundary level its own licence or "each
  source's licence applies", each source once (attribution, licence), computed-value notes, `dataDisclaimer()` (same
  text as `lx-data-disclaimer`). CSV: table first (header on line 1), then note rows `#,<text>` (`toCsv(…, notes)`;
  `comment='#'` drops them). Past Excel's `EXCEL_MAX_ROWS` (`csvSize`/`csvParts`) the dataset page warns by the CSV
  button and offers parts that each keep the notes; `downloadCsv` splits any other such CSV (ADR-0025 amendment).
  JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`. God's Eye's overlay link fetches the layer and adds them (its `href` stays the published file).
- Own licence (ADR-0018): `mapAttribution()` (`utils/attribution.ts`) adds the linked "© OpenStreetMap contributors" and
  licence to the map attribution for a dataset/overlay with `licence`; overlays offer "Download the data (GeoJSON)".
- Source flags (ADR-0009 amendment): `ObservationIndex.flag()`, `utils/flags.ts` (`valueFlag`, `flagLookup`, legend) and
  `lx-value-flag` (word + code on hover, neutral colours) in tables, map tooltips (`flagOf`), dossier, entity panel, CSVs,
  compare table and KPI cards. Trend charts take `flaggedSeries()` points: flagged values get a diamond (`markPoint`) and
  their word in the tooltip (`utils/trend-chart.ts`), a legend under the chart; a catalog flag with `seriesBreak` draws
  a dashed "Break in series: <places>" `markLine` at its period (`seriesBreaks()`, `placedBreaks()`), never a
  hard-coded code or year. The line, tooltip and note follow the legend: drawn on the first visible series with the
  break, gone when none is visible (tracked by series name, `[merge]` so the legend isn't reset).
- Coverage gaps (ADR-0027, `utils/coverage-gaps.ts`): a flag with `coverageGap` ("none mapped in OpenStreetMap") keeps its
  value and flag but is left out of colour classes (`splitCoverageGaps` → `withCoverageGaps` → `ColorScale.gap`), ranks
  (`rankAt(…, gapCodes)`), verdicts and correlations; the map hatches it (`GAP_LAYER`, `hatchImage()`), the legend names it.
- Accessibility (ADR-0024, WCAG 2.2 AA): the map canvas is one tab stop (`role="application"`, keys in its description);
  Enter selects under the centre mark, N / P step by rank (`placeRequested`, `utils/map-places.ts`), a live region says
  value + rank. The keys live in one list, `MAP_KEYS` (`utils/map-keys.ts`): the key handler (`mapKeyAction`), the
  canvas description, the hint on the focused map and the "Keyboard" control (under the zoom buttons; a non-modal
  dialog, also `?` on the map; Escape returns focus) all read it. Table views: Explore's `lx-geo-value-table` (`reference` → better/worse column; names are buttons), God's
  Eye "Show as table" (`?table=1`; bivariate: both values + "Map colour" thirds, `utils/bivariate.ts`, + `lx-feature-table` per overlay). Shell: skip link, `aria-current`, inert hidden nav; reduced motion.
  Links to a new tab: `<a lxNewTab [href]>` (`components/new-tab-link`: target, `rel="noopener"`, open_in_new icon,
  hidden "(opens in a new tab)"); HTML strings (map attribution) use `newTabLink()` + `.lx-new-tab-icon`. Never meaning
  in a `title` alone: visible text / `aria-describedby`, or `matTooltip` on a focusable element.
  Table paginators: per-component `TablePaginatorIntl` (`utils/paginator-intl.ts`, in each table's `providers`) names
  them after the `caption` input ("Municipalities in Cluj, pages", "…: next page", "Municipalities 1–15 of 81"); the
  table's own polite live region says page and filter changes (the range label's live region is turned off).
- Charts: ngx-echarts, tree-shaken in `components/charts/echarts-setup.ts`; ECharts 6 uses `outerBoundsMode`.
- Languages (ADR-0026, [i18n](i18n.md)): one build per language (`/en/`, `/ro/`), texts marked with `i18n`/`$localize`
  and custom area ids, translations in `src/locale/<area>.ro.xlf`; numbers/dates only via `utils/format.ts`
  (`formatLocale()`); the shell's switch keeps route and query; data read from `../data`, shared by the builds.

## Gotchas / conventions

- Colour: categorical slots in fixed order (≤ 6), colour follows the entity, icon + label for status; every chart
  has a table view and CSV export with attribution. Fills use `indicatorScale()`: an indicator with a catalog
  `direction` diverges around the national value (`referenceScale`, `DIVERGING` blue = better / red = worse, legend
  groups + thumbs, tooltip/panel/dossier text; ADR-0015), others neutral blue quantiles. Owner's preference.
- Restart `ng serve` after editing `angular.json`.
