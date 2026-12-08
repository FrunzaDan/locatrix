# God's Eye analyst tools (wave C, ADR-0075)

## What it is

The analyst half of the console (after gods-eye-view, without its voice model): draw an area and get a report, measure
a distance, keep a watch list, ask fixed-grammar questions in the command box, find overlay features by name.
Console: [gods-eye-console](gods-eye-console.md); time: [gods-eye-time](gods-eye-time.md).

## Key files (`src/UI/src/app/features/gods-eye/` unless said)

- `area/`: `area-geometry.ts` (inside, great-circle km, km², link value), `area-report.ts`, `area-map.ts` (layers
  `area-shape`, `area-lines`, `area-points`, `noCard`), `GodsEyeArea`, `lx-gods-eye-area-tools`, `lx-gods-eye-area-report`.
- `pins/`: `pins.ts` (link format, rows), `GodsEyePins`, `lx-gods-eye-pins`, `lx-gods-eye-pin-button`.
- `command/`: `analyst-parser.ts`, `analyst-geometry.ts`, `analyst-answer.ts`, `analyst-text.ts`, `gods-eye-analyst.ts`
  (loading), `lx-analyst-answer`, `command-match.ts`.
- `feature-search.ts`, `GodsEyePlace.searchFeatures`/`loadFeatureIndex`, `GodsEyeSelection.goToFeature`.
- Map: `lx-choropleth-map` input `drawing` → clicks emit `mapClicked` (crosshair, nothing selected, no double-click
  zoom). Pipeline: `Products/SearchIndex/` (step `search-index`), `Locatrix.Domain/Search/`, `ICountryPack.SearchIndexLeftOut`.

## How it works

- **Draw** (layer panel or `draw circle|polygon` in the command box): circle = centre then edge; polygon = clicks,
  finish on the first corner, double-click or Enter (≥ 3 corners), Backspace undoes. Keyboard: on the focused map `A`
  adds the map centre, Enter finishes, Esc stops. Link `area=c:<lng>,<lat>,<km>` or `p:<lng> <lat>;…` (5 decimals,
  ≤ 50 corners); a bad value gives a link notice (`area.link.badArea`) and is dropped.
- **Report** (right column after the vehicle card): km²; each active overlay's points inside (lines and areas "in or
  crossing", tiled "not counted (map tiles)"); the shown level's places wholly and partly inside (by outline, or "by
  bounds" for a tiled level); values, highest and lowest; a total only for an indicator with aggregation `sum`
  (published view) over places wholly inside, "computed in the browser"; live events inside. Close keeps the area.
- **Measure** (`M`): legs and total, "straight-line distance"; not in the link.
- **Watch list**: pin from a card or the dossier (`pins=` `p:<place>` / `f:<layer>:<feature>`, `%`-escaped, cap 20);
  rows with the fill indicator's value now and in view / outside / position not known; "Show all" fits the known ones.
- **Questions** (fixed words in `$localize` lists `analyst.words.*`, no model): `count <layer> [in <place>|in view]
  [year]`, `top|bottom N [level] by <indicator> [year]`, `<indicator> of <place> [year]`, `nearest <layer> [to
  <place>|here]`, `compare <a> and <b> by <indicator>`; plus `draw`, `measure`, `clear area`, `pin`, `unpin`, `pins
  clear`. Each answer: sentence, numbers, source chip, "computed in the browser" when computed, "Show on map";
  unanswerable says why with the closest names. Announced once.
- **Search index** `search/<CC>/features.json` (`CountryInfo.searchIndex`): named point features of GeoJSON
  overlays (37,042 in 11 layers; 3.87 MB raw / 834 kB gzip; unnamed and FIRMS left out), loaded on first typing;
  at most 8 after the places (prefix, word prefix, contains); choosing one switches its layer on, selects and frames it.

## Gotchas

- Left out of the index for person names (owner, 2026-12-08: stay out): OSM pharmacies, fuel/charging, hospitals and
  clinics. Area totals for every `sum` indicator, not population only (owner, same day).
- Polygons have straight edges in lng/lat; distances and circles use great circles (R = 6371.0088 km).
- Drawing and trail layers count in the status strip's layers and features in view.
- Drawing messages live in the tools panel: hidden with the panel (`H`). The command box's "go" does not yet use the
  feature index (`goToFeature` exists).
