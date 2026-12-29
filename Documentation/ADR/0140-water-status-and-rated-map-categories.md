# ADR 0140: The status of waters, dykes, and map categories rated from bad to good

- Status: Proposed (assumed)
- Builds on: ADR-0015 (better or worse), ADR-0045 (line overlays), ADR-0070 (additive members), ADR-0076 (km inside places), ADR-0095 (one colour standard)

## Context

ANAR publishes Romania's third report under the Water Framework Directive on data.gov.ro (CC BY 4.0): the ecological and chemical status of every river,
lake and groundwater body. The classes run from bad to good by EU law. A layer's categories could only be drawn in naming colours, which say nothing about better or
worse, or by `severity`, whose three steps are all on the red side. Good status in red, or in blue, would break ADR-0095.

## Decision

1. **`OverlayCategory.rating`**, optional, -2 (worst) to 2 (best): for categories a cited standard ranks from bad to good. The web app draws them on the rating
   scale: dark red, red, yellow, green, dark green. All categories or none; never with a severity, ordered classes or a hue. The contract version stays 5 (ADR-0070).
2. **Three layers**: rivers and lakes by ecological status, groundwater by chemical status. Moderate is the yellow middle: the first class below what the law asks.
   A class no water has is left out of the legend, since a tiled layer cannot count its own.
3. **Km per place, not the number of water bodies.** A river's line is cut at the UAT boundaries. By number 67 % of the surface waters are in good status, by km of river
   54 %: the stretches below good are longer. The number would also count one river once in every place it crosses.
4. **The share in good status has a direction** (higher is better, Directive 2000/60/EC); km in moderate, poor or bad status are lower-is-better; km in good status and km
   assessed are amounts without a side.
5. **Dykes are neither good nor bad**: a layer and km per place, no direction, 0 where there are none. Their holder is not published.
6. **data.gov.ro, not the geoportal**: the same shapes have stricter terms in ANAR's INSPIRE service ([Research 17](../Research/17-inspire-geoportal.md)).

7. **Drinking water intakes without their names** (added 2026-12-29): a layer and a count by source of the water. At least two of the 3,577 names are of private
   persons and nothing in the file marks them, so none is published; an intake is called after its UAT. A line of wells is one intake, on the well nearest its middle.

## Consequences

- A place gets the status of the whole stretch that crosses it, although the cause may be upstream; the notes say so.
- The statuses rest mostly on 2018–2020 and many are carried over or judged by experts; each water's card says how sure its status is.
- Chemical status is good for 98 % of surface waters, so it is on the cards and not a layer of its own.
- The next report is due after 2027: the period (`WaterStatus.Period`) and the notes change by hand then.
