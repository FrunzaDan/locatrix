# ADR 0123: The place you point at is marked in every view of the page

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0095 (colours), ADR-0103 (sensitive data), ADR-0121 (one figure on the Overview)

## Context

A page often shows the same places as a map, a chart and a table. Only Explore marked a place in all of them, through inputs and
outputs wired by hand between the page and each part. Elsewhere, finding a map's place in the table meant reading for its name.

## Decision

1. **One service, `PointedPlace`, holds the place pointed at.** A page or panel provides it, never the root, so two panels do not
   light each other.
2. **Parts join by themselves.** The map, the small maps, the strip of all places and the scatter chart use the service when there
   is one. A row, bar or link joins with `[lxPointsAt]="id"`, which gives it the class `lx-pointed` while its place is lit.
3. **A part draws its own pointing as before** and only marks what another part points at. Leaving a part ends only its own pointing.
4. **Pointer and keyboard focus, not touch** (assumed): a tap keeps doing what it did (select, open, show the card).
5. **It marks, it does not move** (assumed): no list scrolls, no table turns its page and no map pans to follow the pointer.
6. **Scatter charts that hide which place a dot is** (sensitive data) neither point nor get marked.

## Consequences

- `hoverPlace` / `placeHovered` / `hoveredId` between the page and its parts are gone. A new list of places needs `lxPointsAt` only.
- A place outside the rows shown (another page of the table, another level) is marked nowhere else.
- The 3D correlation chart does not take part.
- The mark is `--lx-accent-soft` behind a row and `--lx-accent` around a card (`styles.scss`). It stands for no value.
