# Agent plan for the session of 2026-12-03 (wave 4: next tasks 1–3)

Started 2026-12-03 on the owner's request ("write the plan and start P–S, use agents"). Baseline: commit 3aea83a
("layers"), working tree clean. Same isolation as [agent-plan-2026-12-02.md](agent-plan-2026-12-02.md) §2: each agent
works in its own APFS clone in the session scratchpad (`P`, `Q`, `R`, `S`, plus a read-only `baseline`), never runs
git, e2e or `run.sh`, and leaves `ai_docs/status.md`, `handoff.md`, `index.md` and `Documentation/Roadmap/*` to the
main session, which merges three-way against `baseline`, regenerates the data with `build`, runs `./build-test.sh`
and checks the result in a browser. Free disk at the start: 56 GB.

## Agents

| Agent | Task (status.md "Next tasks") | Owns (writes) | Size |
|---|---|---|---|
| **P, UAT ids** | #1: the three malformed UAT ids (`RO__16365` Dârmănești, `RO93370` Dor Mărunt, `RO104635` Plătărești) become `RO_<SIRUTA>`; former ids published so old links still resolve; tests from the real SIRUTA rows. Backend small items if time allows: retry on TEMPO HTTP 500, `EurostatFlagTests` temp files. ADR-0023 if the id rule or the alias contract needs one | `Geography/*`, `GeographyReference`, geography contract in `Domain/Geography`, `Locatrix.Tests/Geography`, Tempo client retry, `EurostatFlagTests`; UI only where old ids are resolved (`services/` geography lookup) | S–M |
| **Q, downloads** | #1: every CSV/JSON/GeoJSON download carries the attribution and licence of each dataset it contains (Research/06), ODbL line included; `correlation-panel` takes its level from the catalog instead of `'nuts3'` | `utils/export.ts`, the download code in `dataset-detail`, `geo-value-table`, `place-dossier`, `compare-panel`, `correlation-panel`, `explore`, `gods-eye` (download functions only), their specs | S–M |
| **R, flags** | #2: flags in the Analytics compare panel, the trend charts (line chart) and the Dashboard; the 2012 GDP break marked on trend charts from a cited source, not hard-coded in the app | `utils/flags.ts`, `charts/line-chart`, `compare-panel` (display), `dashboard`, `kpi-card`, `entity-panel` trend; catalog field for series breaks if needed (ADR-0009 amendment) | M |
| **S, accessibility** | #3: keyboard use of the maps (God's Eye, Explore choropleth: focus, move between places, open the dossier/panel, zoom) and a table alternative to each map; WCAG 2.2 AA checks on the pages | `choropleth-map`, `gods-eye` (map interaction), `map-legend`, `bivariate-legend`, a new table-alternative component, their specs; ADR-0024 if needed | M–L |

Romanian localisation (#4) waits until P–S are merged: it changes nearly every template. Then one agent builds the
foundation (library, language switch, translated catalog fields, map labels per ADR-0019) and two or three translate
by component folder.

Files more than one agent may touch: `compare-panel` (Q: CSV; R: flags), `gods-eye` and `explore` (Q: downloads; S:
keyboard), `place-dossier` (Q: CSV), `interfaces/catalog.ts`, `Domain` contract records, `ai_docs/api.md`,
`ai_docs/angular-frontend.md`. Agents add their own parts and don't reorder or rewrite others'. `catalog.json` and
`build-report.json` are regenerated, never merged.

## Defaults taken while owner decisions are open (2026-12-03)

The owner said "start P–S" without choosing these; the main session took the conservative option. Each can be changed.
- **Malformed ids:** fixed, and the former ids kept as aliases so shared links keep working.
- **ODbL line in Analytics CSVs:** included. Every download names each dataset's source, attribution and licence (the
  ODbL requires the attribution anyway).
- **Ratio inheriting an input's flag:** not done. R only shows flags that are in the data; the decision stays open.
- **i18n approach: Angular `$localize`** (owner, 2026-12-03). One build per language (`en`, `ro`), each under its
  own base path; switching language loads the other build. No runtime translation library. Consequences for the
  foundation agent: `@angular/localize` (MIT, part of Angular), `i18n` locales in `angular.json`, `run.sh`/e2e serve
  both builds, the language switch keeps the current route and query, map labels follow the build's locale
  (ADR-0019), catalog texts from the pipeline need per-language fields; record it in an ADR.

## Progress

- 2026-12-03: clones made, P, Q, R, S started.
- R merged (no conflicts): flags in compare panel, trend charts and Dashboard KPIs; catalog `flags[].seriesBreak`
  (ADR-0009 amendment) drives the GDP 2012 break line. `ro-gdp-nuts3` regenerated in the real tree: the catalog
  change is only `seriesBreak: true` on GDP's `b` flag. Agent's checks: .NET 461, web 186 (e2e not yet run).
  R's open questions: flags in the Dashboard "Highest …" lists; break line hidden with its series in the legend.
- Owner (2026-12-03): flags in the "Highest …" lists too. Done in the main session: `lx-bar-list` items carry
  `flags`; a change names the period of each end's flag (`changeFlags()`: "estimated, 2015", "provisional, 2024").
- Q merged (one import conflict in `compare-panel`, both kept): `utils/download-credits.ts`; every download names
  sources, attributions, licences (own licence first, ODbL included), computed values and the disclaimer. CSVs: table
  first, then `#` note rows; JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`.
  Correlation level from the catalog (levels with boundaries both datasets share; `&level=` in the URL). Main session
  added per-place flag columns to the compare CSV. Web 210 passed, lint/format clean, production build OK.
  Q's open questions: an ADR for the download convention (ADR-0025, main session); credits inside the published
  overlay/observation files (pipeline); Excel's 1,048,576-row limit cuts the trailing notes of the largest CSVs;
  correlation at levels without boundaries. Hard-coded spots seen: `dashboard-config.ts` dataset ids,
  `atLevel('nuts3'/'lau')` in the dashboard, county/municipality wording in Explore, app name in templates.
- S merged (three append conflicts, both sides kept: ADR index, angular-frontend note, geo-value-table spec): ADR-0024;
  map canvas one tab stop, Enter selects under a centre mark, N / P step by rank, live region with value and rank;
  Explore tables get a better/worse column and name buttons; God's Eye "Show as table" plus `lx-feature-table` per
  overlay; skip link, `aria-current`, inert hidden nav, contrast, reduced motion; e2e `a11y-keyboard.spec.ts` (6).
  Web 237 passed after the merge. S's open questions: N / P keys; table state in the URL; both indicators in the
  bivariate table; the better/worse column in Explore's CSV; `@axe-core/playwright` (MPL-2.0, dev-only).
  Not fixed: title-only descriptions (overlays, stale status, disabled level), new-tab links unannounced, paginator
  labels, compare/correlation panels not audited.
- Owner (2026-12-03): the better/worse column goes into Explore's CSV too. Done in the main session: `verdict` and
  `verdict_meaning` columns when the table has a reference (web 239 passed).
- `./build-test.sh` green after R, Q, S and the three main-session changes: .NET 461, web 239, e2e 48 + 1 skipped.
- Owner (2026-12-03): N / P keys kept; `@axe-core/playwright` (MPL-2.0, dev-only) approved; God's Eye table state in
  the URL: `?table=1` (bad value → link notice, map shown). Web 242 passed.
- axe-core added (`e2e/a11y-axe.spec.ts`, 6 tests over every page). First run: one critical violation,
  `aria-required-children` on the compare panel's chip grid (the text input sat inside `role="grid"`); the input now
  follows the grid, as in Angular Material's current examples. All 6 pass, also with no places selected.
- Owner (2026-12-03): the bivariate God's Eye table lists both indicators. `lx-geo-value-table` takes `second`
  (value, flag) and shows "Map colour" per place (swatch + "high / low", full words in the hover text, the screen-reader
  text and the CSV `map_colour`); no better/worse column in bivariate mode (the colours show thirds); ranks follow the
  first indicator; the table scrolls sideways in the panel. The God's Eye table CSV now carries credits (ADR-0025) of
  both datasets: it had none (S and Q worked in parallel). Web 244 passed; axe passes on the bivariate table.
- P merged (two append conflicts, both kept: ADR index, `EurostatFlagTests` field): UAT ids are `RO_<SIRUTA>` for all
  3,181 (`SirutaRegister.UatId`, the source's `LAU` column no longer used for ids); a malformed id fails the geography
  step (`geo.id_malformed`); the three source rows are reported as `geo.lau_code` warnings; former ids published as
  `formerIds` on the entity (ADR-0023, ADR-0003 amendment) and resolved in God's Eye `place` and Analytics `places`.
  TEMPO retries HTTP 5xx (3 attempts, 5 s / 10 s, not timeouts); `EurostatFlagTests` cleans its temp folder.
  Dârmănești 16365 is in Argeș, not Bacău. Agent's checks: .NET 467, web 180, full build in its clone compared
  file by file with the baseline (only the ids differ). After the merge: .NET 468, web 246, lint/format clean; full
  pipeline build running in the working tree. P's open questions: `geo.lau_code` warning or info; keep the raw `LAU`
  value elsewhere; TEMPO retries in the build report; old links switch to the new id without a notice.
- Owner (2026-12-03): `geo.lau_code` is an info, not a warning (code, test, ADR-0023, api note changed; .NET 468).
  The rest as P chose: the raw `LAU` value only in `formerIds` and the info; TEMPO retries not in the build report;
  old links switch to the new id without a notice.
- Full pipeline build in the working tree after P's merge: exit 0, 70 steps; non-published steps the same 27 `partial`
  as in HEAD; 223 data files changed (as in P's clone); old ids only in `entities.json` `formerIds` and the quoted
  source values in the report; `seriesBreak` kept. `build --only ro-population-nuts3` refreshed the geography step
  (`geo.lau_code` now info). `./build-test.sh` started.
