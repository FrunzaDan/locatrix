# Agent plan, 2026-12-05 (Analytics wave: more examples, cases that move)

Owner (2026-12-05): "bring improvements to the analytics page. show more templates, make it more interesting. add
some animations while showing the cases (up down), add more interesting stuff, even if it is uncomfortable but real
data". Status: **running** (owner's go). Web only plus template content; no pipeline run. Protocol:
`ai_docs/agent-waves.md`; questions taken at the recommendation, **assumed**.

## Owner questions (assumed)
1. "Uncomfortable but real": **yes, sensitive indicators may be examples** (crime and justice counts, emigration,
   deaths, poverty, turnout) within ADR-0048: no direction, no rank, no justice × civic pair, no categorical axis,
   aggregates only, and the cautions (`traitNotes`) shown. Texts ask and point, never state a result.
2. "Animations while showing the cases (up down)": **stepping through examples moves the case up or down (slide),
   the scatter's dots move to their new places (ECharts universal transition), and Compare gets places moving up and
   down in rank over the years** — no number ever animates through values that are not the data.

## Agents (ports 4521–4524; briefs in the session scratchpad `wave-an/briefs/`)
| Agent | Model | Work | Owns |
|---|---|---|---|
| T | Opus | ~20 new correlation examples from published data (checked: enough places with both values, rules), themes on all | `environments/correlation-templates.ts`, `utils/correlation-templates.ts` (+ spec), `e2e/correlation-templates.spec.ts`, area `templates` |
| C | Opus | Correlation tab: example gallery by theme, step through cases (↑/↓, up/down slide), dots morph between cases, "surprise me" | `components/correlation-panel/*`, `components/analytics/*`, `components/charts/scatter-chart/*`, `components/charts/echarts-setup.ts`; new area `analyticsUx` |
| S | Opus | Searchable indicator picker (autocomplete combobox); also replaces Explore's and God's Eye's inline selects (approved mid-wave) | `components/indicator-select/*`, `utils/indicator-search.ts`, the picker lines of `explore.component.html` and `gods-eye.component.html` (+ their e2e), new area `pickerUx` (+ its `angular.json` line) |
| R | Sonnet | Compare tab: ranks over the years (bump chart, places moving up/down), biggest risers and fallers | `components/compare-panel/*`, new `components/charts/rank-chart/*`, `utils/rank-*`; new area `compareUx` |

Phase 0 (main session): `CorrelationTemplate.theme?` + `CORRELATION_THEMES` (constants), `utils/correlation-themes.ts`
(labels, area `templates`), areas `analyticsUx`, `compareUx` (empty files build fine now that the Angular cache is off).

## Progress
- **R merged** (2026-12-05): taken 4, new 7, conflicts 0. Compare: Values | Ranks switch (ranked, observed
  indicators only; a sentence otherwise), bump chart (rank 1 on top, points at real periods), movers cards (up/down
  slide, palette rules), Play (period by period; reduced motion steps), rank table and CSV. Agent: web 146 files /
  1111 tests, i18n 1515/1515, e2e 27 passed (compare-ranks, a11y-axe, a11y-keyboard, analytics-url, i18n); Ranks
  button pressed ~5 ms, chart ~26 ms after. Open: view not in the URL; rank computation on the main thread for big
  levels (not measured); dark-theme contrast of mover colours checked by the palette only. Main session fixed a lint
  error of its own Leave fix (`gods-eye.component.ts` unused destructuring).
- **T merged** (2026-12-05): taken 5, conflicts 0. 67 correlation examples (28 new: 22 two-indicator, 3 with `z`,
  3 with `yFrom`, 4 two-source with the 45° line), every example themed. Each new one checked on published data
  (n, r, ρ, partial r) before it went in; none states a number. Sensitive ones (thefts, convictions, domestic
  violence, turnout vs away/age, deaths vs hospital distance, emigration, infant deaths) carry caveats and keep
  ADR-0048 (no justice × civic pair, no names). Dropped: dwellings INS vs census (identical), the annulled 2024
  presidential first round. Agent: web 1101 tests, i18n 1623/1623, e2e correlation-templates + a11y 16 passed. Open:
  Romanian texts need a native review; Eurostat births residence definition not verified; e2e finds two-source
  examples by title (prefer C's `data-example`). Main session: spec 13 passed and i18n strict clean after merge.
- **S merged** (2026-12-05): taken 10, merged 1 (`gods-eye.component.ts`), new 5, conflicts 0. `lx-indicator-select` is a
  searchable autocomplete on Explore, God's Eye (layer, compare; `noneLabel`) and Analytics (Compare, Correlation X/Y/Z):
  folded, ranked search over name/dataset/category/unit/tags with marked words, recently used (5), drawn in steps (60
  rows, more on scroll/↓). Full list (1,403 indicators) used to block ~1.4 s on open; now no slow click. Typing: main
  thread median 22–68 ms per key under load. Initial bundle +12 B. Agent: web 1122 tests, e2e 87+17 passed. Main
  session after merge: web 148 files / 1142 tests, lint clean on merged files, i18n strict clean; ai_docs
  web-structure, i18n (UX + analytics areas), e2e-tests updated. Open: Home/End move in the list while open; Safari
  group headings; Category select could become a chip inside the picker.
- **C merged** (2026-12-05): taken 8, merged 1 (`web-analytics.md`), new 10, conflicts 0. Correlation tab: searchable
  examples gallery (theme chips with counts, badges 3D / % change / Two sources / Sensitive, `data-example` ids),
  stepper (Previous ↑ / Next ↓ / Surprise me, keys on cards, live "Example 3 of 12 in Health"), case box slides in
  the direction of travel, 2D chart held while the next case loads and dots move per place (ECharts
  `UniversalTransition`, echarts chunk +19.8 kB raw / +7.7 kB gzip; reduced motion jumps), places furthest
  above/below the trend (sensitive: only the chart's ≥ 2 SD outliers, A–Z, "not ranked"; sensitive two-source
  omitted). Click to case box at rest 6–32 ms (before 119–327 ms). Agent: web 1117 tests, e2e analytics-gallery 5,
  correlation-templates 4, 55 others passed. Fixed: axe hang from animations in a closed `<details>`. Open: theme
  not in the URL; no `shuffle` icon; 3D tab has no dot motion or up/down lists.
- **Gate and fixes** (2026-12-05, main session): first full gate 9 e2e failures under load (all pass alone). Fixed: the
  gallery's place-link test read the previous view's list (now waits for the link to apply); response-time specs
  (`gods-eye-response`, `indicator-picker`, `analytics-gallery`) run in their own Playwright project `timing`, one
  worker, after the rest (`build-test.sh` runs `--project=desktop` then `--project=timing`); place-sections and
  representation marked `test.slow()` (place pages grew from ~36k to ~47.5k elements since the UX wave, mostly source
  chips; load time unchanged, h1 ~120 ms). Second gate: timing 20/20; 5 desktop failures from a ~20 s burst of 404s on
  existing files (pass alone); the fixture now names the file of a "Failed to load resource" error.
  e2e fixture type: catalog sources carry `name` (tsc on e2e was failing on `sources-links.spec.ts`).
- **Overlay switch bug** (owner report, 2026-12-05): switching an overlay off left it drawn; on again, it flickered.
  Cause: `syncFeatureLayers` took the "only features changed" path (ADR-0051, moving trains) for a shorter or empty
  list, because `every` on the new list passes. Fix: `onlyFeaturesChanged` (same length, then each layer same or
  data-only), unit tests, and `overlays.spec.ts` checks the map's credit goes on switch-off and comes back on
  switch-on (fails on the old build). From commit f2da0e2, not this wave.
- **Third gate green** (2026-12-05): build, .NET, lint, i18n, web 151 files / 1163 tests, e2e desktop 216 passed
  (2 skipped, network), timing 20 passed. Real-browser check (GPU Chrome, dev server): gallery, search, case, places
  far from the line (sensitive: A–Z, "not ranked"), Ranks, picker; no console errors.
- **Ranks for the only place of a level** (main session, after the browser check): Compare opens on the country, and
  Ranks said "rank 1 of 1, No change in rank". Now a place alone at its level is not ranked; with only such places
  the view says ranks need counties or municipalities, otherwise the note names them. 2 unit tests, 2 ro units
  (`compareUx.rank.onlyAlone`, `compareUx.rank.alone`). Checked: web 1169 tests, build, e2e compare-ranks,
  analytics-url, a11y-axe, i18n 21 passed; seen in the browser.
- **Shorter test runs** (owner chose 2 and 3 of 4, 2026-12-05): `correlation-templates.spec.ts` split into a size
  check plus 6 + 2 parts by position (longest test 2.6 min → 35 s; file ~3.5 min → 59 s alone); `e2e/affected.mjs`
  picks the browser specs uncommitted files can affect (import graph up to the pages, then the specs that open
  them; shared files → all), run by `npm run e2e:changed` and `./build-test.sh --changed`. Not done: slimmer place
  pages, one axe pass per page type.
