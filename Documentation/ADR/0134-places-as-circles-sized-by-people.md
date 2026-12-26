# ADR 0134: Places as circles sized by their people

- Status: Accepted (owner, 2026-12-27)
- Builds on: ADR-0095 (colours), ADR-0057 (population by concept), ADR-0105 (places' centres), ADR-0080 (split map)

## Context

A map of areas shows land. Large municipalities with few people fill the eye, and cities, where most people live, are specks.
"Places and people in each colour" says so in words under the map; the map itself did not show it.

## Decision

1. **A switch over Explore's map, "Areas | People".** Areas stay the default. `draw=people` in the link; areas are left out.
2. **A circle's area is its number of people**, its colour the one its area has. Only the size is new, so ranks, words, legend
   and tables do not change.
3. **One size per person.** It follows from the country's box and everyone counted, so a circle means the same at every level and on every
   screen. With each zoom a circle's area doubles while the land's grows fourfold: circles that overlap part closer in.
4. **The smallest circle is a visible dot** (1.25 px radius), larger than to scale; the bar says below how many people.
5. **Small circles over large ones, slightly see-through.** Areas stay as thin outlines and still answer to pointer, touch and keyboard,
   so a village's dot need not be hit exactly. On a level of more than 200 places the outlines come in only as the reader zooms in
   (from zoom 7.5): far out, thousands of them hid the dots. The larger level's outlines stay.
6. **People as in "Places and people in each colour"**: the population of the nearest year, with its year, whom it counts, its flags and source.
   Places without a figure or position have no circle, and their number is said.
7. **Middles are where people live** for the finest level, the middle of the area for the others.
8. **Off, with the reason, while two maps are compared** and where no population is published. The choice stays in the link.
9. **Sensitive and categorical figures can be drawn too**: the colours and cautions are the same, and a population is not a figure they may not
   stand beside.

## Consequences

- The population and the middles are read only once "People" is chosen.
- Coverage gaps keep their hatching on the area, fainter; their circle is grey like "no data".
- The size legend names other round numbers as the reader zooms; a downloaded image has it for its own zoom.
- God's Eye and embeds draw areas only.
