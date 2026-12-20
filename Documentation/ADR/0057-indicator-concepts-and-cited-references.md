# ADR-0057: Indicator concepts and cited reference values

**Status:** Accepted (owner, 2026-12-17); proposed, implemented (2026-12-05). Amends ADR-0015 (colours against a reference) and ADR-0030 (per
inhabitant / per km²).

## Decision
- **`concept`** (`IndicatorConcept`): `population.resident`, `population.domicile`, `area.km2`. At most one per
  concept per dataset; a population is `persons`, an area `km²`, both `aggregation: sum`, never modelled
  (`ValidateConcepts`). An indicator with any concept is never divided.
- The web (`shared/indicators/indicator-concepts.ts`) picks the divisor from the catalog: the population holding the
  value's year (else the latest earlier), resident before domicile, published before partial or stale, then catalog
  order; `areaAt` the level's `area.km2`. A level without one says why. The pack's `PopulationIndicators` is only the
  place files' band order (each entry must carry a concept).
- **`reference`** (`CitedReference`): `value`, `label`, `citation`, `url`, optional `inForceFrom`. Allowed only on an
  indicator with a `direction` and `aggregation: none`, in its unit; refused without an absolute https URL, a percent
  outside 0–100 or a year outside 1900–2100. Set only when the target's definition matches the indicator's (same
  population, ages, unit), and only on the breakdown the target defines. EU-wide targets are labelled "EU-wide" and
  "shown for comparison".
- The web colours a map with a reference against it (green better, red worse), naming and linking it; before
  `inForceFrom` the worse side is amber/orange (at most three classes), never red (owner rule). Computed views
  (change, per inhabitant) keep the national value.
