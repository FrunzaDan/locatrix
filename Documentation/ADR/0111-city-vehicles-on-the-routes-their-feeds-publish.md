# ADR 0111: City vehicles run on the routes their feeds publish

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0070 (additive fields), ADR-0074 (city transit on the clock; replaces its straight lines where a route fits),
  ADR-0110 (trains on their tracks)

## Context

Buses and trams crossed the map on straight lines from stop to stop, through houses and rivers. All 29 stored GTFS feeds have a
`shapes.txt`: the line each trip takes. Only one says, in part, where the stops lie on it.

## Options

- Routing on OpenStreetMap streets, as for the railway: a guess of the way where the operator has published it.
- **The feeds' own shapes** (chosen): the published route, under the feed's own licence, no new source.

## Decision

1. **A stop's place on its line** is the feed's `shape_dist_traveled` when it is complete and agrees with the stop's position. Else the
   line's passes by the stops are taken in the stops' order, those with the least squared distances, so loops and streets driven both
   ways are read right. Between passes about as near, the one that spreads the way evenly over the scheduled times.
2. **Nothing is bent to fit.** A line is refused, reported by kind (`transit.shape-*`) and its trips keep straight lines, when it stays
   over 100 m away from a stop, does not pass the stops in their order (or runs the other way), or would need over 150 km/h where the
   straight way does not. On 2026-12-23 99% of the stops were within 34 m of their line.
3. **One pattern, one line.** Trips with the same stops and different shapes (5 of about 3,000 patterns) become two patterns.
4. **Small files.** Lines lose the points within 3 m of the simpler line, as long as no place moves over 10 m along it; whole
   hundred-thousandths of a degree, written as steps; each line once per feed (`shapes`; a pattern has `shape` and `along`, metres). The
   fields are optional: an older file, or a feed without shapes, reads as before.
5. **Even speed between two stops**, along the line. The arrow follows the street (read 15 m behind and ahead). At a stop the vehicle is
   on the street beside the pole, so it never jumps.
6. **The page says which it is**: "route, as published with the timetable", or a straight line that is not the route.

## Consequences

- 98.4% of the trips (2,839 of 3,010 patterns) run on their route; 19 of the 29 feeds have at least 99% of their trips on one. The rest
  is mostly Buzău, Sinaia, Târgoviște and Tulcea (stops out of order, stops far from the line, trips without a shape).
- All feed files together: 6.2 → 8.2 MB, 1.04 → 1.58 MB gzipped; the largest, Bucharest, 420 → 504 kB gzipped.
- A wrong shape close to its stops cannot be told from a right one: it is drawn as published.
