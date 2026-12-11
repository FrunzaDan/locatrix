# ADR-0015: Map colours say better or worse than the national value

**Status:** Accepted (2026-12-02). Adds `direction` to the indicator contract (ADR-0009); extends the bands of
ADR-0013 to county and municipality fills.

## Context
Every indicator was coloured with the same neutral quantile ramp, so a dark county meant "high" whether high was good
(GDP per inhabitant) or bad (unemployment). The owner wants colours to say better or worse. County and municipality
indicators have no legal limit, but every dataset has a national value. Fixed bands (±10 %) would be invented numbers.

## Decision
- `IndicatorDefinition.direction`: `higher-is-better` | `lower-is-better`, set in the pipeline only where one side is
  defensibly better or a cited target says so. Refused on counts and totals.
- Diverging scale around the reference: which side is better comes from the direction; classes within each side are
  quantiles of the distance to the reference, so every break comes from the data.
- Colour never carries meaning alone: legend groups ("Better than …" / "Worse than …" with thumb icons and the
  reference value), tooltips, panels and CSVs (`compared_with_country`) say it in words.
- Ranks follow the direction: rank 1 = best ("5th best of 42"); otherwise rank 1 = highest ("5th highest of 42").

## Consequences
+ A dark red area reads "much worse than the country" on every directed map; a direction is one argument in a builder.
− A direction is a judgement: kept to widely accepted cases, changed only by a reviewed code change.
− Bucharest pulls up the national GDP per inhabitant, so most counties show as worse; the legend shows the reference.

## Amendments
- **2026-12-03, electric cars.** `electric_car_share` is higher-is-better (Regulation (EU) 2023/851: 0 g CO2/km for
  new cars from 2035, https://eur-lex.europa.eu/eli/reg/2023/851/oj). Hybrid share and cars per 1,000 stay neutral.
- **2026-12-03, rating scale.** Colours are the app-wide `RATING` scale (`palette.ts`): dark red (worst) → yellow
  (equal) → dark green (best), OKLab-interpolated, up to four quantile steps per side; grey = no data.
- **2026-12-03, every map against a reference.** A rate is compared with its national value; a total, or a rate with
  none, with the mean of the places shown. Without a direction: green above, yellow below, never red; words say
  "Higher / Lower than …". Red only where a direction or a cited limit says worse.
- **2026-12-04, wave 9.** 141 directions added, each with an accepted better side or a cited target: Eurostat NUTS 2
  employment rate (EU 2030: 78 % of ages 20–64, COM(2021) 102), LFS unemployment, NEET (9 % of 15–29), poverty risk and
  AROPE, early leavers (< 9 %, Council Resolution 2021/C 66/01), attainment (ISCED 0–2 lower; 3–8 and 5–8 higher;
  tertiary ≥ 45 % of 25–34), R&D (3 % of GDP, COM(2020) 628), life expectancy higher, infant mortality lower (SDG 3.2),
  household income higher; census `unemployed_share_of_active` lower; ANMCS `hospitals_accredited_share` higher (Law
  95/2006, title VII). Owner kept all 141 (2026-12-04); OSM straight-line distances to hospital or pharmacy and the
  shares beyond 5/10/20 km are lower-is-better (ADR-0036).
