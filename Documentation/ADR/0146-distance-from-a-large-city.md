# ADR 0146: What changes with the distance from a large city

- Status: Accepted (owner, 2026-12-31: "build it"; the details below are assumed)
- Builds on: ADR-0105 (distances start where people live), ADR-0145 (examples), ADR-0048 (ranked indicators), [Research 18](../Research/18-correlation-review.md) and [19](../Research/19-examples-for-every-analytics-tab.md)

## Context

Many things in Romania's communes change within about 15 km of a large city and hardly beyond it: people, age, jobs, new homes, exam marks. No tab could show it: Groups splits by commuting zone, which belongs to 33 cities of
very different size, and has no distance.

## Decision

1. **A large city has at least 150,000 residents at the 2021 census:** București, Cluj-Napoca, Iași, Constanța, Timișoara, Brașov, Craiova, Galați, Oradea, Ploiești, Brăila. The same eleven had over 200,000 registered people in 2011. The country pack gives
   the threshold, the build finds the cities. Medium cities also have a ring, a narrower one; most of the communes in it are in the last band, and the tab says that.
2. **The distance is a straight line** between the points where people live (ADR-0105), to the nearest of them. It is a dataset, `ro-large-city-distance`: kilometres, and which city is nearest (a category). So Groups, Correlation and Relations have it too.
   Links found does not test it: distance stands for much else.
3. **A tab of Analytics, "Distance":** the middle place (median) of each band, 0-10, 10-15, 15-20, 20-25, 25-30, 30-40, 40-60 and over 60 km, at one or two periods, or the middle % change between them. Communes only at first, since towns differ from communes at any distance;
   the large cities are never in a band. One city can be picked alone. A band under 5 places is not drawn. Under it, a table with the number of places and the middle half of each band.
4. Two periods on both sides of a break in the series are drawn, and the break is said; a change across a break is not given (ADR-0106).
5. Ask and point: the examples (`distances.json`) and the notes never say where "it stops".

## Consequences

- Rings differ: growth reaches about 25 km around București and 10 km around Craiova. The picker shows it; all cities together hide it.
- Neighbours are alike in this distance by construction, so Neighbours alike and Stands out leave it out (`ICountryPack.PositionIndicators`).
- The band over 60 km holds more than half of the communes, also those in the ring of a medium city (Șelimbăr, by Sibiu). The tab says who is in that band.
- Marks are shown for one year only: 2026 was the widest gap of twelve years, and a comparison with 2015 would have told a story that is not there.
- Straight lines ignore roads, rivers and traffic.
- The threshold is a choice: with 100,000 residents there would be 18 cities and a narrower ring.
