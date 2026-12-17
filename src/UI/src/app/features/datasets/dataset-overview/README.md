# Dataset page: Overview tab (ADR-0079)

The dataset page's default tab. Every value is published, picked, counted or laid out; nothing is computed into a new
figure. Messages: area `datasetOverview`.

- Tabs (`../dataset-detail/dataset-tabs.ts`): Overview · Indicators · Sources and licences · Details and provenance.
  `tabOfFragment` keeps old `#indicator-<id>` links working. The bar is `lx-tab-bar`.
- The Overview is `@defer (when active() === overviewTab)` and loads only the years it shows.
- Colours: `indicatorScale` (red only for worse with a direction; none for sensitive or categorical, ADR-0048).

Pure helpers with tests: `dataset-overview.ts`.
