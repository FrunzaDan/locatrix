# Products/CityDistances: how far a place is from a large city

`LargeCityDistanceBuilder` (ADR-0146) builds `<cc>-large-city-distance`: for each lowest-level place the kilometres in a
straight line to the nearest large city (`large_city_distance_km`, 1 decimal) and which city it is (`nearest_large_city`,
a category). A large city has 0 and itself.

- The pack's `LargeCities` rule gives the population indicator, its period and the threshold; the build finds the cities.
  Romania: 150,000 residents at the 2021 census, eleven cities.
- Reads the residents' dataset and `geo/<CC>/centres.json` (step `place-centres`, ADR-0105); it runs again when either
  changes (`ICountryFileBuilder`). Sources and licences are the ones both name.
- A city's code is its rank by residents, 1 the largest: another census can renumber them, and links that name a code with them.
- Not tested in Links found (`LinkPairRules.NotTested`): distance stands for much else.

## Known defects

- Straight lines ignore roads, rivers and mountains. A place without a centre has no value (`derived.no-centre`).
