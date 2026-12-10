# Dataset page: Overview tab

The dataset page's default tab (UX wave 3, ADR-0079; the place page's pattern, ADR-0078). Every value here is a
published value, picked, counted or laid out; nothing is computed into a new figure. Messages: area
`datasetOverview` (`src/locale/datasetOverview.ro.xlf`).

## Tabs (`../dataset-detail/`)

- `dataset-tabs.ts`: Overview (default, no `tab` in the address) · Indicators · Sources and licences · Details and
  provenance (the metadata card, "About this dataset", and the provenance). `tabOfFragment`: `#indicator-<id>`
  (`datasetLink`, used app-wide) opens Indicators, `#dataset-sources` Sources, `#dataset-details|provenance` Details.
  `datasetPageTabs` gives the search palette its "On this page" links (`PageTabsService.provide`).
- The bar is the shared `lx-tab-bar` (`shared/ui/tab-bar/`, README there; `testId="dataset-tabs"`): links with
  `aria-current`, a sliding marker, ← → Home End, a compact strip with previous and next arrows on a phone.
- `dataset-tab-effects.ts`: an old fragment link is rewritten to its tab (fragment kept) and the element scrolled to
  and focused once its panel shows; a change of tab sets the slide direction and scrolls back to the panels' top; a
  touch swipe on the panels opens the next or previous tab (`swipeBetweenTabs`).
- Every panel stays in the page (inactive ones `hidden`), all print; a shown panel fades in from the side travelled.
  The Overview is `@defer (when active() === overviewTab)`: a page opened on another tab loads none of it.

## dataset-overview.component

Loads nothing until first shown (`started`). Data: `ObservationStore.outline()`, then `request()` of the years of the
map's period and each level's latest period (a dataset published per year loads only those; a one-file dataset is
loaded whole). Values through `publishedValues`, colours through `indicatorScale` (Explore's scale: red only for
worse with a direction; none for sensitive or categorical, ADR-0048). Sections, each its own component for the style
budget:

- Hero: `overview-map/` (`lx-choropleth-map`, cooperative gestures, the country's extent, tiles or GeoJSON as
  `/embed/map`, a click opens the place) with an indicator picker (indicators with values at a mapped level), level
  chips (`defaultMapLevel` among the levels where the indicator has values), caption, sources, Explore and God's Eye
  links. "At a glance": category (link to `/categories/<id>`), places with a value per level in its latest period,
  periods, values, updated, source updated, licence, source chips.
- `spread/` "How the values spread": the map's places counted in 12 columns along `stripLayout` (far-out values in
  hatched end columns; `spreadBins`), or one column per category; a column is a button that lists its places as links.
- `ends/` "Highest and lowest": five each (`placeEnds`), place links, position, value, bar; verdict icon and colour
  only with a direction; not shown for sensitive or categorical indicators (a note says so).
- `coverage/` "Coverage": level × period cells shaded by the share of the level's places with a value
  (`coverageGrid`); cells of years not loaded are outlined ("published, not counted"); each level links to Explore
  at that level (a one-place level to its page).
- `indicator-cards/` "Its indicators": per indicator its unit, a sparkline (`lx-sparkline`: breaks, gaps and flagged
  values marked, ADR-0080 idea 3) of the country's series with its flag codes (from the
  loaded index for a one-file dataset, else the country's place file; none for categorical), first → latest value,
  links to its row (`?tab=indicators#indicator-<id>`), Explore, God's Eye, Compare, and "Map it". On a phone
  (≤ 600 px) the cards are one sideways row snapping per card.

Pure helpers with tests: `dataset-overview.ts` (`keyIndicator`, `sortedPlaces`, `placeEnds`, `spreadBins`,
`categoryCounts`, `coverageGrid`, `placeFileSeries`).
