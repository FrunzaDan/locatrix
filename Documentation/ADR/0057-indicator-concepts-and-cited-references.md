# ADR-0057: Indicator concepts and cited reference values

**Status:** Proposed, implemented in wave 18 (2026-12-05, `Roadmap/history.md` "Wave 18"). Amends ADR-0015 (colours against a
reference) and ADR-0030 (per inhabitant / per km²). Roadmap "Open work: Pipeline: indicator concepts".

## Context
- The population and area indicators a "per inhabitant" or "per km²" view divides by are listed twice, by dataset id:
  in the country pack (`RomaniaPack.PopulationIndicators`) and in the web app's environment
  (`countryContent.populationIndicators`, `areaIndicators`). The catalog does not say which indicator *is* a
  population, so a new population dataset needs edits in two places, and a level without a listed one gets "–".
- Maps compare a place with the national value or the mean of the places (ADR-0015). Many indicators have a cited
  target or limit (EU 2030 targets, legal limits), but the catalog cannot carry one, so it is either a direction in an
  ADR's prose or nothing; the reader never sees the number the place is measured against.

## Options
1. Keep the lists and the prose. 2. **Two optional members on `IndicatorDefinition`: a `concept` from a closed list and
   a cited `reference` (value, label, citation, URL, year in force), set in spec files or builders, checked by the
   publisher, read by the web app.** 3. A separate "concepts" artifact mapping ids. More files, same information.

## Decision (proposed)
- Option 2.
- `concept` (`IndicatorConcept`): `population.resident`, `population.domicile`, `area.km2` to start. At most one
  indicator per concept per dataset (publisher check). The web app finds the population and area to divide by from
  the catalog's concepts (resident before domicile; a level's own published indicator first); the environment lists
  go, and the country pack's list is derived from the concepts or kept only as an order of preference.
- `reference` (`CitedReference`): `value`, `label` ("EU 2030 target"), `citation` (the act's name and number),
  `url`, optional `inForceFrom` (year). Allowed only on an indicator with a `direction` and `aggregation: none`; the
  value is in the indicator's unit; the publisher refuses a reference without a URL. Set only when the target's own
  definition matches the indicator's (same population, ages, unit); an EU-wide target is labelled as such ("EU-wide
  target, shown for comparison").
- The web app colours a map with a cited reference against it (green better, red worse), legend and tooltip naming it
  and linking the citation; the national value stays in the words. Before `inForceFrom` the worse side is amber, never
  red (owner rule). The place page and dossier say "below the EU 2030 target (78 %)".

## Consequences
- New population or area datasets need one line in their spec, no web change.
- A map with a cited reference may be mostly red (Romania below many EU targets): that is what the target says; the
  legend names it.
- Choosing which targets match an indicator is a judgement, kept small and listed here as they are added.

## Implementation B (wave 18, concepts)
- Tagged: `ro-population-uat/population_domicile` `population.domicile` (builder); `ro-population-nuts3/population`,
  `ro-population-change-nuts3/population` (Eurostat specs) and `ro-census-2021-uat/resident_population` (builder)
  `population.resident`; `ro-uat-area/area_km2` `area.km2` (builder). The census tables 5.29 and birthplace repeat the
  resident count as their table total and carry no concept (one choice per count). No new concept was needed (the
  land fund's `total_area` is in hectares and kept at 2014; the grid's inhabited area is not a total area).
- Publisher (`ValidateConcepts`): a population is `persons`, an area `km²`, both `aggregation: sum`, never modelled.
- Web (`utils/indicator-concepts.ts`): `populationsAt(datasets, country, level, period)` lists the country's
  populations published at the level, best first: the one holding the value's year (else the latest earlier year)
  first, then resident before domicile, then a published dataset before a partial or stale one (main session, at the
  merge: by county `ro-population-change-nuts3` is partial), then catalog order; `areaAt` the level's `area.km2`. Per inhabitant, per km²
  and the correlation dot size read only these; `countryContent.populationIndicators`/`areaIndicators` are gone. An
  indicator with any concept is never divided.
- Explore's drill-down: a population the fine level does not publish (a county-only one chosen on the county map) is
  replaced there by the level's best one, said in a line above the table and in the CSV notes; a level with none says
  why. The map keeps the population chosen (`pop=` unchanged).
- What changed for readers: the default population is now resident where it holds the year: by county Eurostat's
  (before: INS by domicile), by municipality the census only for 2021 values (INS by domicile every other year, as
  before); development regions now get per inhabitant (Eurostat's demographic balance). Links with `pop=` show what
  they showed.
- The pack's `PopulationIndicators` stays the place files' band order (domicile first: every year at every level),
  not published; each entry must carry a population concept (`places.band_concept` warning, tests).

## Implementation A (wave 18, 2026-12-05)
Each target was opened at its source (EUR-Lex, fetched 2026-12-05) and matched against the dataset's Eurostat code and
filters. Only the breakdown the target defines carries it (men, women and other ages do not). Labels say "EU-wide";
the web app adds "shown for comparison" and keeps the country's value in words.

| Dataset / indicator | Eurostat code, filters | Value | In force | Citation (exact quote) | URL |
|---|---|---|---|---|---|
| `ro-employment-rate-nuts2` / `employment_rate_y20_64` | `lfst_r_lfe2emprt`, sex T, age Y20-64, unit PC | 78 % | 2030 | European Pillar of Social Rights Action Plan, COM(2021) 102: "At least 78% of the population aged 20 to 64 should be in employment by 2030" | https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102 |
| `ro-neet-nuts2` / `neet_rate_y15_29` | `edat_lfse_22`, sex T, age Y15-29, NO_FE_NO_NFE, NEMP, PC | 9 % | 2030 | Same plan: "decrease the rate of young people neither in employment, nor in education or training (NEETs) aged 15-29 from 12.6% (2019) to 9%" | same |
| `ro-early-leavers-nuts2` / `early_leavers` | `edat_lfse_16`, sex T, age Y18-24, PC | 9 % (less than) | 2030 | Council Resolution 2021/C 66/01, Annex II: "The share of early leavers from education and training should be less than 9%, by 2030" (footnote: aged 18-24, at most lower secondary, not in education or training) | https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32021G0226(01) |
| `ro-educational-attainment-nuts2` / `attainment_ed5_8_y25_34` | `edat_lfse_04`, ISCED ED5-8, sex T, age Y25-34, PC | 45 % | 2030 | Same resolution: "The share of 25-34 year-olds with tertiary educational attainment should be at least 45%, by 2030" (EU indicator `edat_lfse_03`, the same LFS measure nationally) | same |
| `ro-rd-expenditure-nuts2` / `rd_total_share_of_gdp` | `rd_e_gerdreg`, sector TOTAL, unit PC_GDP | 3 % of GDP | in force (no year) | Council Recommendation (EU) 2021/2122, point 4: "Member States should contribute to the Union-level target of investing 3 % of Union GDP in R & D" | https://eur-lex.europa.eu/eli/reco/2021/2122/oj |

The resolution adds that its targets "should not be considered as concrete targets for individual countries"; that is
why every label is "EU-wide" and the words say "shown for comparison" (Q3).

Rejected (no reference set):
- Men's and women's employment, NEET, early-leaver and attainment rates; employment 15–64, 25–64 and other ages; NEET
  15–24, 18–24, 18–29; attainment 25–64, 30–34 (the Europe 2020 40 % target for 30–34 expired in 2020), 20–24;
  ISCED 0–2 and 3–8: the target's population or level differs. The pillar's "halve the gender employment gap" is a gap, not a value per sex.
- R&D by sector (business, government, higher education, non-profit) and per inhabitant: the 3 % is total R&D over
  GDP. The proposed 1.25 % public effort is by source of funds, not by performing sector, and was only "taken note of".
- At risk of poverty, and at risk of poverty or social exclusion: the target is a count ("reduced by at least 15
  million by 2030"), never converted to a rate.
- Infant mortality (NUTS 2 and UAT): SDG 3.2 sets neonatal (under 28 days, 12 per 1,000) and under-five (25 per 1,000)
  mortality, not deaths under one year.
- Life expectancy, LFS and registered unemployment, household income, GDP per inhabitant, baccalaureate and national
  evaluation results: no cited numeric target.
- Electric car share (ADR-0015 amendment): Regulation (EU) 2023/851 sets CO2 for new cars sold from 2035, not a share of
  the registered fleet.
- Hospitals accredited share: no numeric target found to measure a county against (accreditation is a legal duty, not a share).
- Green space per inhabitant: OUG 114/2007 (26 m² per inhabitant by 2013) is well cited, but INS's green space counts
  cemeteries, woods and sports grounds and Locatrix divides the town's green space by the whole UAT's domicile
  population (villages included); not the law's measure. Owner may decide otherwise.
- Protected-area and Natura 2000 shares: the 2030 biodiversity strategy's 30 % is a share of the EU's land as a whole
  (not checked against its text this wave), and ADR-0015 leaves these neutral on purpose.
- Road deaths: the EU target is relative (halve by 2030), not a value per place.

Web (wave 18 A): `indicatorReference` uses `indicator.reference` before the national value (every level, Q1, Q3) and
takes the period shown; before `inForceFrom` the worse side uses the rating scale's amber and orange (positions −0.1,
−0.2, −0.3, at most three classes) and an ochre icon (Q2). A computed view (change, per inhabitant) is in another unit
and keeps the national value; correlation dots keep it too (their key names the reference in words). Legend: "EU-wide 2030
target: 78 %", "Shown for comparison, from <act, linked>", the country's value, "Applies from 2030 …". Tooltip, Explore
place panel, place page and dossier: "Below the EU-wide 2030 target (78 %), shown for comparison" with the act linked.
The publisher also refuses a percent target outside 0–100, a year in force outside 1900–2100 and a URL that is not
absolute https. Label and citation are catalog texts (translated in `catalog-texts`).
