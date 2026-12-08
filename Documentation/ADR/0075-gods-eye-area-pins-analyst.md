# ADR-0075: God's Eye area and analyst: an area report, measuring, a watch list, questions, a search index

**Status:** Proposed (wave C, 2026-12-07; owner: "you have my go", waves B then C chained, e2e skipped). Follows
ADR-0073 and ADR-0074.

## Context
- gods-eye-view lets the analyst mark an area, keep a watch list and ask questions of the scene. God's Eye can select
  one place or feature at a time; it cannot say what a drawn area holds, measure a distance or keep several things in
  view.
- The command box (ADR-0073) has fixed commands but cannot answer a question about the data.
- The search knows places and coordinates only; overlay features (stations, dams, hospitals, monuments) cannot be
  found by name, and a tiled layer's names are not in the browser at all.
- More keyless live sources may pass the ADR-0050 allow-list (Open-Meteo, EMSC, Copernicus EMS, CelesTrak).

## Decision
- **Area report:** draw a circle or a polygon on the map (our own click-to-draw on MapLibre; no new package). The
  report counts each active GeoJSON point layer's features inside (a tiled layer says "not counted"), lists the places
  it touches with the fill indicator's value (by outline; by bounds for a tiled level, said), and totals the fill
  indicator only when it adds up (catalog aggregation `sum`, published values) over the places wholly inside, labelled
  "computed in the browser from <source>, places wholly inside" (the population grid is tiled, so it is not summed).
  Owner, 2026-12-08: totals for every indicator with aggregation `sum` stay ("sum is fine"), not population only.
  The area is in the link (`area=`).
- **Measure:** two or more clicks; straight-line (great-circle) distance per leg and in total, said to be straight.
  Not in the link.
- **Watch list:** places and features pinned from the dossier or a card, listed in the layer panel with their values
  now; in the link (`pins=`), capped.
- **Analyst questions** in the command box: a fixed grammar ("count <layer> in <place> [year]", "top|bottom N <level>
  by <indicator>", …), answered only from loaded or published data with the source and "computed in the browser";
  no language model, no guess: an unanswerable question says why.
- **Search index:** a pipeline artifact `search/<CC>/features.json` (overlay point names, layer, position, id, place)
  referenced from the country's catalog entry (additive optional, ADR-0070); God's Eye's search lists matching
  features after the places and selects one on choice. No person names: layers whose names may be private persons'
  (OSM pharmacies, fuel/charging, hospitals and clinics) are left out by the country pack (`SearchIndexLeftOut`);
  owner, 2026-12-08: they stay out.
- **Live sources:** research only this wave (Research note); none added without an owner go.

## Consequences
- A new artifact kind (one schema) and step; the bundle grows by the index (measured in the wave).
- More URL state (`area`, `pins`); the map's clicks have a drawing mode.
- Questions stay narrow by design; the grammar is documented in the command box's help.
