# Dataset page: Overview tab (ADR-0079)

The dataset page's default tab (the place page's pattern, ADR-0078). Every value is published, picked, counted or
laid out; nothing is computed into a new figure. Messages: area `datasetOverview`.

## Tabs (`../dataset-detail/`)

- `dataset-tabs.ts`: Overview (default) · Indicators · Sources and licences · Details and provenance.
  `tabOfFragment` keeps old links working: `#indicator-<id>` (`datasetLink`, used app-wide) opens Indicators,
  `#dataset-sources` Sources, `#dataset-details|provenance` Details. `datasetPageTabs` feeds the palette's
  "On this page".
- The bar is `lx-tab-bar` (`shared/ui/tab-bar/`, `testId="dataset-tabs"`).
- `dataset-tab-effects.ts`: an old fragment link is rewritten to its tab (fragment kept), then scrolled to and focused
  once its panel shows; touch swipe via `swipeBetweenTabs`.
- Every panel stays in the page (inactive ones `hidden`), so all print. The Overview is
  `@defer (when active() === overviewTab)`: a page opened on another tab loads none of it.

## Overview

- Loads nothing until first shown. Data: `ObservationStore.outline()`, then only the years of the map's period and
  each level's latest period (a one-file dataset loads whole).
- Colours: `indicatorScale` (red only for worse with a direction; none for sensitive or categorical, ADR-0048).
- `ends/` (highest and lowest five): verdict icon and colour only with a direction; hidden for sensitive or
  categorical indicators, with a note.
- `coverage/`: cells of years not loaded are outlined ("published, not counted").
- `indicator-cards/`: the country's series comes from the loaded index for a one-file dataset, else from the
  country's place file; none for categorical.

Pure helpers with tests: `dataset-overview.ts`.
