# Agent plan, 2026-12-04 (wave 10: place files, place pages, search, roadmap workstream D)

Started 2026-12-04 (eighth session), when the owner said "start with wave 10" and "use more agents". Wave 10 is roadmap
D2 (place files), D1 (place pages and search), D3 (where a value sits) and D9 (about and methodology). Two items move
up from wave 11 because they share no files with the rest: D8 (freshness, "what's new") and a batch of small open
items.

Owner answers at the start of the session (wave 9 questions):
- all 141 new better/worse directions are kept;
- the straight-line distances to the nearest hospital or pharmacy are lower-is-better (done before the clones;
  `ro-osm-health-distance` rebuilt, catalog only);
- POP107D's 36 age groups by sex wait for O7's data bundle (release wave);
- place files hold every indicator's **full series**. Estimate: +100–200 MB. P stops and reports if they would add
  more than 200 MB.

## Contract (laid down by the main session before the clones; every agent builds against it)

- `Locatrix.Domain/Places/PlaceModels.cs` → `schema/place.schema.json` → `interfaces/generated/artifacts.ts`, re-exported
  by `interfaces/place.ts`.
- The files: `places/<CC>/<level>/<id>.json`, one per place at every level, the country included. The catalog says
  where they are: `CountryInfo.places = {path: "places/RO", levels: [...]}`, absent until P publishes them.
- Each file holds:
  - id, name, level, parentId, version;
  - credits (attribution, licence?, sources, contents with one entry per dataset, disclaimer);
  - `peers {count, band?}`, where the band is the population quintile at the level;
  - `neighbours` (ids sharing a border);
  - `datasets[]`: `{id, version, periods[], indicators[]}`, and per indicator `{id, values[] (null where none) lined
    up with periods, flags[]?, latest?}`;
  - `latest`: `{period, value, flag?, rank?, of, percentile?, bandRank?, bandOf?, countryValue?, countryFlag?,
    average?}`;
  - `missing` (datasets at the level with no value for the place).
- How ranks are worked out:
  - peers are every place of the level in the country (as the dossier);
  - rank 1 is the best place when the indicator has a direction, otherwise the highest value (ADR-0015);
  - coverage-gap flags (ADR-0027) are left out of rank, `of`, percentile and average;
  - tied values share the better rank;
  - percentile = (of − rank) ÷ (of − 1) × 100, one decimal.
- Bands are worked out in the pipeline from published values, so there is no browser-computed "places like this one"
  and owner decision O6 is not needed.
- Web:
  - `LocatrixDataSource.place(cc, level, id)` (by default an error), implemented in `StaticDataSource`;
  - `PlaceStore.place(level, id)` returns null when the catalog lists no files for the level, and the caller then
    reads the datasets as before (older catalogs).
- Translation files: one new area per agent, already created and listed in `angular.json`: `placePage` (G),
  `search` (S), `position` (V), `about` (M), `whatsNew` (F). R and Q use the existing `godsEye`/`places` areas.

## Agents

Isolation as in waves 8 and 9:
- one APFS clone per agent, plus a base clone, all under `wave10/` in the session scratchpad
  (`/private/tmp/claude-501/s/443824273631/scratchpad/wave10/`);
- pipelines run only through `run-pipeline-locked.sh`;
- `npm run build`, the full web test suite and e2e run only through `run-ui-locked.sh`, each agent with its own
  `E2E_PORT`.

| Agent | Roadmap | Task | Owns | ADR |
|---|---|---|---|---|
| **P**, place files | D2 | A `places` pipeline step:<br>• reads the published observations one dataset at a time (3 GiB cap; 13.5 M values) and writes `places/<CC>/<level>/<id>.json` for every place;<br>• ranks, percentiles, population quintiles (population indicator per level from the pack) and neighbours (shared border, from the level's polygons; empty without boundaries);<br>• a dependent of every dataset (ADR-0034); writes only changed files, removes files of places that are gone, and reports files, bytes and issues in the build report;<br>• sets `CountryInfo.places`; the schema test maps the path.<br>Independent script check of 3 places × every indicator against the observations | `BusinessLogic/Places/*` (new), its pipeline/publishing registration, `ICountryPack` population indicators, `Tests/Places/*`, `PublishedArtifactTests.SchemaFor` (places line), `database.md`/`api.md` lines | **ADR-0037** (place files; amends 0009) |
| **G**, place page | D1 | `/places/:id`:<br>• header (level, parent, copy link, map and Explore links);<br>• headline values;<br>• values by category with value, period, flag, verdict words, rank, percentile and band rank;<br>• an SVG sparkline (`lx-sparkline`, no dependency);<br>• "where it stands out" (top/bottom 10 %, ≥ 20 peers; better/worse only with a direction);<br>• neighbours, places inside, data gaps, credits, CSV (long format + credit notes) and the JSON file.<br>Former ids open the current place. A link from Explore's entity panel. Fake place files in `testing/` | `components/place-page/*`, `components/sparkline/*`, `utils/place-file.ts`, `testing/place-fixture.ts` + `FakeDataSource.place`, the route (insert after `datasets/:id`), entity-panel link, `e2e/place-page.spec.ts`, `placePage.ro.xlf` | — |
| **S**, search | D1 | Global search in the shell:<br>• places at every level, datasets and indicators;<br>• `fold()` matching, prefix before word start before contains, places named with level and parent;<br>• a Material autocomplete combobox, `/` to focus, a compact form on small screens;<br>• opens `/places/<id>`, `/datasets/<id>` or Explore with the indicator.<br>Pure ranking in `utils/search.ts` | `components/global-search/*`, `utils/search.ts`, shell, `e2e/global-search.spec.ts`, `search.ro.xlf` | — |
| **R**, dossier on place files | D2 | • God's Eye dossier from the place file (`utils/place-file-profile.ts` → the same `ProfileGroup`s, checked equal to `placeProfile()` on the same values); only a map period other than the latest loads that dataset's year;<br>• single- and few-place series (compare up to 6 places, trend charts) from place files where that is cheaper than every yearly file;<br>• falls back to today's loading without files;<br>• dossier link to the place page;<br>• bytes before/after measured | `place-dossier`, God's Eye dossier wiring, `utils/place-file-profile.ts`, `observation-store` if needed, compare/trend loading, their specs | — |
| **V**, where a value sits | D3 | • `lx-distribution-strip`: every shown place's value as a tick, the reference line, the selected place marked, percentile in words, colours from `palette.ts`;<br>• in the map legend (Explore, God's Eye) and Explore's entity panel;<br>• band rank in words from the place file ("4th of 636 UATs of 1,512–2,480 inhabitants, 2026");<br>• pure `utils/distribution.ts` (same percentile formula as P) | `components/distribution-strip/*`, `utils/distribution.ts`, `map-legend`, entity-panel block (at its end), `position.ro.xlf` | — |
| **M**, about and methodology | D9 | `/about`, everything from the catalog:<br>• how values are made (pipeline, ratios with their formulas, values computed in the browser, ADR-0030);<br>• colour rules (the rating scale with words);<br>• every flag and series break, coverage gaps;<br>• privacy suppression where a dataset's notes state it;<br>• every source with publisher, licence, commercial use and attribution;<br>• the indicators with a direction.<br>Nav item; a link from the data disclaimer. No country named in code | `components/about/*`, `utils/methodology.ts`, the route (insert after `analytics`), `constants/nav*`, `data-disclaimer` link, `about.ro.xlf` | — |
| **F**, freshness and what's new | D8 | • A `changelog.json` artifact appended by the publisher whenever a dataset or overlay version changes (added/changed/removed, date, versions, row counts), plus its schema kind (after `place` in `ArtifactSchemas`);<br>• "Last changed" (version date) and "last checked" (build report freshness) on the dataset list and detail;<br>• a "Recently changed" dashboard card from the changelog, else from the version dates | `Publishing/` changelog code, `ArtifactSchemas` (changelog kind), `PublishedArtifactTests.SchemaFor` (changelog line), dataset-list/detail lines, dashboard card, `whatsNew.ro.xlf` | ADR-0034 amendment |
| **Q**, small open items | A, status | • Ratio spec inputs checked when specs load (exit 2 naming the file);<br>• credits in boundary GeoJSON, `entities.json` and the PMTiles metadata (schemas updated; boundaries rebuilt through the lock);<br>• an e2e check that the `/en/` JSON download keeps the published file's credits;<br>• God's Eye `feature-table` count as an ICU plural ("1 point") | `Specs/*` loader, `Publishing/` boundary/entities credits, `Tiles/PmTilesWriter` metadata, `ArtifactSchemas` (boundaries/entities parts), `feature-table`, `e2e/downloads*.spec.ts` | ADR-0025 amendment |

Overlaps the main session merges by hand:
- `app.routes.ts` (G, M);
- `entity-panel` (G, V);
- `ArtifactSchemas` and `PublishedArtifactTests` (P, F, Q);
- `FakeDataSource` (G; others subclass it in their specs);
- `Publishing/` (P, F, Q, in separate files where possible);
- the ADR README;
- `ai_docs/*` concept notes.

After the merge, the main session wires V's strip and band words into the place page and the dossier, and points G's
and R's rank text at one helper if they differ.

## Rules for every agent

- Work only in your own clone under `wave10/`, using absolute paths. No git, no `run.sh`. Leave `status.md`, `handoff.md`,
  `index.md` and the roadmap alone. Update your concept-note lines, kept short.
- Pipelines: only through `<scratchpad>/run-pipeline-locked.sh <CLONE> build --only <ids>`. Never the flood ids, never a
  full build.
- `npm run build`, the full `npm test` and e2e only through `<scratchpad>/run-ui-locked.sh <CLONE> <command…>`, with
  your own `E2E_PORT`:
  - P 4401, G 4402, S 4403, R 4404, V 4405, M 4406, F 4407, Q 4408.
- Single spec files may run without the lock (`npx ng test --watch=false --include='<path>.spec.ts'`).
- C#: nullable, warnings are errors, analyzers on, records; `dotnet format --verify-no-changes`. TS: strict, no `any`,
  pure functions in `utils/`, `npm run lint`, `npm run format:check`.
- No new package without a licence check; stop and report before adding one.
- Every value shown comes from a published file and keeps its source credits. Colours only from `palette.ts`, against
  a reference (ADR-0015). No hard-coded country, level id (`'nuts3'`, `'lau'`) or "county" in components.
- Every new UI text is marked with an id in your area and translated in your area's `.ro.xlf` (formal Romanian, ș/ț).
- Accessibility: keyboard-usable, visible labels, nothing meant only by colour or `title`; axe must pass on your page.
- Report:
  - the files changed;
  - what you checked and how, with counts;
  - sizes or bytes where they apply;
  - anything left open or needing an owner decision.

The main session, after the merge:
1. Resolve the overlaps.
2. Run `build --only places` (and Q's boundaries) on the real tree, then a full pipeline build if P's step changed
   dependents.
3. Run the full `./build-test.sh`.
4. Update the docs.

## Progress

- 2026-12-04: `./build-test.sh` green at the start (.NET 690, web 424, e2e 80 + 1 skipped).
- Owner answers recorded (above). Distance direction set, ADR-0015/0036 amended, `ro-osm-health-distance` rebuilt
  (version 20261204-c5fab7ff, catalog only), test updated.
- Contract, `PlaceStore` and translation areas laid down; .NET 690 green, contract check, lint and service specs green.
- Clones `base`, `P`, `G`, `S`, `R`, `V`, `M`, `F`, `Q` taken together under `wave10/`, after the contract was laid down.
  Eight agents started. Scripts: `run-pipeline-locked.sh`, `run-ui-locked.sh` (new: one heavy web command at a time),
  `merge-agent.sh` (from the previous session).
- F merged (no conflicts):
  - `changelog.json`: the publisher compares the new catalog with the old one, newest entries first. A missing file
    is seeded from the version dates (`seeded: true`; 135 entries in F's clone).
  - "Last changed" / "Last checked" on the dataset list and detail; a "Recently changed" card on the Dashboard.
  - ADR-0034 amendment.
  - F's checks: .NET 701, web 437, i18n 804/804, e2e 22/22 on its specs.
  - Open: `removed` never fires today, because the runner keeps old catalog entries. "Last checked" loads the 2.9 MB
    build report, and shows only after a `--changed` run.
  - The real tree after the merge builds and type-checks.
- S merged (no conflicts):
  - global search in the shell, behind `@defer (on idle)`; it adds about 8 kB raw / 2 kB transfer to the initial
    chunk;
  - places, datasets and indicators, matched in `utils/search.ts`; `/` focuses the box; a compact form at 600 px and
    below;
  - `entities.json` is loaded on first use.
  - S's checks: web 443, i18n 800/800, its e2e 6/6. The place-URL test passes only once G's route is merged.
  - Open: `tsc -p e2e/tsconfig.json` errors in `pages.spec.ts`: `DatasetEntry` lacks description/category/tags. They
    come from wave 9's test change; fix it at the end.
- 2026-12-04, about 10:40: a usage limit stopped P, G, R, V, M and Q mid-task. They were resumed from their transcripts
  after the reset; both locks were free.
- P reported **449 MB** of place files: 3,232 files, 88 MB gzipped, UAT median 143 KB. That is above the 200 MB limit,
  so P stopped as briefed. The bulk is key names and per-file credits, not the series.
  - P's independent check: 3 places, 1,455 indicators, 18,046 values, 0 mismatches. Neighbours checked by hand.
    .NET 707.
  - **Owner decision: keep the place files out of git.** `src/UI/public/data/places/` is git-ignored. `build.sh`
    (new step 4/5) and `run.sh` build them with `build --only places` when the folder is missing, and every pipeline
    run rebuilds them as a dependent. They ship in the release bundle (O7).
  - The size warning is raised to 1 GiB, ADR-0037 is accepted, and the `PlaceIndicator.latest` doc comment is
    corrected: a gap there is still the latest value, without a rank.
- P, G and M merged:
  - only the ADR README, `ai_docs` and `PublishedArtifactTests` needed merging, and they merged cleanly;
  - `app.routes.ts` merged G's and M's routes cleanly.
- G: `/places/:id` with its sections, `lx-sparkline`, `utils/place-file.ts` and `testing/place-fixture.ts`. G's
  checks: web 452, i18n 842/842. The e2e tests for a county and a UAT wait for real place files.
- M: `/about`, a nav item and a disclaimer link, all from the catalog through `utils/methodology.ts`. M's checks:
  web 446, i18n 883/883, e2e 14/14. Privacy notes are found by words, since the catalog has no suppression field.
- To do after R and V: ties. The file gives tied values the same rank, but `rankAt` + position in the list gives them
  different ranks. Make the dossier and table ranks match the files.
- R merged (no conflicts):
  - God's Eye dossier, compare (≤ 6 places) and Explore's selected-place trend read place files, falling back
    without them;
  - `utils/place-file-profile.ts`, with a spec that checks it equals `placeProfile()` (ties, directions, gaps);
  - `placeProfile` ranks are now shared on ties;
  - a dossier link to the place page.
  - R's estimates: a UAT dossier from 174 MB (20.5 MB gzipped, 129 files) to 173 KB (37 KB); compare of 3 UATs on
    the age dataset from 81 MB to 0.5 MB. To be re-measured on real files. R's checks: web 448, e2e 80 + 1 skipped.
- Real tree: `build --only places` exit 0, 75 s, step `published`; 3,232 files, 455 MB on disk, git-ignored. The
  catalog lists `places`, and `changelog.json` was seeded with 135 entries (F). The merged web app type-checks, and
  299 specs of the merged areas pass.
- V merged:
  - `utils/distribution.ts` (`positionOf`, `percentileOf`, position and band-rank words) and `lx-distribution-strip`
    (ticks coloured by the map scale, the reference line, the selected place as a triangle, far-out values clamped by
    Tukey fences at 3 × IQR) in the map legend (Explore, God's Eye) and the end of Explore's entity panel;
  - band-rank words from the place file when its latest period is the one shown.
  - By hand: the `entity-panel` imports (G + V). R and V both injected `PlaceStore` into Explore (duplicate removed).
    `PlaceStore` now caches one request per place, so the trend and the position words share it (spec added).
  - V's checks: web 462, i18n 808/808.
- Q merged:
  - ratio inputs checked at start-up: every builder declares `IndicatorIds`, `RatioInputCheck` covers 218 inputs, a
    bad one exits 2 naming the spec, and a draft with an undeclared indicator fails its step;
  - credits in boundary GeoJSON, `entities.json` (contents type `geography`) and PMTiles metadata (`attribution`);
  - e2e `download-credits.spec.ts`; God's Eye feature-table counts as ICU plurals ("1 point", "N de puncte").
  - ADR-0025 and ADR-0031 amendments.
  - By hand: conflicts in `ai_docs/database.md`, the DI registration (Q's checked `PipelineRunner` factory + P's
    builder) and `PipelineRunner` (P's place steps + Q's `CheckDeclaredIndicators`); all kept both sides. Schemas and TS
    regenerated (no change).
- Ties everywhere: `rankMap()` in `utils/insights.ts` (1, 2, 2, 4) for Explore's ranking tables and `placeProfile`.
  The pipeline's percentile now uses the web formula ((of − rank) × 1000 exact, one division).
- `e2e/fixtures.ts` `DatasetEntry` has description/category/tags (the e2e type errors from wave 9's test change).
- The real tree after all merges builds; the type check, lint and 371 specs of the touched areas are green.
- Follow-up (G, clone `wave10/G2` of the merged tree): one set of rank words (V's) on the place page and in the
  dossier, the band rank in the dossier, real-data e2e and byte measurements. At the same time, the full pipeline
  build runs on the real tree, for Q's credits, F's changelog and the place files.
- **Owner, later the same day: the place files go into git after all.** The `.gitignore` line is removed, so
  `places/` shows as untracked for the owner to add. ADR-0037 now says "committed": ~3,200 files rewritten per
  changed dataset, about 88 MB compressed in history each time. The `build.sh`/`run.sh` steps stay as a rebuild only
  if the folder is missing; their comments and the size-warning comment are reworded.
- **Closed (2026-12-04).**
  - Full pipeline build on the real tree: exit 0, 19 min, 141 steps (85 published, 56 partial, 0 failed). It changed
    only what was intended: credits in the geography files and 3 overlay PMTiles, `changelog.json` (138 entries) and
    the place files. No dataset version changed.
  - `./build-test.sh`: .NET 727/727, web 71 files green, and three e2e strict-mode failures. All three were locators
    that the new elements made ambiguous, not app faults:
    - search's "…datasets and indicators" box also matched `combobox 'Indicator'` (now `exact`);
    - the entity panel's position list repeats the place name (the test now looks for the heading);
    - the legend's distribution strip repeats "Romania: x" (the test now looks for the `div.reference` line).
  - After the fix, e2e passed 100 and skipped 1 (2.9 min).
