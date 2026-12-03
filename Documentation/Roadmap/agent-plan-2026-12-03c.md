# Agent plan for the session of 2026-12-03 (wave 5: Romanian localisation)

Started 2026-12-03 on the owner's request ("start the i18n plan meanwhile"), while wave 4
([agent-plan-2026-12-03b.md](agent-plan-2026-12-03b.md)) finishes with P. Approach decided by the owner the same day:
Angular `$localize`, one build per language. Same isolation as wave 4: one APFS clone per agent in the session
scratchpad, a read-only base clone taken when the agent starts, three-way merge by the main session, which also
regenerates data and runs `./build-test.sh`.

## Order and agents

| Step | Agent | Task | Owns (writes) | Starts |
|---|---|---|---|---|
| 1 | **T, foundation** | `@angular/localize`, `en` + `ro` builds, language switch, locale formatting, data shared by both builds, basemap labels per language (ADR-0019), dev server / `run.sh` / e2e serve both, conventions + ADR-0026; marks and translates the shell, page header and shared helpers as the worked example | `angular.json`, `package.json`, `main.ts`, `app.config.ts`, `environments/`, `shell`, `page-header`, `utils/format*`, `utils/flags.ts`, `utils/color-scale.ts` texts, `utils/download-credits.ts` texts, `services/basemap*`, `e2e/static-server.mjs`, `e2e/playwright.config.ts`, `run.sh`, `src/locale/` (its own file), ADR-0026, `ai_docs/i18n.md` | now (before P merges: P changes no templates) |
| 2 | **X, catalog texts** | Catalog texts in Romanian, produced by the pipeline: dataset/indicator names, descriptions, units, flag labels, source notes, overlay titles and properties. Romanian from the source where the source publishes it (TEMPO, data.gov.ro, ANCPI are Romanian), otherwise a translation kept in pipeline configuration and marked as ours | `Domain/Catalog`, `Publishing/ArtifactPublisher`, dataset/overlay builders' text, their tests, `interfaces/catalog.ts` (new fields only), a catalog text helper in `utils/` | after P is merged (both rebuild the data) |
| 3 | **U, maps** | Mark and translate: `gods-eye`, `choropleth-map`, `map-legend`, `bivariate-legend`, `feature-table`, `overlay-feature-card`, `utils/bivariate.ts`, `utils/map-places.ts` | those folders, `src/locale/maps.ro.*` | after T is merged |
| 3 | **V, places** | Mark and translate: `explore`, `geo-value-table`, `place-dossier`, `entity-panel`, `dashboard`, `kpi-card`, `bar-list`, `indicator-select`, `charts`, `utils/trend-chart.ts` | those folders, `src/locale/places.ro.*` | after T is merged |
| 3 | **W, data and analysis** | Mark and translate: `dataset-detail`, `dataset-list`, `admin`, `analytics`, `compare-panel`, `correlation-panel`, `source-attribution`, `data-disclaimer`, `status-tag`, `value-flag`, `view-state`, `link-notice`, `icon` | those folders, `src/locale/data.ro.*` | after T is merged |

Size, template + code lines: U ≈ 650 + 3,100 (God's Eye alone 480 + 1,720); V ≈ 790 + 1,950; W ≈ 750 + 1,450.
Each translation agent writes its own translation file (Angular accepts several per locale), so their work never
conflicts in one large XLIFF/JSON file. Last step, main session: missing translations become a build error for `ro`.

## Defaults taken while owner decisions are open (2026-12-03)

- **Addresses:** each language under its own path, `/en/…` and `/ro/…`; `/` sends to the language chosen last, else
  the browser's, else English. The switch keeps the route and query, so a shared link opens the same view.
- **Source language:** English (the strings in the code); Romanian is the translation.
- **Published data is not duplicated:** 314 MB of `public/data` is served once, outside the language folders.
- **Downloads:** CSV column names stay English in both languages (stable for scripts); the `#` note rows, the
  disclaimer and the JSON `disclaimer` follow the page language. Numbers in files keep the machine format.
- **Numbers and dates on screen:** the build's locale (`ro`: 1.721.784, decimal comma).
- **Place names:** as published (Romanian, with diacritics), in both languages.
- **Who checks the Romanian:** the agents write it; a native speaker should review it before release. Texts translated
  by us (not from a source) stay recognisable as ours in the pipeline configuration.

## Progress

- 2026-12-03: plan written. P finished meanwhile and was merged first; clone `T` and its base `T-base` taken from
  the working tree with P, Q, R, S and the main-session changes (published data not yet rebuilt; T doesn't need it).
  T started. ADR number for localisation: 0026.
- Owner (2026-12-03): small UI/UX tasks by other agents while T works. Clones `G`, `H`, `J`, `K` and base `UX-base`
  from the working tree (published data taken from `T-base`, as the pipeline was rewriting it). All stay out of T's
  files. **G**: new-tab links say so (one shared component/directive), title-only information gets an accessible
  description. **H**: a series-break line hides with its series in the chart legend. **J**: no hard-coded levels or
  level wording (dashboard, dashboard-config ids, compare-panel, Explore, correlation labels) from catalog/config.
  **K**: "Copy link" on Explore, God's Eye, Analytics, a dataset; keyboard help next to each map from one key list.
  e2e ports: G 4411, H 4412, J 4413, K 4414 (T 4410).
- Owner (2026-12-03): OSM "none mapped" vs a real zero too. Agent **L** (clone `L`, base `L-base`, taken after the
  data rebuild): pipeline marks the zeros of `ro-osm-pharmacies` (and its per-10k ratio) with a catalog-described flag
  (or a better contract L argues for), classes and ranks not collapsed by them, legend entry; ADR-0009 amendment or
  ADR-0027. May run `build --only` for the two datasets in its clone; e2e port 4415.
- Owner (2026-12-03): the Excel note too. Agent **M** (clone `M`, base `M-base`): measure the longest CSV per
  download, a named Excel row-limit constant (cited), and for files over it a warning at the download plus the
  credits kept reachable (choice argued by M); ADR-0025 amendment. Stays out of `download-credits.ts` (T). e2e 4416.
- Owner (2026-12-03): the table page labels too. Agent **N** (clone `N`, base `N-base`): each paginator named after
  its table (Explore shows two "Table pages" today), a component-level `MatPaginatorIntl` with clearer button and
  range labels (English; translated later), a polite announcement on page change. e2e 4417.
- `./build-test.sh` after P and the data rebuild: .NET 468, web lint/format clean, web 246, e2e 40 passed, 1 skipped,
  14 failed, all "element not found" within the timeouts while eight agents loaded the machine (load average 88);
  failed tests re-run with 2 workers.
- H merged (no conflicts): ECharts already hid a hidden series' own break line; the real faults were a break drawn
  only on the first series carrying it, the tooltip and note ignoring the legend, and a label naming no series. Now
  `placedBreaks()`, labels "Break in series: Timiș, Cluj", the line moves to the next visible series with the break.
  Agent: web 252, checked in a browser on GDP per inhabitant. Open: series toggled by name (same-name series together).
- e2e re-runs (same build): 8 of 14 passed with 2 workers, 5 of the remaining 6 serially, the last alone (the dossier
  had been "Loading every dataset…" past 15 s). All 14 were load timeouts. So wave 4 (P, Q, R, S + main-session
  changes + rebuilt data) is green: .NET 468, web 246, e2e 54 + 1 skipped.
- M merged (no conflicts): one download exceeds Excel today, `ro-health-units-uat`'s full CSV (1,812,758 rows; next
  468,582). `EXCEL_MAX_ROWS` (cited) in `utils/export.ts`; the dataset page warns (linked to the CSV button) and offers
  Excel-sized parts, each with header, a part note and every ADR-0025 note; the whole-file CSV stays for pandas/R;
  other downloads split on their own if they ever exceed it. ADR-0025 amendment. After merging H and M: web 262,
  lint/format clean. Open: the JSON of that dataset unmeasured; new strings for T's conventions.
- G merged (no conflicts; `dataset-detail` merged with M): `lxNewTab` links (icon + hidden "(opens in a new tab)"),
  `newTabLink()` for generated attribution HTML; title-only information made reachable (overlay description info
  button with tooltip, stale/partial sentence visible, Explore and correlation level hints linked by
  `aria-describedby`, dossier map button tooltip). e2e `overlays.spec.ts` selector adjusted. Web 271.
- J merged (one conflict in `correlation-panel`, both kept): levels from the catalog (`CatalogStore.boundaryLevels()`,
  `levelName()`, `levelPlural()`), plurals and the dashboard's featured datasets in `APP_CONFIG.countryContent`
  (`environments/country-content.ts`); `dashboard-config.ts` deleted. Visible change: Dashboard coverage reads
  "… municipalities" (no "(UAT)"); Explore subtitle "by municipality (UAT)". Pipeline could publish a plural per
  level and headline datasets. Left: God's Eye's own level code (catalog-fed), `localeCompare(…, 'ro')` (T).
  After G and J: web 276, lint/format clean.
- Owner (2026-12-03): keep "(UAT)" on the Dashboard. `DashboardContent.coverageLabels` (`lau: 'municipalities (UAT)'`)
  names a level in the coverage line; the plural elsewhere. Spec added; web 277.
- N merged (two conflicts with J, resolved to J's catalog nouns + N's captions, drill-down caption from
  `finePlural()`; angular-frontend bullet joined): paginators named after their table ("Municipalities in Cluj,
  pages"), `TablePaginatorIntl` per table, range "Municipalities 1–15 of 81", a polite live region for page and filter
  changes (Material's range live region turned off; fragile if Material renames it). God's Eye places table caption
  "Places on the map" (N's wording). Web 287, lint/format clean.
- L merged (one conflict each in `dashboard` and the frontend note): ADR-0027 coverage-gap flags; `unmapped`
  ("none mapped in OpenStreetMap") on 2,429 UAT zeros of `ro-osm-pharmacies` and its per-10k ratio (`CarriedFlags`;
  other input flags a ratio drops are reported, `derived.flags-not-carried`); classes, ranks, verdicts, correlation and
  Dashboard lists leave them out; map hatching + legend entry. Rebuilt in the working tree with `--only`: files
  identical to L's. .NET 470, web 301. Open: county/national totals undercount (notes only); "Flags set by the
  source" wording for a Locatrix code; bivariate legend has no hatched entry.
- K merged (two import conflicts, both kept): `lx-copy-link` (snackbar + live region, manual-copy fallback) on Explore,
  God's Eye (three spots), Analytics, a dataset; Explore now writes `dataset`/`indicator`/`level` to the URL after a
  change (period and place still not); `utils/map-keys.ts` is the one key list for the handler, description, hint and
  a "Map keys" dialog (Keyboard control, `?`); Explore's map no longer rotates by keyboard. Web 314.
- T merged (nine conflicts): kept J's `countryContent` with T's `../basemap/`, H's chart imports with T's
  `formatCompact`, J's coverage caption, both ADR rows (0026, 0027), L's flag fields with T's localized label. Two
  paginator intls: N's `TablePaginatorIntl` kept, its texts marked `core.paginator.*` and translated in
  `core.ro.xlf` (T's units replaced, `services/paginator-intl.service.ts` deleted). e2e specs added by G/K/L/M made
  relative to `/en/`; e2e fixture catalog type has `seriesBreak`/`coverageGap`. `npm install` (adds
  `@angular/localize` 22.3.2, MIT). Web 325, lint/format clean; `i18n:missing`: 72 of 72 translated.
  T's choices for the owner: "God's Eye" untranslated; formal Romanian; "flag" = "marcaj"; English "1 person" and
  grouped paginator numbers; data copied once by `finish-build.mjs`; basemap at `<app root>/basemap/`; dev switch
  needs `./run.sh --lang all`; ports 4212 (ro dev) and 4213 (`serve:dist`). Not marked by anyone yet:
  `overlay-format.ts`, `value-bands.ts`, `insights.ts`, `place-profile.ts`, `analytics-url-state.ts`,
  `attribution.ts`, `export.ts` (M), `coverage-gaps.ts` (L), `country-content.ts` texts (J), `map-keys.ts` (K).
  `./build-test.sh` started.
