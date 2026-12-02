# Frontend notes (apps/web)

- Angular 22: standalone, zoneless, OnPush, strict templates, `lx-` prefix, lazy routes per feature.
- State: signals plus `rxResource`/`linkedSignal` (ADR-0008, no NgRx). Router query params bind to inputs
  (`withComponentInputBinding`), e.g. `/explore?dataset=…&indicator=…`.
- **Read resources with `valueOf(resource)`**: `resource.value()` throws in the error state. Show
  `resource.error()` in the view.
- UI kit: Angular Material + CDK (ADR-0010). Do not add PrimeNG, PrimeIcons or PrimeUIX; they need a commercial key.
  - Buttons: `matButton="filled|outlined"` / `matIconButton`, with `<lx-icon name="…" matButtonIcon />`.
  - Selects: `mat-form-field` + `mat-select` with `[value]`/`(valueChange)` (no FormsModule needed);
    grouped indicators via `lx-indicator-select`.
  - Tables: `mat-table` + `MatTableDataSource` with `MatSort`/`MatPaginator`, wired in effects (`lx-table` class).
  - Theme and table tokens are in `src/styles.scss` (`mat.theme`, `mat.theme-overrides`).
- Icons: inline SVG paths in `shared/ui/icons.ts` (Material Symbols, Apache-2.0). To add one, copy the path
  from the `@material-symbols/svg-400` package (outlined, viewBox `0 -960 960 960`).
- Map (`lx-choropleth-map`, MapLibre 6): the worker is served from `vendor/maplibre/` (asset in angular.json,
  `setWorkerUrl`). Recolouring uses feature-state. Without WebGL2 a notice is shown.
- Levels come from the catalog (`levels[].hasBoundaries`): coarse = counties, fine = UATs. Never hard-code
  `'nuts3'`/`'lau'` in features. Explore has a level switch (`?level=`); God's Eye switches on zoom.
- God's Eye (`features/gods-eye`): reuses `lx-choropleth-map` with `initialView`, `basemapStyleUrl` (switching
  reloads the style; `style.load` re-adds the data layers), `rotatable`, `showLegend`, `viewChanged`, `overlay`
  (outline-only second level) and `fitBox()`. Boundary levels come from the catalog (`hasBoundaries`): the
  coarse level is filled below `DETAIL_ZOOM` (8), the fine level above it when the layer's dataset has it.
  The fine file is fetched only once needed. Search uses `fold()` (shared/util/text.ts) over both levels.
  All state is in query params (`map-url-state.ts`); the URL is rewritten only once data has loaded, so a deep
  link is not cut short. The dossier uses the pure `placeProfile()` (domain/analytics). Basemaps come from
  `APP_CONFIG.basemaps`; the boundary attribution comes from `catalog.country.boundarySources`, never a literal.
- Overlays: `catalog.overlays` → toggles in God's Eye (`?overlays=a,b`, files fetched on first use), drawn
  through `featureLayers` of the map (points clickable → `?feature=<overlay>/<id>` card; polygons hover-only).
  Colours/sizes via `shared/util/overlay-format.ts`. Bivariate: `?compare=` + `domain/analytics/bivariate.ts`.
  "Colour by" a declared measure (`style.measures`, `?measures=<overlay>:<prop>`): quantile classes on
  `SEQUENTIAL_ORANGE` (stays apart from the blue fill); points without a value shrink to 3 px.
- Charts: ngx-echarts with a tree-shaken setup in `shared/ui/charts/echarts-setup.ts` (register new chart
  types or features there). ECharts 6 uses `outerBoundsMode`, not `containLabel`.
- Colour (dataviz method): categorical slots in fixed order, never cycled (comparisons are capped at 6). The
  colour follows the entity. Use the sequential blue ramp for choropleths, and icon + label for status. Every
  chart has a table view and CSV export with attribution.
