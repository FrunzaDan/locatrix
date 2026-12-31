# Web: stand-outs, Analytics tab and place page (ADR-0087)

Read when: you change the Stand-outs tab or a place's stand-outs.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

Which places sit far from what their size and wealth predict on one indicator (tab), and a place's largest deviations
(place page). Pipeline: [standouts](../pipeline/standouts.md). Ask and point; the note says a stand-out can be a data error, a
one-off, a definition, or real.

## Key files

`shared/analytics/standouts.ts` (fit, rules, map classes; `STANDOUTS_FIXTURE` to 1e-9), `standouts-texts.ts`,
`features/analytics/standouts/` (panel, map, report), `features/analytics/standouts-url-state.ts`,
`features/place/standouts/` (`lx-place-standouts`), `testing/test-standouts.ts`, area `standouts`.

## How it works

- URL: `tab=standouts&soind=&solevel=&soperiod=&sodir=above|below&soplace=` (`soplace`: the selected place, framed on
  the map; an id not at the level is ignored).
- Rank wording (`shared/analytics/standouts-texts.ts`; place page, table, map tooltip, CSV): with a direction "ranks
  above N % of places" (100 − percentile when lower is better); none, or sensitive: "Value percentile (0 = lowest)".
- Expected ranks are shown clamped to 0–100; z and the CSV have the raw number.
- Controls from the `controls` of `standouts/<CC>/<level>.json` (`standouts-selection.service.ts`; size and wealth, as the build used), not all of `links.json`, which adds age;
  a level without them is not offered, with a reason.
- Examples: `Content/standouts.json` (ADR-0145) in the shared gallery and note (`features/analytics/example-gallery/`); which open and which one the view is: `standouts-templates.ts`. Without a link the first one opens. An example names no period and no place.
- Picker: not sensitive, categorical, modelled or a band bound; per level not of a control's dataset. No fit below 30
  places, when more than half share one value, or without spread; the reason is said.
- Tab: chips R², n, residual SD; controls with periods and source chips; z map (±1, ±3, the build's threshold; direction → better green /
  worse red, else above green / below yellow; grey no data); "Furthest above/below" (10 each); table behind
  `<details>`; CSV with fit note, cautions, credits.
- Place page ("Stands out" tab, under "Where it stands out"): "Its largest deviations for its size and wealth", loaded
  near the viewport; rows by |z| with value from the place file, rank vs expected, z, side in words, source chip,
  value details, link to the tab (`sodir` and `soplace` set). Empty state names the threshold.
