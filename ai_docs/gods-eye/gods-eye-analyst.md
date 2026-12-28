# God's Eye analyst tools (ADR-0075)

Read when: you change area reports, distances, the watch list or the command box.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

Draw an area and get a report, measure a distance, keep a watch list, ask fixed-grammar questions in the command box,
find overlay features by name, share several views as one story link. Page: [gods-eye](gods-eye.md).

## Key files (`src/UI/src/app/features/gods-eye/`)

- `area/` (`area-geometry.ts`, `area-report.ts`), `pins/`, `stories/`, `command/analyst-*.ts`, `feature-search.ts`.
- Pipeline: `Products/SearchIndex/` (step `search-index`), `ICountryPack.SearchIndexLeftOut`.

## How it works

- Draw (panel or `draw circle|polygon`): `area=c:<lng>,<lat>,<km>` or `p:<lng> <lat>;…` (≤ 50 corners). Report:
  km², points of each active overlay inside, places wholly and partly inside, values; a total only for `sum`
  indicators over places wholly inside, "computed in the browser".
- Measure (`M`): great-circle legs and total; not in the link. With the layer panel closed, the drawing hint and buttons
  (`gods-eye-area-steps`) show over the map or in the table view.
- Watch list: `pins=` (`p:<place>`, `f:<layer>:<feature>`, cap 20).
- Questions (fixed words `analyst.words.*`, no model): `count`, `top|bottom N`, `<indicator> of <place>`,
  `nearest`, `compare … and … by …`; indicators published at the level asked about come first; each answer has numbers, a source chip and "Show on map".
- `count … <year>` on a layer without years is refused unless its period names that year.
- `nearest` measures from `levelCentres` (ADR-0105): where people live (localities), the middle of the area (counties, regions).
- Layers in the view `map-gaps` are incomplete: `nearest` and `count` say so, and give no distance from a locality where INS counts one
  and the map has none (ADR-0102; `command/map-gaps.ts`). A town comes before the county of the same name; other levels are named.
- Story links (`stories/`, ADR-0112): "Your story" in the layer panel keeps a draft in local storage (`StoryDraft`) and copies one link,
  `#story=<code>&step=<n>` (`story-code.ts`: ≤ 12 views, 240 characters a caption, 8,000 a link). `GodsEyeStories` opens each step as a
  link from outside, so the page's parsers judge it; `scene`, `table` and `pins` are never taken from a story. A new query parameter
  needs its row in `KEPT`. Captions are the author's words: plain text, quoted, never styled as a scene.
- Search index `search/<CC>/features.json`: named point features of GeoJSON overlays, loaded on first typing.

## Gotchas

- Left out of the index for person names (owner): OSM pharmacies, fuel/charging, hospitals, clinics.
- Polygons have straight edges in lng/lat; distances and circles use great circles.
