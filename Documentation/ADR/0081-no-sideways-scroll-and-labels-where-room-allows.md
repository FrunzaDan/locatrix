# ADR-0081: No sideways scroll, names never squeezed, chart labels where room allows

**Status:** Proposed (owner, 2026-12-11: "go ahead with the wave" on the layout audit of the same day).

## Context
A measured audit of the built app (9 pages × 5 widths, English and Romanian) found:
- The place page wider than the window at every width below 1440 px: 1,287 px of content in 1,024 px, 1,375 px on
  a 390 px phone. Causes: flag chips that never wrap (513 px in a 306 px tile), a screen-reader table that is hidden
  with the 1 px pattern but widens anyway (tables ignore the width), compact source chips, wide About tables. A
  touchpad moved the whole site sideways.
- Place names cut to "Gi…" and "Br…" in the dashboard lists because a flag chip shares their line; 13 cut names on
  the Romanian dashboard at 1,280 px.
- Cards that do not line up, controls cut ("GDP per inh"), a select over the period player's timeline.
- The 2D correlation chart names only the reading's outliers; ECharts' own overlap hiding ranks labels by dot size
  and ignores dots. The 3D chart names no place and shows a raw number ("54800") on hover.

## Options
1. Fix each offender only. 2. Clip the content column only (hides the next bug). 3. Fix each offender, clip the
content column as a safety net, and guard with a browser check that ignores the clip.
For labels: a. label every dot with `hideOverlap` (ranks by dot size, covers dots); b. our own greedy placement in a
priority order.

## Decision
- Option 3. The content column clips sideways (`overflow-x: clip`, which keeps sticky headers); an e2e check
  (smoke tier) fails when an element outside a scroll container passes the column's right edge on the main pages at
  three widths in both languages.
- A name is never squeezed by what follows it: a flag shared by every row of a list is said once for the list; other
  flags go on their own line; place names wrap to two lines instead of one cut line, with the full name on hover.
- Chart labels: `label-order.ts` orders the places (the reading's named places, the ends of each axis, then the most
  set apart); the 2D chart writes a name only where it fits inside the plot without covering another name or dot,
  trying right, left, above and below, again on resize and zoom. The reading's named places are always written. The
  3D chart (echarts-gl has no overlap hiding) names a few places far apart and the hovered place by name.
- Sensitive data (ADR-0048): only the places the reading already names, as before.
- Count units take their plural form (owner, same day: "also fix the 1 units plural"): a forms table in the pipeline
  (English one; Romanian one, few, other with "de" from 20) published as optional members (ADR-0070); a unit without
  forms is written as before, and so is everything while the pinned bundle lacks the member.

## Consequences
- More places are named where the chart has room, none in a crowded corner; the image download shows the same names.
- A new layout regression fails the smoke tier instead of reaching the owner's touchpad.
