# ADR-0057: Indicator concepts and cited reference values

**Status:** Proposed, implemented in wave 18 (2026-12-05). Amends ADR-0015 (colours against a reference) and
ADR-0030 (per inhabitant / per km²).

## Context
- The population and area indicators to divide by were listed twice by dataset id (country pack and web
  environment); the catalog did not say which indicator *is* a population.
- Many indicators have a cited target (EU 2030 targets, legal limits) that the catalog could not carry, so the reader
  never saw the number a place is measured against.

## Decision
- **`concept`** (`IndicatorConcept`): `population.resident`, `population.domicile`, `area.km2`. At most one per
  concept per dataset; a population is `persons`, an area `km²`, both `aggregation: sum`, never modelled
  (`ValidateConcepts`). An indicator with any concept is never divided.
- The web (`shared/indicators/indicator-concepts.ts`) picks the divisor from the catalog: the population holding the
  value's year (else the latest earlier), resident before domicile, published before partial or stale, then catalog
  order; `areaAt` the level's `area.km2`. A level without one says why. The pack's `PopulationIndicators` remains only
  the place files' band order (each entry must carry a concept).
- **`reference`** (`CitedReference`): `value`, `label`, `citation`, `url`, optional `inForceFrom`. Allowed only on an
  indicator with a `direction` and `aggregation: none`, in its unit; refused without an absolute https URL, a percent
  outside 0–100 or a year outside 1900–2100. Set only when the target's definition matches the indicator's (same
  population, ages, unit). EU-wide targets are labelled "EU-wide" and "shown for comparison".
- The web colours a map with a reference against it (green better, red worse), naming and linking it; before
  `inForceFrom` the worse side is amber/orange (at most three classes), never red (owner rule). Computed views
  (change, per inhabitant) keep the national value.

## Consequences
- A new population or area dataset needs one line in its spec. A map may be mostly red against an EU target; the
  legend names it.
- Concepts set (wave 18 B): `ro-population-uat/population_domicile` domicile; `ro-population-nuts3/population`,
  `ro-population-change-nuts3/population`, `ro-census-2021-uat/resident_population` resident; `ro-uat-area/area_km2`.

## Implementation A (wave 18): references set
Each target was opened on EUR-Lex (2026-12-05) and matched to the dataset's Eurostat code and filters; only the
breakdown the target defines carries it.

| Dataset / indicator | Eurostat code, filters | Value | In force | Citation | URL |
|---|---|---|---|---|---|
| `ro-employment-rate-nuts2` / `employment_rate_y20_64` | `lfst_r_lfe2emprt`, T, Y20-64, PC | 78 % | 2030 | European Pillar of Social Rights Action Plan, COM(2021) 102: "At least 78% of the population aged 20 to 64 should be in employment by 2030" | https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102 |
| `ro-neet-nuts2` / `neet_rate_y15_29` | `edat_lfse_22`, T, Y15-29, NO_FE_NO_NFE, NEMP, PC | 9 % | 2030 | Same plan: "decrease the rate of young people neither in employment, nor in education or training (NEETs) aged 15-29 from 12.6% (2019) to 9%" | same |
| `ro-early-leavers-nuts2` / `early_leavers` | `edat_lfse_16`, T, Y18-24, PC | < 9 % | 2030 | Council Resolution 2021/C 66/01, Annex II: "The share of early leavers from education and training should be less than 9%, by 2030" | https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32021G0226(01) |
| `ro-educational-attainment-nuts2` / `attainment_ed5_8_y25_34` | `edat_lfse_04`, ED5-8, T, Y25-34, PC | 45 % | 2030 | Same resolution: "The share of 25-34 year-olds with tertiary educational attainment should be at least 45%, by 2030" | same |
| `ro-rd-expenditure-nuts2` / `rd_total_share_of_gdp` | `rd_e_gerdreg`, TOTAL, PC_GDP | 3 % of GDP | in force | Council Recommendation (EU) 2021/2122, point 4: "Member States should contribute to the Union-level target of investing 3 % of Union GDP in R & D" | https://eur-lex.europa.eu/eli/reco/2021/2122/oj |

The resolution says its targets "should not be considered as concrete targets for individual countries", hence
"EU-wide" and "shown for comparison".

Rejected (no reference): other sexes and age bands of the same rates (the target's population differs); R&D by
sector or per inhabitant; poverty rates (the target is a count, "reduced by at least 15 million"); infant mortality
(SDG 3.2 sets neonatal and under-five, not under-one); life expectancy, unemployment, income, GDP per inhabitant, exam
results (no numeric target); electric car share (Regulation (EU) 2023/851 sets CO2 for new cars, not a fleet share);
hospital accreditation share; green space per inhabitant (OUG 114/2007's 26 m² measures something else than INS's
green space over the whole UAT; owner may decide otherwise); protected-area shares (EU-wide 30 %, left neutral by
ADR-0015); road deaths (relative target).
