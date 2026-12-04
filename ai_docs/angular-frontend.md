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
- Place files (ADR-0037, `PlaceStore.place()`, null = none for the level → load as before): the God's Eye dossier reads them via `utils/place-file-profile.ts` (same `ProfileGroup`s as `placeProfile()`, ties share the better rank in both) and loads a dataset only where the file can't say (map period ≠ the latest, other version);
  Analytics compare (per-year datasets) and Explore's trend read the places' files, not every year. Specs build files with `testing/place-file-builder.ts`.
- `interfaces/`: artifact contract; `generated/artifacts.ts` comes from `schema/` (`npm run schema:types`, never edited)
  and `contract.ts` checks the hand-written interfaces against it at compile time; value unions are re-exported from it
  (ADR-0033). `constants/`: `APP_CONFIG`, nav items, icon paths.
- Levels and their words: `CatalogStore.boundaryLevels()` (coarse first), `levelName()` (catalog), `levelPlural()`
  (`APP_CONFIG.countryContent.levelPlurals`, else the name), counts via `levelCount()` (catalog `counts`, ADR-0029;
  "1 county", not "1 counties"). Dashboard features: `countryContent.dashboard`; correlation examples: `countryContent.correlationTemplates`. Romania's
  values: `environments/country-content.ts`. Never `'nuts3'`/`'lau'`, "county" or "municipality" in components.
- Level roles (`utils/map-levels.ts`, ADR-0035): the two finest boundary levels are the drill-down pair (`coarse`,
  `fine`); coarser ones are `extra` (development regions), listed and mapped where a dataset has values, never drilled.
  `defaultMapLevel()`: the pair's coarse level if the dataset has it, else its first extra level, else the fine one.
  Explore (toggle per level, disabled without data), God's Eye (fill, county outlines over a region fill), dashboard
  rankings and the correlation default use it. Test fixture: `testing/other-levels.ts` `AreasProvincesParishes`.
- Freshness (ADR-0034 amendment): `FreshnessStore` (changelog and build report, fetched on `loadChangelog()`/`loadChecks()`),
  `utils/whats-new.ts` (`versionDate`, `lastChecks`, `recentChanges`). Dataset list/page: "Last changed" (version date,
  `formatUtcDate`) and "Last checked" (only with a `freshness` check); dashboard "Recently changed" (changelog, else version dates).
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
  own live region; if the copy is refused, shows the link selected in a read-only field.
- Explore URL (`utils/explore-url-state.ts`): `?dataset=&indicator=&level=` (shown level) `&period=&place=`; rewritten
  in place (merge, `replaceUrl`) once `ready()` (catalog, places, the indicator's outline and values), also on opening.
- Icons: inline SVG paths in `constants/icons.constants.ts` (Material Symbols, Apache-2.0, viewBox `0 -960 960 960`).
- Map (`lx-choropleth-map`, MapLibre 6): worker from `vendor/maplibre/` (`setWorkerUrl`), feature-state recolouring,
  a notice without WebGL2. Levels from `levels[].hasBoundaries`; never hard-code `'nuts3'`/`'lau'`.
- God's Eye (`components/gods-eye`): fill opacity 40 % by default (`DEFAULT_OPACITY`, slider 20–100 %, `?opacity=`) and
  each place's outline in its own colour at full strength (`tintOutlines`: feature-state colour, `line-offset` inward);
  coarse level filled below `DETAIL_ZOOM` (8), fine above (fetched on first
  need); search via `fold()` (`utils/text.ts`); all state in query params (`map-url-state.ts`), rewritten only
  once data loaded; basemaps from `APP_CONFIG.basemaps`; boundary attribution from `boundarySources`.
- Basemap (ADR-0019): `APP_CONFIG.basemaps[].sources` in order (`pmtiles` self-hosted folder `baseUrl`, then a `style`
  URL); `BasemapService.styleOf()` checks each once and the page passes `[basemapStyle]` (null = boundaries only) to the
  map. Style from `@protomaps/basemaps` in `utils/basemap-style.ts` (3D buildings, credits). Host change = `baseUrl`.
- Analytics URL (`utils/analytics-url-state.ts`): `?tab=compare|correlation|correlation3d&indicator=<ds>/<ind>&places=<id>,…` (≤ 6;
  `places=` = none) `&x=&xperiod=&y=&yperiod=&level=` (+ `&z=&zperiod=` on the 3D tab; the 2D tab passes them through),
  options `xfrom`/`yfrom`/`zfrom` (start of a % change), `logx`/`logy`/`logz=1`, 2D-only `lag=<k>` and `size=1` (each tab
  passes the other's through; `CorrelationView` = `CorrelationUrlState` + `CorrelationOptions`). Correlation levels: every
  catalog level with ≥ 3 places that both indicators have, boundaries or not (coarsest by default, toggle for the others;
  never a hard-coded `'nuts3'`). The page owns the URL (`replaceUrl`); each panel resolves its params and
  reports `{state, notices, query}` (a report for older params is ignored). Bad values fall back with a dismissible notice.
- Correlation examples (`environments/correlation-templates.ts`, `utils/correlation-templates.ts`): links (`routerLink`,
  `queryParamsHandling: merge`, `replaceUrl`) that set `x/xperiod/y/yperiod/level`; hidden when the catalog lacks a dataset,
  indicator, period or level. The "What to look for" box shows while the resolved view equals an example (also from a
  shared link). Texts ask and point, never state a result or a number; `e2e/correlation-templates.spec.ts` opens each.
  A template with `z` is shown only on the 3D tab, one without only on the 2D tab.
- Correlation (2D) / (3D) (ADR-0028): one `lx-correlation-panel` in `mode="2d"|"3d"`. "Reading this chart" sentences
  come from `utils/correlation-reading.ts` (`readCorrelation`: trend step, R², ρ vs r, influential place, outliers
  named on the chart, crowded axis; `readThreeWay`: partial r, R² with Z, `threeWayEffect`). 3D chart
  `charts/scatter3d-chart` uses echarts-gl via `charts/echarts-gl-setup.ts` (dist bundle on the CommonJS
  `echarts/dist/echarts.js`, its own `provideEchartsCore`, lazy chunk, `types/echarts-gl.d.ts`); no WebGL → message.
  Options (texts in `correlation-panel/correlation-texts.ts`, rules in `utils/correlation-options.ts`): an axis shows a
  % change between two periods computed in the browser (ADR-0030, `utils/computed-values.ts`): "(computed)" in label,
  table, reading and CSV (inputs as columns, formula, flags of both ends), places with a missing end or a base ≤ 0
  left out and counted. Log axis only when every plotted value > 0 (else disabled with the count); r, R², trend and
  reading are then of log10 (said in the reading), ρ unchanged. Lag (2D, both datasets annual, no % change): Y = X + k
  years, |k| ≤ `MAX_LAG` (10), table of r/ρ/n per k. Dot size (2D): area ∝ population (`countryContent.populationIndicators`,
  first published at the level; year ≤ X's), key, unsized places dashed and counted. Examples clear `from`/`lag`.
- Global search (`components/global-search`, shell top bar, `@defer (on idle)`): places (name, level word, parent), datasets, indicators;
  ranking in `utils/search.ts` (`fold()`, exact > prefix > word start > contains, coarse level first); entities load on first focus; `/` focuses it.
- Bad-link notice (`lx-link-notice`, "Parts of this link could not be used.") on Analytics, Explore and God's Eye: each
  page says in words which parameter it could not use and what it shows instead. Explore and God's Eye judge the
  opening link once (`checkLink()`), when `ready()`, before they rewrite the URL; the notice stays until dismissed.
- Place page `/places/:id` (`components/place-page`, roadmap D1): reads the place file (`PlaceStore`, ADR-0037); values by
  category with verdict, rank, percentile, band rank and `lx-sparkline` (inline SVG, summary in words), stand-outs (≥ 90 / ≤ 10
  percentile, ≥ 20 peers), neighbours, places inside, gaps, CSV + JSON; pure helpers `utils/place-file.ts`; no file → notice + map links.
  Position words (percentile, band rank) come from `utils/distribution.ts` on the page, Explore and the dossier alike; no strip there (one file has no peers' values).
- Place ids from a link (God's Eye and Explore `place`, Analytics `places`) go through `GeographyStore.currentId()`: an entity's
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
- About and methodology (`/about`, `components/about`, roadmap D9): every list from the catalog via `utils/methodology.ts`
  (flags, directions, formulas, derived levels, own licences, sources); privacy = provenance notes matching `about.page.privacyTerms`
  (English + build language; the catalog has no suppression field). `lx-data-disclaimer` links to it (`[aboutLink]="false"` there).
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
- Where a value sits (D3): `utils/distribution.ts` ranks like the place files (`positionOf`, `percentileWords`, `bandRankWords`);
  `lx-distribution-strip` (ticks in the scale's colours, reference line, selected = triangle, far-out values beyond 3 × IQR
  in compressed ends) ends the map legend (`places` input) and Explore's entity panel (+ band rank from `PlaceStore`).
- Accessibility (ADR-0024, WCAG 2.2 AA): the map canvas is one tab stop (`role="application"`, keys in its description);
  Enter selects under the centre mark, N / P step by rank (`placeRequested`, `utils/map-places.ts`), a live region says
  value + rank. The keys live in one list, `MAP_KEYS` (`utils/map-keys.ts`): the key handler (`mapKeyAction`), the
  canvas description, the hint on the focused map and the "Keyboard" control (under the zoom buttons; a non-modal
  dialog, also `?` on the map; Escape returns focus) all read it. Table views: Explore's `lx-geo-value-table` (`reference` → better/worse column; names are buttons), God's
  Eye "Show as table" (`?table=1`; bivariate: both values + "Map colour" thirds, `utils/bivariate.ts`, + `lx-feature-table` per overlay, whose row count God's Eye projects as an ICU plural with `lxFeatureCount`). Shell: skip link, `aria-current`, inert hidden nav; reduced motion.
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

- Colour (`utils/palette.ts`, the only place with hex values): the rating scale `RATING`, 21 nuances dark red (worst) →
  yellow (10, neutral) → dark green (best), via `ratingColor(t)` / `ratingArm(side, n)`; grey `NO_DATA` = no data.
  Every map is coloured against a reference (`indicatorReference`, owner 2026-12-03): a rate (`aggregation: none`) vs
  its national value, a total (or a rate without one) vs the mean of the places shown (`AVERAGE_LABEL`). With a
  `direction`: better green / worse red (ADR-0015, `sense: 'better'`, thumbs). Without (`sense: 'above'`): higher =
  greens, lower = `BELOW_YELLOWS` (`aboveArm`), equal = `ABOVE_SAME`, arrows, words "Higher/Lower than …", never red.
  Words via `comparisonText`, icon `verdictIcon`, icon colour `verdictClass` (`.lx-verdict-better|worse|lower`). The
  same rule colours legends, tooltips, the table column, the dossier (CSV `compared_with`, `reference_value`,
  `comparison`), dashboard bars (changes vs the average change) and correlation dots (an axis with a direction,
  else Y). Red only where a direction or a cited limit says worse (value bands `STATUS`, flood severity). Categorical
  slots (≤ 6) still follow an entity; `hue: "green"` overlays take `NATURE_GREENS`. CSS: `paletteTokens()`.
- Motion (styles.scss "Motion"): tokens `--lx-motion-fast|medium|slow`, `--lx-ease-out|in-out|spring`; enter classes
  `lx-enter-fade|up|down|left|right|pop` (via `animate.enter="…"` on @if content, or as a class), `.lx-stagger` + `--lx-i`
  per child; fill `backwards` so hover styles still apply after. Page changes: router `withViewTransitions`, skipped
  when the leaf route is the same (query-only changes, e.g. God's Eye map moves). Charts: `chartMotion()` (none under
  reduced motion). Map: `fitBox` flies (`FLY_DURATION`, `essential: false`), hover = feature-state `hover` (+0.2 fill
  opacity) and `lx-hover` outline. Motion never carries meaning; never animate numbers through values that are not
  the data (no count-ups). Everything is off under `prefers-reduced-motion` (global block, incl. view transitions).
- Restart `ng serve` after editing `angular.json`.
