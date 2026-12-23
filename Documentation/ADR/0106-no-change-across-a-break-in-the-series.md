# 0106: No change over time is given across a break in the series

- Status: Accepted (owner, 2026-12-23)
- Date: 2026-12-23
- Amends ADR-0030 (change and difference maps) and ADR-0009 (the break's flag)

## Context

A source sometimes changes how it measures: another grid, another survey, another definition. The dataset then marks the
first period of the new method with a flag (`seriesBreak`, ADR-0009 amendment). The web looked for that flag only at the
two ends of a comparison. A break between the ends went unseen: the country had "19 fewer" frost days in 2025 than in
2022, while the grid used from 2023 alone gives about 12 a year too few. And a comparison that started in the flagged
period, wholly inside the new method, was left out.

## Decision

- One function says whether a break lies between two periods: after the earlier one, up to and including the later one
  (`shared/analytics/series-breaks.ts`). A flag on the start is no break. The direction of the comparison does not
  matter.
- Whatever shows a change over time asks it: change and difference maps with their legend, table, CSV and image, God's
  Eye, embedded maps, the axes of a correlation, Gaps, ranks over the years, the dashboard and the Overview's trends.
- A change across a break is not given, coloured, or ranked. The page says when the method changed and what changed, and
  offers the nearest start after it. When no place can be compared, the map shows the published values.
- A place without a value in the break's period has no flag there. It takes the break of the places it is shown with.
- A value computed from others keeps the breaks of its inputs: a ratio's numerator and denominator, and every part of a sum.
  Nobody names them in a spec. A value holds one flag, so a break that meets another flag is joined with it
  (`definition_changed+small_group`), with both labels and both marks: neither hides the other.
- The links' test on changes leaves out a span with a break inside, and tries a shorter one.
- Flags of provisional values, small groups (ADR-0103) and coverage gaps (ADR-0027) keep their own rules.

## Consequences

- To see a flag between the ends, the periods between are loaded too, only for a dataset that has a break. A long span
  of a dataset published per year costs one file a year. Publishing the periods of the breaks in the manifest would avoid
  it; it is not done.
- A flag that is too wide now hides changes that could be shown. A break should be flagged only on the indicators it
  touches: the climate dataset's 2023 flag was taken off hot days and the mean maximum, which still fit ANM's stations.
- Published values, their years and their lines are untouched: this is about changes only.
