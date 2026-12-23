# The air at the nearest station (view `air`, ADR-0104, ADR-0108)

On a locality's environment tab, among the views at its top: for each pollutant, the nearest official station with a yearly mean, its value for every
year and how that compares with the EU limits. Measured values only, never an estimate for the locality.

- `place-air.component.ts`: the card. `@defer (on viewport)`: the stations' layer (about 0.2 MB) and the localities' centres load only
  when the card is on screen.
- `air-stations.component.*`: loads both, the table of years, the other stations nearby, the notes.
- `nearest-air.ts`: pure calculations.

Content (`Countries/<CC>/Content/views/air.json`): one figure per pollutant, with `refs: []` and the map layer in `layers`. The first
figure's `number` is the distance limit in km. Text `what` of a figure, `who` of the view. The view is there where the country has the
layer, only at the finest level (`FINEST_LEVEL_VIEWS`).

What it reads from the layer, by the figure's id: `<id>Mean` (the layer's own year), `<id>Mean<year>` (earlier years), their `bands`
(limits) and `group` (how `pollutants` names it). The station's type is the layer's colour property.

Rules:

- The nearest station **with a yearly mean in any year** is chosen; nearer ones that list the pollutant without one are named.
- The distance and the limits are compared with the numbers as written (one decimal).
- A year without a value at any station has no column: its measurements are not published yet.
- Farther than the limit: the station is named with its distance, its values are not shown.
- No station near for any pollutant: "we do not know how clean or polluted the air is here", never "clean".
