# Agent plan, 2026-12-04 (wave 11: time, per-capita, take-away, dashboard)

Roadmap workstream D: D5 time, D4 per-capita / per km², D7 take it away, D10 dashboard. Also one wave 11a follow-up,
the build-report sidecar (owner, 2026-12-04). Protocol, scripts, ports and report format: `ai_docs/agent-waves.md`.
Status: **decided** (owner, 2026-12-04: "yes, your recommendations" to all six questions). ADR-0030's amendment
records questions 1–3. Phase 0 and the wave run in the next session.

## What the catalog already gives (measured 2026-12-04)

- Every indicator has `aggregation`: `sum` (607 of 998: persons, lei, units, beds, vehicles…) or `none` (391: %,
  rates, "per 1,000 inhabitants", years). So "this is a count that can be divided by population or area" is already
  known. Roadmap B4 (concept keys) is **not** needed first.
- The population indicator per level is in `APP_CONFIG.countryContent.populationIndicators` (pipeline:
  `ICountryPack.PopulationIndicators`):
  - UAT: `ro-population-uat/population_domicile`, every year 1992–2026, one 5 MB file;
  - county: `ro-population-nuts3`;
  - 2021: census residents.
- Area: `ro-uat-area/area_km2` at UAT, county and country (`derivedLevels`). There is none for the development regions.
- ADR-0030 already allows values computed in the browser (% change), marked as computed, and says per-capita and
  density "follow the same rules and are added to this list by an amendment".
- Explore and God's Eye load one period at a time; datasets split per year load only the years shown (ADR-0009).

## Owner questions: answered 2026-12-04 (the first option of each)

1. **O6: per-capita and per km² computed in the browser?**
   - **Yes: an ADR-0030 amendment.** Only for `aggregation: sum` indicators; never for a population or area indicator
     itself. Marked "(computed)" everywhere, as % change is.
   - Or pipeline only: a ratio spec per indicator, ~600 new datasets.
2. **Which population, and which year?**
   - **The level's first published population indicator (domicile for UATs), and the same year as the value.** When
     that year is missing, use the latest earlier year, and name it in the label ("per 1,000 inhabitants, population
     2024 (computed)"). A select offers the other population indicator when the level has two.
   - Or the same year only, leaving the place out otherwise.
3. **Colour scale while playing through time?**
   - **One fixed scale over the whole range played, said in the legend**, so a colour means the same value in every
     year.
   - Or a scale per period: shows the spread better, but colours can't be compared across years.
4. **Biggest movers on the Dashboard?**
   - **Featured indicators at county level, between the last two periods, computed and marked** (small files).
     UAT-level change lives on the change map (H).
   - Or a summary file published by the pipeline, which would also cover UATs.
5. **Embed route?**
   - **Yes, maps only:** `/embed/map?…` with the legend, the credits and a link to the full view; no other chrome; no
     tracking. Hosts must allow framing; that goes into workstream E.
   - Or not now.
6. **What a PNG shows:**
   - **the map or chart as on screen, plus a footer drawn into the image:** title, period, legend, "computed" when it
     applies, the sources' attribution, the basemap's attribution and the disclaimer's short line;
   - or the map alone, with the credits in a separate text file.

## Phase 0 (main session, before the clones; ~1–2 h on Opus)

Goal: every agent writes in its own files, and the two large pages (`explore.component.ts`, 1,079 lines;
`gods-eye.component.ts`, 1,956 lines) are edited only here. **Acceptance:** with the view on "published", nothing
changes. Every spec and e2e test stays green, and `./build-test.sh` runs before cloning.

### 1. The value-view seam (`utils/value-view.ts`, + spec)

Today Explore reads the observation index directly in about six places, and God's Eye in about five:
- Explore: map `values` (~l. 480), county rows (~l. 520), UAT rows (~l. 555), country flag and value (~l. 594–608),
  legend title (~l. 746), CSV (~l. 853, 1051);
- God's Eye: `valuesAt` ~l. 607/726, country value ~l. 616, flags ~l. 1079, legend title ~l. 660.

Phase 0 routes all of them for the **main indicator** through one object:

```ts
export type ValueView =
  | { readonly kind: 'published' }
  | { readonly kind: 'change'; readonly from: string }                // W
  | { readonly kind: 'perCapita'; readonly population: IndicatorRef }  // P
  | { readonly kind: 'perArea' };                                      // P

/** What the page has loaded; `extra` holds the other indexes a view asked for (population, area, the `from` year). */
export interface ViewInputs {
  readonly dataset: DatasetEntry; readonly indicator: IndicatorEntry; readonly level: string;
  readonly period: string; readonly countryCode: string; readonly placeIds: readonly string[];
  readonly index: ObservationIndex; readonly extra: ReadonlyMap<string, ObservationIndex>;
}

export interface ViewedValues {
  readonly view: ValueView;
  readonly unavailable: string | null;      // why this view can't be shown here (then the page falls back to published + notice)
  readonly computed: boolean;
  value(placeId: string): number | undefined;
  flags(placeId: string): readonly string[]; // words, with the period when computed ("provisional, 2024")
  values(): ReadonlyMap<string, number>;     // what the map colours
  readonly countryValue: number | undefined; // the colour reference (computed the same way when computed)
  readonly label: string | null;             // added to legend title / table header, e.g. "% change 2020–2024 (computed)"
  readonly unit: string; readonly decimals: number;
  readonly csvColumns: readonly CsvInputColumn[]; // input columns (both ends, population, area)
  readonly notes: readonly string[];         // CSV notes, reading, PNG footer: formula, inputs, counts left out
}

/** Which other datasets and years the view needs loaded (the page loads them through `ObservationStore`). */
export function viewNeeds(view: ValueView, d: { dataset; indicator; level; period }, content: CountryContent): readonly { datasetId: string; years: readonly string[] }[];
export function viewValues(view: ValueView, inputs: ViewInputs): ViewedValues;
```

- The published branch is implemented in phase 0 and returns exactly what the pages read today.
- `change`, `perCapita` and `perArea` return `unavailable: 'not built yet'`, and the control hides them until each
  agent's branch exists. The branch functions sit in their own files, `value-view-change.ts` and
  `value-view-per-capita.ts`, created empty with their exported signatures.
- God's Eye's second (bivariate) indicator stays published: the control is disabled with a short reason while a
  second layer is shown.

### 2. The control and the URL

- `components/value-view-control`: a `mat-select` "Values: As published / Change since … / Per inhabitant / Per km²",
  plus a "since" period select (W) and a "population" select (P) in their own `@if` blocks. Inputs: the options each
  branch reports as available. Output: `ValueView`.
- It is placed in Explore's side panel under the period select, and in God's Eye's layer panel.
- URL (both pages' url-state utils and `checkLink()` notices): `view=published|change|capita|km2`, `from=<period>`,
  `pop=<dataset>/<indicator>`. Defaults are omitted. A bad value falls back to published, with the bad-link notice.
- The pages load `viewNeeds(…)` together with the main dataset (`ObservationStore`), so a view's inputs come with the
  same loading state.

### 3. The play slot

- `components/period-player`: an empty standalone component with inputs `periods: readonly string[]` and
  `period: string`, and output `periodChange`.
- It is placed next to the period select on both pages and emits into the same signal the select writes.
- A `fixedScale` hook for H: both pages take their colour breaks from a `scaleValues` signal, which phase 0 sets to
  today's values and H will set to every value of the range played.

### 4. Shared files

- Translation areas `time`, `perCapita`, `exports`, `dashboard`: empty `src/locale/<area>.ro.xlf`, listed in
  `angular.json` and in `ai_docs/i18n.md`'s area list.
- Route `embed/map` in `app.routes.ts`, lazy, outside the shell layout (check how the shell wraps routes), pointing to
  an empty `components/embed-map`.
- An image-export slot: an empty `lx-image-export` button component, placed on Explore's map, God's Eye's map, each
  Analytics chart card and the place page's sparkline block (E fills it).
- `ai_docs/build-and-run.md` trimmed to ≤ 60 lines.
- `ai_docs/agent-waves.md`: ports 4421–4427 for R, H, W, P, E, Q, B.

### 5. Then

1. `./build-test.sh` green.
2. `tools/agents/wave-clone.sh <scratchpad>/wave11 R H W P E Q B`.
3. One brief per agent: its row below plus `agent-waves.md`'s rules, its port and the phase 0 files it fills.
4. Launch R, H and W on Opus, and P, E, Q and B on Sonnet.
5. Merge in the order R, H, W, P, B, E, Q with `tools/agents/merge-agent.sh`.
6. Real tree:
   - copy each clone's `data/raw` into the real cache;
   - `build` (R changes the report; a no-change build must still keep every step);
   - `./build-test.sh`;
   - update the docs.

## Agents

| Agent | Model | Task | Owns | Port |
|---|---|---|---|---|
| **R**, report sidecar | Opus | Move each step's source file lists (most of the 5.7 MB `build-report.json`, ~2,730 TEMPO queries) to `build-inputs.json` next to the report (committed, not read by the app). ADR-0038 fingerprints read it, and old reports without it still work (a step without its sidecar entry runs once). Acceptance: no-change `build` still keeps every step and is byte-identical; report back near 2.9 MB; Data operations page unchanged. ADR-0038 amendment | `Pipeline/StepFingerprint*`, `Domain/Build/*` (sidecar record), `Publishing` report writer, tests | 4421 |
| **H**, play through time (D5) | Opus | `lx-period-player`: play/pause, step back/forward, speed, loop; keyboard (Space, ←/→ when focused) and a live region saying the period. Reduced motion: no autoplay, step only. Loads the years ahead before showing them (progress; a cap with a notice past N files or MB). Colour scale fixed over the range (question 3) in the legend and the map. Explore and God's Eye; the URL keeps only the shown period (no autoplay from a link). e2e: step through 3 periods on both pages | `components/period-player/*`, `utils/period-range.ts`, the slot's wiring, `time.ro.xlf` (play texts), `e2e/period-player.spec.ts` | 4422 |
| **W**, change map (D5) | Opus | The `change` branch of `viewValues`: % change from `from` to the shown period with `utils/computed-values.ts` (ADR-0030: base ≤ 0 or missing left out and counted, flags of both ends). Colours as every map: with a direction, better = green and worse = red; without one, green above and yellow below the country's change; grey no data. Legend, table, tooltip, dossier and CSV marked "(computed)" with both inputs. A "from" period select in the control. e2e on both pages | `utils/value-view-change.ts` (+ spec), the control's change options, `time.ro.xlf` (change texts), `e2e/change-map.spec.ts` | 4423 |
| **P**, per-capita / per km² (D4) | Sonnet | The `perCapita` and `perArea` branches (questions 1, 2): only `aggregation: sum`; not for population or area indicators themselves; scale picked so values read well and named in the label; the population select when two exist; year rule; left-out counts; colours vs the country's computed value; CSV with inputs and formula. The About page lists the new computed kinds (its methodology list). e2e | `utils/value-view-per-capita.ts` (+ spec), control options, `perCapita.ro.xlf`, About list lines, `e2e/per-capita.spec.ts` | 4424 |
| **E**, PNG exports (D7) | Sonnet | "Download image" on Explore's map, God's Eye's map, Analytics' charts and the place page's sparklines: MapLibre canvas (`preserveDrawingBuffer` only while exporting, or a render then `toDataURL`), ECharts `getDataURL`; a footer drawn on a canvas (question 6). Tainted canvas: check that the basemap and tiles allow CORS, and say in a notice if they don't. Pure layout in `utils/image-credits.ts` (unit tests). No new package without a licence check | `components/image-export/*`, `utils/image-credits.ts`, buttons on the four views, `exports.ro.xlf`, `e2e/image-export.spec.ts` (download event, PNG size > 0, footer text via a test hook) | 4425 |
| **Q**, print report + embed (D7) | Sonnet | The place page prints as a report: print CSS, the headline values, values by category, credits, date and link, nothing interactive. `/embed/map` (question 5): map, legend, credits, a "view on Locatrix" link; params as Explore's; axe passes; no shell. Docs: the embed snippet on the About page | `components/embed-map/*`, `place-page` print styles, `exports.ro.xlf` (own ids), `e2e/embed-map.spec.ts`, `e2e/place-print.spec.ts` (`page.emulateMedia({media:'print'})`) | 4426 |
| **B**, dashboard rework (D10) | Sonnet | Category tiles (count of datasets/indicators per category, latest period, coverage of the level's places), "Recently changed" kept, the newest datasets, **biggest movers** (question 4: featured indicators at county level, last two periods, through the `change` branch rules: computed and marked, better/worse words only with a direction). Every number from the catalog or published files | `components/dashboard/*`, `utils/dashboard-*.ts`, `dashboard.ro.xlf`, `e2e/pages.spec.ts` dashboard lines | 4427 |

Overlaps, merged by hand:
- W and P share `lx-value-view-control`: each adds options in its own block, laid out in phase 0.
- B reuses W's change rules: B imports `value-view-change.ts`. If W isn't merged yet, B writes against the phase-0
  signature, and the main session merges W first.

Merge order: R, H, W, P, B, E, Q.

## Rules

As in `ai_docs/agent-waves.md`, plus:
- Every value shown is published, or computed by an ADR-0030 formula and marked. Colours: red only for worse.
- Any value the screen shows is also in its CSV, PNG footer, print and embed, with its credits.
- Performance: H and W report bytes loaded for a 10-year play and a change map at UAT level.

## Acceptance

- Explore and God's Eye can:
  - play through every period (fixed scale);
  - show a change map between any two periods;
  - show per-capita and per-km² views;

  each marked as computed where it is, in the legend, table, tooltip, CSV and PNG.
- PNGs of maps and charts carry the credits; the place page prints cleanly; `/embed/map` passes axe.
- The Dashboard shows category tiles and county movers, computed and marked.
- `build-report.json` back near 2.9 MB; a no-change `build` still keeps every step.
- `./build-test.sh` green; `npm run i18n:missing -- --strict` green.

## Progress

- 2026-12-04: planned and decided (ninth session, after wave 11a); ADR-0030 amended; phase 0 specified.
