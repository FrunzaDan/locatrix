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
