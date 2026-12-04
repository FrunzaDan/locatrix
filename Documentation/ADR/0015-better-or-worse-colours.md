# ADR-0015: Map colours say better or worse than the national value

**Status:** Accepted (2026-12-02). Adds an optional `direction` to the indicator contract (ADR-0009); extends the
value bands of ADR-0013 (overlay limits) to county and municipality fills.

## Context
Choropleths coloured every indicator with the same neutral blue quantile ramp, so a dark county meant "a high
value" whether high was good (GDP per inhabitant) or bad (unemployment). The owner wants colours to say whether a
place is better or worse. Overlays already do that against cited limits (ADR-0013); county and municipality
indicators have no legal limit, but every dataset publishes a national value, which is the natural reference.

## Options
1. Keep neutral quantiles; say better/worse in text only. Honest, but the map itself says nothing.
2. Fixed relative bands around the national value (e.g. ±10 %, ±25 %). The band widths would be invented numbers.
3. Diverging around the national value: which side is better comes from the indicator; within each side the
   classes are quantiles of the distance to the national value, so every break comes from the data.

## Decision
Option 3.
- `IndicatorDefinition.direction`: `higher-is-better` | `lower-is-better`, set in the pipeline only where one side
  is defensibly better. The publisher refuses a direction on a count or total (`aggregation` ≠ `none`): comparing
  a place's count with the national total means nothing.
- Set today: GDP per inhabitant (higher), the three registered unemployment rates (lower), dwellings completed per
  1,000 inhabitants (higher: more new housing). Left neutral on purpose: tourism intensity (more tourism is not
  plainly better), protected-area shares (protection vs. land use), education units per 1,000 inhabitants (many
  small rural units are not "better" schooling), and every count.
- The web app (`utils/color-scale.ts` `referenceScale`) uses it when the indicator has a direction and the national
  value exists for the period: blue arm = better, red arm = worse (`DIVERGING` in `palette.ts`), up to three steps
  each, darker further from the national value; grey = equal to it. Otherwise the neutral blue quantiles stay.
- Colour never carries the meaning alone: the legend groups classes under "Better than …" / "Worse than …" with a
  thumb icon and gives the national value; the map tooltip, Explore's place panel and the God's Eye dossier say
  "better/worse than <country> (<value>)"; the dossier CSV has a `compared_with_country` column.
- Palette checked with the dataviz validator: each arm is an ordinal one-hue ramp (monotone lightness, light end
  ≥ 2:1 on white); step i of both arms has the same OKLCH lightness and chroma; blue/red pairs and the grey pass CVD
  separation and the normal-vision floor (the grey also against the no-data grey).

## Consequences
+ A dark red area reads as "much worse than the country" on every map that shows a directed indicator.
+ Adding a direction is one argument in a builder; the publisher checks it.
− A direction is a judgement. It is kept to indicators where the better side is widely accepted and listed here;
  changing one is a reviewed code change, not a data change.
− The national value of Romanian GDP per inhabitant is pulled up by Bucharest, so most counties show as worse.
  That is what the comparison says; the legend shows the reference value.
+ Ranks follow the direction (added the same day): for an indicator with a direction, rank 1 is the best place
  (the lowest unemployment rate); otherwise rank 1 is the highest value. Rank texts say which ("5th best of 42",
  "5th highest of 42"), as do the table header ("Rank (1 = best)") and both CSV exports. The dashboard's
  "Highest …" lists keep their explicit order.
+ Amended 2026-12-03 (owner decision): the share of electric passenger cars (`electric_car_share` in
  `ro-registered-vehicles-ratios`) is higher-is-better. Cited reference: Regulation (EU) 2023/851 (amending
  Regulation (EU) 2019/631), a 100 % CO2 reduction target (0 g CO2/km) for new passenger cars from 2035
  (https://eur-lex.europa.eu/eli/reg/2023/851/oj). Left neutral: the hybrid share (hybrids still burn fuel; DRPCIV's
  hybrid codes mix plug-in and non-plug-in) and passenger cars per 1,000 people.
+ Amended 2026-12-03 (owner decision): the colours are now the app-wide rating scale (`RATING` in `palette.ts`):
  21 nuances, dark red (worst) → red → light red → orange → yellow (neutral) → light green → green → dark green
  (best), interpolated in OKLab between those anchors; grey means no data or unknown. `referenceScale` takes up to
  four quantile steps per side (green better, red worse, yellow equal to the national value) instead of three blue /
  red steps; the same scale colours value bands (green/orange/red), flood severity (red side), correlation dots and
  dashboard bars of a directed indicator. Indicators without a direction keep the neutral blue quantiles (owner's
  choice: red/green only where a better side is defensible). Red and green are close for red-green colour-blind
  readers; the scale keeps lightness rising from both ends towards the yellow, and words + thumb icons still carry
  the meaning everywhere (legend groups, tooltips, table column, chart key).
+ Amended 2026-12-03 (owner decision, later the same day): every indicator's map is coloured against a reference, not
  only those with a direction. A rate is compared with its national value; a total (whose national value is the sum
  of all places) or a rate without a national value, with the mean of the places shown ("the average"). Indicators
  with a direction keep better = green / worse = red. Indicators without one are coloured green above the reference
  and yellow below it (yellow shades deepening to ochre at the minimum, a pale lime when equal), never red: a lower
  value is not a worse one. Their words say "Higher / Lower than …" with arrows, never "better / worse". Red stays
  only where a direction or a cited limit says worse (directed indicators, air-quality bands, flood depth).
+ Amended 2026-12-04 (wave 9; set by agents E, H and A and listed here by the main session; confirmed by the owner below).
  The 141 new directions follow this ADR's rule: each has an accepted better side or a cited target.
  - Eurostat, NUTS 2:
    - employment rate, all ages and sexes, higher (EU 2030 target: at least 78 % of people aged 20–64 in work;
      European Pillar of Social Rights Action Plan, COM(2021) 102);
    - LFS unemployment rate, lower (as `ro-registered-unemployment`);
    - NEET rate, lower (same plan: 9 % of people aged 15–29 by 2030);
    - at risk of poverty, and at risk of poverty or social exclusion, lower (same plan: 15 million fewer people);
    - early leavers, lower (European Education Area: under 9 % by 2030; Council Resolution 2021/C 66/01);
    - educational attainment: ISCED 0–2 lower, ISCED 3–8 and 5–8 higher (same resolution: tertiary attainment at
      least 45 % for ages 25–34);
    - R&D expenditure, per inhabitant and as % of GDP, higher (the EU's 3 % of GDP target, reaffirmed in COM(2020) 628);
    - life expectancy, higher; infant mortality, lower (SDG 3.2);
    - household income per inhabitant, higher (as GDP per inhabitant).
  - Census 2021: `unemployed_share_of_active`, lower.
  - ANMCS: `hospitals_accredited_share`, higher. Accreditation is the legal quality standard for hospitals (Law
    95/2006, title VII).
  - No direction: the per-capita counts of wave 9 (publisher checks, as counts).
+ Owner review 2026-12-04 (eighth session): all 141 kept. The OSM straight-line distances to the nearest hospital or
  pharmacy and the shares of residents beyond 5, 10 and 20 km are lower-is-better (owner decision; ADR-0036).
