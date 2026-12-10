# Web: colour, flags, accessibility

## What it is

How values are coloured (better or worse against a reference), source flags and coverage gaps, accessibility rules (WCAG 2.2 AA); motion in [web-motion](web-motion.md).

## How it works

- Traits (ADR-0048, wave 15): sensitive indicators use `SEQUENTIAL_NEUTRAL` (violet, hue 305; dark ≥ 3.24:1 on #191919),
  never the rating scale; categorical values the 8 `CATEGORICAL` slots in code order (9th+ `CATEGORY_OTHER`), labels printed everywhere;
  a catalog `ValueCategory.color` wins (PSD/PNL/USR/AUR/UDMR, ADR-0048 amendment; dark pair `OWN_COLOR_DARK`) and
  the rest then take only `BESIDE_OWN_SLOTS` (orange, pink, violet).
- Source flags (ADR-0009 amendment): `ObservationIndex.flag()`, `shared/analytics/flags.ts` (`valueFlag`, `flagLookup`, legend) and
  `lx-value-flag` (word + code on hover, neutral colours) in tables, map tooltips (`flagOf`), dossier, entity panel, CSVs,
  compare table and KPI cards. Every drawn series follows `shared/analytics/series-segments.ts` (UX wave 7, ADR-0080):
  a `seriesBreak` flag splits the line (no joining segment; a dashed tick, or the `markLine` "Break in series" on
  `lx-line-chart`) and says "Break in the series in <period>: <label>"; a period the frequency expects between two
  published ones (`missingPeriods`, `period-steps.ts`) is a gap that keeps its room on the axis ("No value for 2020"),
  but only a period the dataset publishes for some place (catalog `periods`: elections are no gap); another flagged
  value is a hollow point with its word. `lx-sparkline` (`shared/charts/sparkline/`) and `lx-line-chart`
  (`resolution`, `periods` inputs; runs after a break as a twin series `<id>:after-break`). Never a hard-coded code.
- Coverage gaps (ADR-0027, `shared/analytics/coverage-gaps.ts`): a flag with `coverageGap` ("none mapped in OpenStreetMap") keeps its
  value and flag but is left out of colour classes (`splitCoverageGaps` → `withCoverageGaps` → `ColorScale.gap`), ranks
  (`rankAt(…, gapCodes)`), verdicts and correlations; the map hatches it (`GAP_LAYER`, `hatchImage()`), the legend names it.
- Accessibility (ADR-0024, WCAG 2.2 AA): the map canvas is one tab stop (`role="application"`, keys in its description);
  Enter selects under the centre mark, N / P step by rank (`placeRequested`, `shared/map/map-places.ts`), a live region says
  value + rank; it re-checks the centre on the map's `idle` while the canvas is focused, so a place whose features
  render late is still said (once, only when it changed). The keys live in one list, `MAP_KEYS` (`shared/map/map-keys.ts`): the key handler (`mapKeyAction`), the
  canvas description, the hint on the focused map and the "Keyboard" control (under the zoom buttons; a non-modal
  dialog, also `?` on the map; Escape returns focus) all read it. Table views: Explore's `lx-geo-value-table` (`reference` → better/worse column; names are buttons), God's
  Eye "Show as table" (`?table=1`; bivariate: both values + "Map colour" thirds, `shared/analytics/bivariate.ts`, + `lx-feature-table` per overlay, whose row count God's Eye projects as an ICU plural with `lxFeatureCount`). Shell: skip link, `aria-current`, inert hidden nav; reduced motion (the period player then only steps, wave 11).
  Links to a new tab: `<a lxNewTab [href]>` (`shared/ui/new-tab-link`: target, `rel="noopener"`, open_in_new icon,
  hidden "(opens in a new tab)"); HTML strings (map attribution) use `newTabLink()` + `.lx-new-tab-icon`. Never meaning
  in a `title` alone: visible text / `aria-describedby`, or `matTooltip` on a focusable element.
  Table paginators: `TablePaginatorIntl` (`core/i18n/paginator-intl.ts`, per table) names them after the `caption`; the
  table's own polite live region says page and filter changes (the range label's is turned off).
- Dark mode (ADR-0040): `palette.ts` has `RATING_DARK`, `SEQUENTIAL_*_DARK`, `CATEGORICAL_DARK`, `NATURE_GREENS_DARK`,
  `NO_DATA_DARK`, `CHART_INK_DARK`, `MAP_INK_DARK` (each ≥ 3:1 on #191919; yellows shared; `BIVARIATE_DARK` lifts only "both high", 2.15:1 → 3.18:1; legend and map use `themedColor`). Scales stay in
  light colours; whatever draws passes them through `themedColor(color, theme)` (templates: a component `ink()`).
  New drawing code reads `COLOR_THEME` and uses `chartInk`/`mapInk`. Dark ramps are lifted, not reversed.
- Modelled values (ADR-0041) are labelled in words in the legend, tooltip, table and rows; colours and directions work
  as for observations, the reference being the country value of the same scenario and period.

## Gotchas / conventions

- Colour (`core/theme/palette.ts`, the only place with hex values): the rating scale `RATING`, 21 nuances dark red (worst) →
  yellow (10, neutral) → dark green (best), via `ratingColor(t)` / `ratingArm(side, n)`; grey `NO_DATA` = no data.
  Every map is coloured against a reference (`indicatorReference`, owner 2026-12-03): a rate (`aggregation: none`) vs
  its national value, a total (or a rate without one) vs the mean of the places shown (`AVERAGE_LABEL`). With a
  `direction`: better green / worse red (ADR-0015, `sense: 'better'`, thumbs). Without (`sense: 'above'`): higher =
  greens, lower = `BELOW_YELLOWS` (`aboveArm`), equal = `ABOVE_SAME`, arrows, words "Higher/Lower than …", never red.
  A cited target (`indicator.reference`, ADR-0057) replaces the national value (`ScaleReference.cited`); before its
  `inForceFrom` the worse side is `aheadArm` (amber/orange, ≤ 3 classes, ochre icon), never red; the legend links the act
  and keeps the national value in words; computed views and correlation dots keep the national value.
  Words via `comparisonText`, icon `verdictIcon`, icon colour `verdictClass` (`.lx-verdict-better|worse|lower`). The
  same rule colours legends, tooltips, the table column, the dossier (CSV `compared_with`, `reference_value`,
  `comparison`), dashboard bars (changes vs the average change) and correlation dots (an axis with a direction,
  else Y). Red only where a direction or a cited limit says worse (value bands `STATUS`, flood severity). Categorical
  slots (≤ 6) still follow an entity; `hue: "green"` overlays take `NATURE_GREENS`. CSS: `paletteTokens()`.
- Motion: [web-motion](web-motion.md); all off under `prefers-reduced-motion`, never carrying meaning.
- Cautions (wave 16 X, area `notes`): `traitNotes` adds "An indictment is not a conviction." to every justice
  indicator and "A programme's money is not a measure of need or of wrongdoing." to allocated, contracted or paid money
  (not executed), from traits only. The correlation panel prints each axis' notes once with their axes
  (`features/analytics/correlation/axis-notes.ts`) on screen, in the CSV and under the PNG.
