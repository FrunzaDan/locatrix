# ADR 0107: The ministry's schools on the map, only at positions that pass a check

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0013 (overlays), ADR-0020 (exam results never per school), ADR-0083 (records behind counts), ADR-0104 (written views)

## Context

The map had only OpenStreetMap's schools: 5,715 points, against 17,433 units in the Ministry of Education's school network.
The ministry's list has addresses but no positions. Two open files give positions for its SIIIR codes, both worked out from the
postal addresses: Eurostat's (GISCO, April 2025, every unit) and the ministry's own (2017, 15,215 of the units). Both put some
schools in the wrong place: 784 of Eurostat's lie 1 km or more outside the school's own municipality, some hundreds of km.

## Decision

1. **The list is the ministry's; only the position comes from elsewhere.** Names, addresses and ownership are those of the school
   network of the current school year. Telephone numbers and e-mail addresses are never read.
2. **A position is used only if** it lies in the unit's own UAT, and it is not a point where units of different villages, or of
   three or more streets, were put together (a guess at the town, not the school).
3. **Eurostat's first, the ministry's of 2017 next.** Where they are more than 1 km apart and OpenStreetMap has a school at one of
   them, Eurostat's is the closer one twice as often (458 to 225). A unit with neither is left off, and counted in the build
   report and in the layer's notes.
4. **Every point says its position is approximate** and the year it is from.
5. **Three layers**: kindergartens and nurseries, schools up to grade 8, high schools and post-secondary schools. A unit is in the
   layer of every level it offers, as Eurostat reads the ministry's data. A unit without a stated level is placed by its name and
   says "Level not stated".
6. **Units at one position are one point** that names them all. Its colour is the highest level offered there, from one list shared by
   the three layers: the map gives colours by a category's place in its layer's list, so three lists would have given one colour
   three meanings. The card adds the classes (P–IV, V–VIII, IX+).
7. **No exam result per school**, on the map or in its card (ADR-0020).
8. The OpenStreetMap layer stays, listed after these. A figure of a written view may name its `layers`: "What is here" links its
   count of schools to them. A layer may also have other words people ask for it by (`<layer>/words` in `map-gaps`), because "școală"
   does not match "Școli".

## Consequences

- About 3 % of the kindergarten groups, 2 % of the schools and 1 % of the high schools are not on the map; the ministry's count
  for the locality still has them, and its list names them.
- The nearest school on the map need not be the nearest one: positions can be several hundred metres off. Never a basis for
  distances per locality.
- No filter by level was built: a layer per kind does the same with what the map already has.
