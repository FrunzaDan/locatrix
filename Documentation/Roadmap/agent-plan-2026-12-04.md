# Agent plan, 2026-12-04 (wave 7: finish open work, roadmap workstream A)

Started 2026-12-04 at the owner's request ("start with it, use agents to split work"). Covers roadmap workstream A,
including wave B of [agent-plan-2026-12-03d.md](agent-plan-2026-12-03d.md).

Isolation works as before:
- each agent gets one APFS clone in the session scratchpad (`wave7/<agent>`);
- a read-only base clone (`wave7/base`) is taken at the same moment;
- the main session does the three-way merge, regenerates the data with a full build (Q2 touches every published
  file) and runs `./build-test.sh`.

## Agents

| Agent | Task | Owns (writes) | ADR |
|---|---|---|---|
| **K2**, Explore link and small fixes | Explore's period and selected place go in its URL. Wrong values fall back with `lx-link-notice`, as in God's Eye and Analytics. Also fix "1 județe" in the dashboard's `placeCount` (use the catalog's count forms, `catalog.levelCount()`) and make `formatOverlayDate` use `utils/format.ts` | `components/explore/*`, a new `utils/explore-url-state.ts` if needed, `components/dashboard/*`, `utils/overlay-format.ts`, their specs, `places.ro.xlf`, `maps.ro.xlf`, `e2e/explore.spec.ts` | ADR-0024 amendment: "Map keys" help and `?` |
| **Q2**, credits in published files | Every published observation file (single file, manifest and yearly parts) and every overlay GeoJSON carries its credits as top-level members: sources, attributions, licences, computed-value notes and the disclaimer, in the same shape as the downloads. Readers ignore unknown members. Then make the web downloads reuse them rather than add them twice | `Publishing/`, overlay and observation writers, `Locatrix.Domain` contract records, their tests, `utils/export.ts` + spec, `interfaces/*` (new optional fields), `services/static-data-source.service.ts` if needed | ADR-0025 amendment (and an ADR-0009 note if the observation contract changes) |
| **C**, correlation next steps | Log axes (only when every value is > 0; otherwise say why). A lag control: Y period = X period + k years, with r for each k. % change between two periods, computed in the browser and marked as computed (owner approved; ADR first). Bubble size by population. Correlation at levels without boundaries (a scatter needs no map) | `components/correlation-panel/*`, `components/charts/scatter-chart/*`, `components/charts/scatter3d-chart/*`, `components/analytics/*`, `utils/correlation-*.ts` (not `correlation-templates.ts`), `utils/analytics-url-state.ts`, `utils/stats.ts`, specs, `data.ro.xlf`, `e2e/analytics-url.spec.ts` | **ADR-0030**: values computed in the browser |
| **R**, ratios and the dwelling break | New datasets: education spend per pupil; capital and EU-project shares of spending; transfers per capita; UAT area and density per km²; health spend per capita (UAT and county where inputs allow). Flag the dwelling-stock 2020/2021 break per value (`seriesBreak`). Hand-check the values and suggest correlation examples (r, ρ, n) for the main session | `Derived/`, `Datasets/` (new builders, the `TempoLocalityBuilder` dwelling-stock spec), `BusinessLogicDependencyInjection.cs`, `Localisation/ro/*.json`, `Sources/SourceRegistry.cs`, their tests, `Documentation/Research/01-data-sources.md` | ADR-0031 only if the area dataset needs one |

## Rules for every agent

- Work only in your own clone. Use absolute paths inside it. Never touch the real tree or another clone.
- No git, no e2e, no `run.sh`. You may write e2e specs; the main session runs them.
- Leave `ai_docs/status.md`, `handoff.md`, `index.md` and the roadmap alone. Do update the concept notes for your
  area (`ai_docs/api.md`, `angular-frontend.md`, `database.md`), kept short.
- Follow the project rules: no invented numbers; computed values are marked; source problems are reported;
  no hard-coded country or levels; every new text in Romanian (`ai_docs/i18n.md`; catalog texts through
  `Localisation/ro/*.json`).
- Run your own checks:
  - pipeline agents: `dotnet build` and `dotnet test` in `src/API/LocatrixApi`, plus `build --only <ids>` in
    your clone with values checked by hand;
  - UI agents: `npm test`, `npm run lint`, the format check and `npm run i18n:missing` (zero missing) in
    `src/UI`, plus `npm run build` (en and ro).
- Report: the files changed, the checks you ran and their results, the values you checked, and anything left
  open or needing an owner decision.

Main session after the merge:
1. Run a full pipeline build in the real tree.
2. Add correlation examples from R's suggestions.
3. Run e2e and the full `./build-test.sh`.
4. Update `status.md`, `handoff.md` and the history.

## Progress

- 2026-12-04: plan written; baseline `./build-test.sh` started on the working tree.
- Baseline `./build-test.sh` green: .NET 497, web 366, e2e 74 passed + 1 skipped. Clones `base`, `K2`, `Q2`, `C`, `R`
  taken at the same moment (session scratchpad `wave7/`); the four agents started.
- K2 merged (16 files, no conflicts): Explore `?period=&place=` (former ids resolve; bad values → `lx-link-notice`;
  URL rewritten once data loaded, also on opening), ADR-0024 amendment (Map keys help, `?`), dashboard "1 județe" via
  `catalog.levelCount()` (+ `levelCount` fallback uses the level name for "one"), `formatUtcDate` in `utils/format.ts`.
  Agent's checks green (web 384, lint, format, i18n 716/716, en+ro build). Open: `geo-value-table` `countOne` /
  `matchesOne` have the same plural-noun bug (main session); Explore's category filter and drill tab not in the link;
  watch `i18n.spec.ts` "old links" (`level=lau`) in e2e.
- Main session: `geo-value-table` takes `entityLabelOne` (singular) for a count of one; Explore passes the shown
  level's and the fine level's names ("1 county", not "1 counties" / "1 județe"); without it the plural stays. Spec
  added; web 385, lint, format, i18n 716/716. Not done: God's Eye `feature-table` counts ("1 points", no "de" after 20+
  in Romanian; owner's "de" decision, O1).
- Q2 merged (20 files, no conflicts): credits as top-level members (English) in every observation file, manifest,
  yearly part and overlay GeoJSON (`PublishedCredits`, fixed member order); credits are hashed with the rows, so every
  version changes once on the next full build and stays stable after (two runs byte-identical); an artifact's own
  `licence` is now `{id, name, url}`; `credits.source_unknown` warning; downloads reuse the file's credits on `/en/`
  and write localised ones on `/ro/`; a .NET test keeps the pipeline's wording equal to `download-credits.ts`.
  ADR-0025 amendment + ADR-0009 note; README rows for 0024/0025 mention the amendments. Real tree after K2 + Q2: .NET
  505. Open: boundaries, `*.pmtiles`, `entities.json` carry no credits; an e2e check of the `/en/` JSON download.
- R merged (13 files, `ai_docs/api.md` three-way merged with Q2): `ro-local-budget-education-per-pupil`,
  `-health-per-capita`, `-transfers-per-capita`, `-spending-shares`, `-county-council-ratios`, `ro-uat-area` (ANCPI
  polygons in EPSG:3035; country 238,393.88 km² vs INS AGR101B 238,390.71, +0.001 %), `ro-population-density` (2011–
  2026); `InputIndicator.Plus` (sums of lines), `SnapshotDenominator`; SCL103D from 1992; dwelling stock 2021 flagged
  `census_rebased` (`seriesBreak`), carried by its ratio; ADR-0012 amendment (no ADR-0031). Agent: .NET 514, hand checks
  by an independent script. Real tree after K2 + Q2 + R: build clean, .NET 520/522 — the 2 `CatalogLocaliserTests`
  read the published catalog, which still has R's old English note; full pipeline build started to regenerate it.
  Open for the owner: what local budgets pay for education (descriptions say "local-budget spending only");
  "Subvenții" 2007–2014 read as 42.02; density from 2011; dwelling stock before 2015 (LOC101B has 1990–); publish
  INS's AGR101B land fund per UAT as "official area"?
- C merged (25 files; ADR README and `angular-frontend.md` three-way merged, no conflicts): ADR-0030 (values computed
  in the browser), % change between two periods on any correlation axis (`xfrom`/`yfrom`/`zfrom`; marked "computed"
  in label, reading, tooltip and CSV), log axes (`logx/logy/logz`; r, R² and trend on log10 values, said so), lag
  control (`lag=k`, ±10 years, r/ρ/n per k, 2D), dot size by population (`size=1`, `countryContent.populationIndicators`,
  2D), any level with ≥ 3 places. ADR-0028's last line now points to ADR-0030. Real tree after all four: web 416 (54
  files), lint, format, i18n 774/774. Open for the owner: order of the population indicators, the ±10-year limit.
- Main session: 3 correlation examples from R's scouting (county, 2024): `vat-where-own-revenue-is-low` (own revenue
  vs VAT amounts per inhabitant), `health-spending-and-beds`, `spending-per-pupil-and-results` (a "no clear link"
  example); R's density vs 65+ left out (`are-villages-older` already asks it). 15 texts in `data.ro.xlf`; i18n
  789/789; web 416, lint, format clean. Full pipeline build running in the real tree (Q2's credits change every file).
- Full pipeline build in the real tree: exit 0, 18 min, peak RSS 3.1 GB; 78 steps, 44 published, 34 partial, none
  failed or stale; 66 datasets, 460 indicators, 8 overlays. Against the pre-wave report only the 7 new steps differ
  and `ro-school-population` (CERNELE 1992–1995 unmatched, `geo.unmatched`, as R reported). Full `./build-test.sh` started.
- Full `./build-test.sh` after wave 7: green. .NET 522, web 416 (54 files), `i18n:missing --strict` 789/789, e2e 80
  passed + 1 skipped. Wave 7 done; status.md, handoff.md and history.md updated.
