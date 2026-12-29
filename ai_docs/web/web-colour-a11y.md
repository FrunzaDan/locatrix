# Web: colour, flags, accessibility

Read when: you colour a value, show a flag, or touch accessibility.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

How values are coloured (better or worse against a reference), source flags, series breaks and coverage gaps, and
the accessibility rules (WCAG 2.2 AA, ADR-0024). Motion: [web-motion](web-motion.md).

## Colour (`core/theme/palette.ts`, the only place with hex values)

- **The standard (ADR-0095)**: a colour of a value is dark red → red → orange → yellow → green → dark green, nothing
  else; other hues only name things. `core/theme/colour-standard.spec.ts` fails on any other use: fix the colour, never
  widen its lists without the owner.
- Counts and sizes without a reference: `SEQUENTIAL` (yellow → dark green, 7 steps). Bars take the map's `colorFor`.
- Every map is coloured against a reference (`indicatorReference`, owner): a rate vs its national value; a
  total (or a rate without one) vs the mean of the places shown. Rating scale `RATING` (21 nuances, red worst →
  yellow neutral → green best); grey `NO_DATA` = no data.
- A total of something bad (ADR-0097, sense `burden`: divorces, deaths): red above, green below, but words, arrows and
  ranks stay higher/lower. Ranks take `rankDirection(indicator)`, never `indicator.direction`.
- With a `direction` (ADR-0015): better green, worse red. Without: higher greens, lower `BELOW_YELLOWS`, never red.
  A cited target (`indicator.reference`, ADR-0057) replaces the national value; before its `inForceFrom` the worse
  side is amber (`aheadArm`), never red. Red only where a direction or a cited limit says worse.
- A map of two indicators (`shared/analytics/bivariate.ts` `bivariateColors`, 3 × 3 thirds) keeps the scheme: the first
  indicator gives the hue (red → green with a better side, else yellow → green), the second makes it darker; only the
  second rated: it gives the hue; both rated: dark red both worse, dark green both better. `bivariateColorText` says it.
- Categories of a map layer: `severity` 1–3 (a source ranks them by danger: red side) or `rating` -2…2 (a standard ranks them from bad to good:
  dark red → dark green, ADR-0140), through `overlayColors`; else naming colours.
- The same rule colours legends, tooltips, tables, the dossier, dashboard bars and correlation dots; words via
  `comparisonText`, icon `verdictIcon`.
- Traits: identity and civic data use `SEQUENTIAL_NEUTRAL` (violet, `hasNeutralColours`, ADR-0048); crime and justice are
  red when high, unranked (ADR-0098); categorical
  values the `CATEGORICAL` slots, or a catalog `ValueCategory.color` (parties) with the rest on `BESIDE_OWN_SLOTS`.
  Read traits through `shared/indicators/indicator-traits.ts`. `traitNotes` adds the justice and money cautions.
- Dark mode (ADR-0040): `*_DARK` palettes (≥ 3:1 on #191919); scales stay in light colours and drawing code passes
  them through `themedColor(color, theme)`; new code reads `COLOR_THEME` and uses `chartInk`/`mapInk`.
- Modelled values (ADR-0041): labelled in words; reference = country value of the same scenario and period.

## Flags, breaks, gaps

- Source flags (ADR-0009): `ObservationIndex.flag()`, `shared/analytics/flags.ts`, `lx-value-flag` (word + code) in
  tables, tooltips, dossier, CSVs and cards. Never a hard-coded code. It is a link to its meaning (ADR-0122: `flagLink`,
  `flagMeaning()`, `#flag-<code>` on the dataset page), so never inside a link or button.
- `lx-line-chart` fits its axis to the values and says so under the chart when that leaves out 0 (`shared/charts/axis-start.ts`). One line alone
  has its first, last, highest and lowest value written on it and a sentence over it (`line-values.ts`); no sentence across a break.
- Series (`shared/analytics/series-segments.ts`, ADR-0080): a `seriesBreak` splits the line and is said in words; a
  missing expected period keeps its room ("No value for 2020"); other flagged values are hollow points.
  A break counts for every place shown, also one without a value in the break's period (ADR-0106).
- A value with nothing beside it to be joined to is a dot (`line-values.ts`): datasets with one period have no line at all.
- Coverage gaps (ADR-0027, `shared/analytics/coverage-gaps.ts`): value and flag kept, left out of classes, ranks,
  verdicts and correlations; the map hatches them.
- Small groups (ADR-0103, `smallGroup` flag): coloured and correlated, but no rank, verdict or stand-out: `rankedValues()`,
  `unrankedCodes()`, `unrankedIds(scale)`, `isJudged(flag)`. New code that ranks or judges uses these.

## Accessibility

- The map canvas is one tab stop (`role="application"`); Enter selects under the centre, N/P step by rank, a live
  region says value + rank. Keys live in one list, `MAP_KEYS` (`shared/map/map-keys.ts`). Table views: Explore's
  `lx-geo-value-table`, God's Eye "Show as table" (`?table=1`).
- Links to a new tab: `<a lxNewTab>` (or `newTabLink()` in HTML strings). Never meaning in a `title` alone.
- Table paginators are named after the caption (`TablePaginatorIntl`); the table's own live region says changes.
- Theme buttons are 32 px high with no Material touch area: give them 44 px under `pointer: coarse`.
- axe in e2e on every page, light and dark ([e2e-tests](../testing/e2e-tests.md)).
