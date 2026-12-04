# ADR-0036: OpenStreetMap counts as spec files, facility layers and straight-line distance to the nearest hospital or pharmacy

**Status:** Accepted (2026-12-04, wave 9 agent O, roadmap C4). Builds on ADR-0018 (OSM as separate ODbL artifacts),
ADR-0022 (census grid per UAT), ADR-0027 ("none mapped" flag) and ADR-0031 (spec files).

## Context
- `ro-osm-pharmacies` was a C# builder (`OsmPharmacyCountBuilder`) for one tag, `amenity=pharmacy`. C4 asks for the
  same count for hospitals, clinics, doctors, schools, kindergartens, supermarkets, fuel and EV charging stations, each
  with a per-capita ratio, and point layers where useful. Eight more C# builders would differ only in their tags.
- Mapping habits differ by feature (Geofabrik extract of 2026-12-01, measured with the PBF reader): hospitals are often
  mapped as grounds plus buildings or nodes tagged the same way (91 of 962 hospital elements lie inside a larger hospital
  area), schools likewise (364 of 4,708); pharmacies rarely (15 of 4,103).
- Access to health care is asked for per UAT, but OSM has no road graph we can route on without a new dependency, and
  the census grid (ADR-0022) already says where people live inside each UAT.

## Options
1. One C# builder per feature. Rejected: repetition; tags hidden in code.
2. **A generic `osm-count` spec kind** (ADR-0031): tags declared in the file as conditions (`match`, `except`), one or
   more indicators per dataset, Romanian inline. The pharmacy dataset moves to it unchanged.
3. Nested elements: (a) count every element, as the pharmacy builder did; (b) **count an element inside a larger area of
   the same indicator once, as that area** (opt-in, `mergeNested`); (c) merge everything within a fixed radius (an
   invented number; pharmacies 50 m apart are often two pharmacies).
4. Distance: (a) travel time on a road graph (needs routing, a new package or service); (b) **straight-line distance
   from each inhabited 1 km grid cell's centre to the nearest facility, weighted by residents**; (c) distance from the
   UAT's centroid (one point for a whole commune: wrong for spread-out UATs).
5. Thresholds for "far": one cited value (none was found in Romanian or EU rules for a straight-line distance), or
   **several published side by side**.

## Decision
Options 2, 3b, 4b and 5 (several).
- **Kind `osm-count`** (`Specs/DatasetSpecFiles.cs` `OsmCountSpecFile`, schema `$defs/osmCount`, `OsmCountBuilder`):
  indicators with `match`/`except` conditions (key → accepted values; any condition matches, `except` removes), the
  build report's words (`counted`), notes, `mergeNested`. The loader checks keys and values and that every `key=value`
  is named in the indicator's description or the notes, so the published texts always state the tags. Every tag set is
  read in the same single pass over the extract (`OsmPoiSource.Wanted`), nodes at their position and areas at an
  interior point, as before. Each 0 keeps the flag `unmapped` with `coverageGap` (ADR-0027, unchanged; owner decision
  O3 on county sums is still open). County and national values are sums. ODbL; ratios inherit it.
- **Specs:** `ro-osm-pharmacies` (no merging: byte-identical output), `ro-osm-health-facilities` (hospitals:
  `amenity|healthcare=hospital`; clinics: `amenity|healthcare=clinic` not hospital; doctors' practices:
  `amenity=doctors|healthcare=doctor` not hospital or clinic; dentists left out), `ro-osm-schools`
  (`amenity=school`, `amenity=kindergarten`), `ro-osm-supermarkets` (`shop=supermarket`), `ro-osm-fuel-charging`
  (`amenity=fuel`; `amenity=charging_station` except `motorcar=no` and `access=private|no`), each with a `-per-10k`
  ratio over `ro-population-uat` (same year, `unmapped` carried, no direction).
- **Layers** (`Overlays/OsmFacilities`): `osm-hospitals`, `osm-schools` (school / kindergarten) and `osm-fuel-charging`
  (fuel / charging) show exactly the counted elements (same filters and merging), as GeoJSON (no tiles: well under the
  transport-stop layer's size). Published tags: operator (organisations only, ADR-0018), emergency and specialities
  (hospitals), brand, opening hours and capacity (stations); never contact or note tags.
- **Distance** `ro-osm-health-distance` (`OsmHealthDistanceBuilder`): for each inhabited cell of the 2021 census grid,
  the straight-line distance in EPSG:3035 (within about 0.5 % of ground distance in Romania) from the cell's centre to
  the nearest hospital and pharmacy as counted above (NetTopologySuite STR-tree nearest neighbour; only facilities inside
  the country's UATs). Residents of a cell crossing UAT borders are shared by area (`PopulationGridBuilder.Pieces`,
  ADR-0022). Per UAT, county and country: the resident-weighted mean (km) and the shares of residents beyond 5, 10 and
  20 km. Named "straight-line distance, not travel time" in every title, description and note. ODbL (OSM) combined with
  the grid (CC BY 4.0, which allows it with attribution, ADR-0018) and the UAT polygons. Lower is better (owner,
  2026-12-04, eighth session): the mean distance and the shares beyond 5, 10 and 20 km.

## Consequences
+ A new OSM count is one JSON file; its tags are reviewable and published with it.
+ The pharmacy dataset, its ratio and the pharmacy layer kept their bytes and versions.
+ Distance per UAT from where people live, not from a UAT centroid, at a cost of seconds: 71,167 cells, two trees
  (the step took 7 s). First build (extract of 2026-12-01): 872 hospitals, 1,270 clinics, 795 doctors' practices, 4,318
  schools, 1,397 kindergartens, 4,814 supermarkets, 2,925 fuel and 723 charging stations; nationally 6.4 km mean
  straight-line distance to a hospital (26.1 % of residents beyond 10 km) and 4.6 km to a pharmacy (16.4 %).
  An independent script (own tag rules, point-in-polygon, LAEA and nearest search) matched the counts of three UATs and
  the distances of three UATs within 0.01 km.
− Straight-line distance understates real journeys (mountains, rivers, few bridges); the notes say so. A travel-time
  version needs a road graph and a routing decision.
− Merging nested elements can undercount two hospitals sharing one campus area; counting each element (pharmacies)
  overcounts a place mapped twice. Both are reported per build (`osm.nested`) and explained in the notes.
− Facilities across the border are ignored, so border places read farther than they are; OSM gaps lengthen distances.
