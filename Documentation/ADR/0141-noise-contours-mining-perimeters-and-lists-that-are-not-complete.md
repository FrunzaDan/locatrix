# ADR 0141: Noise contours, mining perimeters, and lists that are not complete

- Status: Proposed (assumed)
- Builds on: ADR-0015 (severity classes), ADR-0016 (tiles), ADR-0027 (coverage gaps), ADR-0076 (measured inside places), ADR-0140

## Context

Two sources found through the INSPIRE geoportal ([Research 17](../Research/17-inspire-geoportal.md)) show where something is, but not everywhere it is. The noise maps cover the busiest roads
outside cities, five stretches of railway and one airport. The mining regulator leaves out gold, silver, rare metals and radioactive ores.

## Decision

1. **No value instead of 0** for a place outside the bands or without a perimeter. "0 km² of noise" in the middle of a city, or "0 mines" at a gold mine, would be false.
   County and national values are the sums of what is on the list, and the notes say what is missing.
2. **Noise in three classes of 10 dB**, from the level EU law asks maps for: 55, 65 and 75 dB for the whole day, 50, 60 and 70 dB at night. More decibels are worse, so
   the classes use `severity`. The source's 5 dB bands of single road sections are merged per origin; where sections overlap the louder one counts.
3. **Area, not people.** The source's table of exposed people is per road section, adds people twice where roads meet and disagrees with its own totals. It is not published. Clar does not
   estimate people from a population grid either.
4. **Km² and share of noise are lower-is-better**; mining has no better side.
5. **A mining perimeter counts once**, in the place with its largest part; its km² are split between places.
6. `PlacePolygons` and `PlaceSums` in `Core/Geography` hold the measuring for any country.

## Consequences

- Large cities have small noise shares here. The notes on the layer and the dataset say that city streets are not mapped.
- A place that has only an edge of a perimeter shows 0 perimeters and some km².
- The noise maps change once in five years; the next are planned for 2027.
