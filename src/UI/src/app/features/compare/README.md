# Compare page (`/compare?places=<id>,<id>,<id>&map=&mlevel=&mperiod=`)

Up to three places of one level side by side: every published value each has, from the place files (ADR-0037).
Messages: area `comparePage`. Notes: `ai_docs/web/web-compare.md`.

- `compare-places.ts`: reads `?places=`; every id left out gets an `lx-link-notice` sentence.
- `compare-rows.ts`: the tables, filter by name, "only values every place has".
- `maps/`: one map per place (`lx-compare-maps`), the same indicator, period and colour scale, moving together
  (`cameraPartner`, relative); loaded when it scrolls into view.
- `start/`: ready pairs while no place is chosen (pinned places of one level, else the two highest of featured figures), and a
  picker that opens a place's Similar places tab (ADR-0147).
- "Add a place": `shared/geography/place-picker/` (Find uses it too).

## Rules

- Nothing computed from values: values and ranks are shown as published, never subtracted.
- "Best of these" only when the row's values share the latest period, are ranked (not sensitive or categorical,
  ADR-0048), none is a coverage gap, the indicator cites a better side, and the ranks are not all tied; never colour
  alone.
