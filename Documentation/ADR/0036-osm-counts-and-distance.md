# ADR-0036: OpenStreetMap counts as spec files, facility layers and straight-line distance to the nearest hospital or pharmacy

**Status:** Accepted (2026-12-04). Builds on ADR-0018, ADR-0022, ADR-0027, ADR-0031.

## Context
More OSM counts were asked (hospitals, clinics, doctors, schools, kindergartens, supermarkets, fuel, EV charging).
Mapping habits differ (extract of 2026-12-01): 91 of 962 hospital elements and 364 of 4,708 school elements lie inside
a larger area of the same kind; pharmacies 15 of 4,103. OSM has no road graph we can route on without a new
dependency. No cited straight-line "far" threshold was found.

## Decision
- **Kind `osm-count`**: tags declared as `match`/`except` conditions, stated in the published texts (checked);
  optional `mergeNested` counts an element inside a larger area of the same indicator once. Each 0 keeps `unmapped`
  with `coverageGap`. ODbL; ratios inherit it.
- **Specs**: pharmacies (no merging, byte-identical), health facilities, schools, supermarkets, fuel and charging, each
  with a `-per-10k` ratio over `ro-population-uat` (no direction).
- **Layers** `osm-hospitals`, `osm-schools`, `osm-fuel-charging`: the counted elements; operator only for
  organisations; never contact or note tags.
- **Distance** `ro-osm-health-distance`: per inhabited census grid cell, the straight-line distance in EPSG:3035 to the
  nearest hospital and pharmacy; per place the resident-weighted mean and the shares beyond 5, 10 and 20 km. "Straight-
  line distance, not travel time" in every text. Lower is better (owner, 2026-12-04).

## Consequences
+ A new OSM count is one JSON file with reviewable tags.
+ First build: nationally 6.4 km mean to a hospital (26.1 % beyond 10 km), 4.6 km to a pharmacy (16.4 %); an
  independent script matched counts and distances of three UATs within 0.01 km.
− Straight-line distance understates real journeys; facilities across the border are ignored; merging can undercount
  shared campuses (`osm.nested` reported).
