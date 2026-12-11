# ADR-0075: God's Eye area and analyst: an area report, measuring, a watch list, questions, a search index

**Status:** Proposed (wave C, 2026-12-07; owner: "you have my go", e2e skipped). Follows ADR-0073 and ADR-0074.

## Context
- God's Eye could select one thing at a time; it could not say what a drawn area holds, measure a distance or keep a
  watch list. The command box could not answer a question about the data, and overlay features could not be found by
  name (a tiled layer's names are not in the browser).

## Decision
- **Area report:** draw a circle or polygon (own click-to-draw on MapLibre, no new package). It counts each active
  GeoJSON point layer's features inside (tiled layers "not counted"), lists the places it touches with the fill value
  (by outline; by bounds for a tiled level, said), and totals the fill indicator only when it adds up (aggregation
  `sum`) over places wholly inside, labelled "computed in the browser from <source>, places wholly inside". Owner,
  2026-12-08: totals for every `sum` indicator stay. In the link (`area=`).
- **Measure:** great-circle distance per leg and in total, said to be straight. Not in the link.
- **Watch list:** places and features pinned from the dossier or a card, listed with their values now; in the link
  (`pins=`), capped.
- **Analyst questions** in the command box: a fixed grammar ("count <layer> in <place> [year]", "top|bottom N <level>
  by <indicator>", …) answered only from loaded or published data, with source and "computed in the browser"; no
  language model; an unanswerable question says why.
- **Search index:** `search/<CC>/features.json` (overlay point names, layer, position, id, place), referenced from the
  country's catalog entry (additive optional, ADR-0070); listed after places in God's Eye's search. Layers whose names
  may be private persons' (OSM pharmacies, fuel/charging, hospitals and clinics) are left out by the pack
  (`SearchIndexLeftOut`); owner, 2026-12-08: they stay out.
- **Live sources:** research only; none added without an owner go.

## Consequences
- A new artifact kind and step; more URL state (`area`, `pins`); the map gains a drawing mode. The grammar is in the
  command box's help.
