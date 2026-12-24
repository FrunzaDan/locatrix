# ADR 0120: From a count to the things it counted on the map, and back

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0083 (records behind counts), ADR-0084 (value details), ADR-0104 (written views), ADR-0118 (links that keep the figure)

## Context

"12 pharmacies" listed the twelve, and the map had all twelve as points, but nothing joined the two. No published file said
which layer shows what a count counted.

## Decision

1. **The pairs are country content**: `Countries/<CC>/Content/views/count-layers.json`. A figure's `refs` are the counts, `layers`
   the map layers, `group` the one kind of the layer's legend that is counted, `texts.partial` why some are not on the map.
2. **The build holds each pair against the published files, record by record** (`CountLayers`): the source's id is a point of the
   layer, in the same place, of the right kind; at least half are on the map (assumed), and all of them unless `partial` says why
   not; and **the layer shows nothing more than was counted**. Points outside every place, or of a year not counted yet, are no
   fault. A pair that fails is left out alone, with the warning `content.count-layer`.
3. **In a value's details, "Show them on the map"** opens God's Eye on the place with the layer, the other kinds off and the
   count's own year. Each record links to its own point, where every record is on one layer.
4. **On a point's card, "Counted in"** opens the place's page at that count.

Matching ids without the place is not safe: 429 fuel stations "match" places of worship that only share a number.

## Left out

- Counts of a part of a layer: private schools, schools with legal personality, earthquakes of magnitude 4+. The map would show
  18,695, 8,707 and 463 more than were counted.
- Archaeological sites: 926 of 27,502 have a point. Fire detections: no records to check.

## Consequences

- A new count with records and a point layer needs one entry in the view. A new version of a layer runs the content step again.
- School units: 15,062 of 17,433 have a position. The link says so, and single schools get no link of their own.
