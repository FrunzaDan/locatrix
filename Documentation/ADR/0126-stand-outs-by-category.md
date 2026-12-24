# ADR 0126: A place's stand-outs are listed by category, the first few of each

- Status: accepted (owner asked to tidy the tab, 2026-12-24); choices marked assumed
- Builds on: ADR-0078 (tabs), ADR-0099 (Back), ADR-0118 (links that keep the place)

## Context

The Stands out tab drew every value in the top or bottom 10 % as one flat list: 266 rows and 846 links for Vaslui (22 screens of a
desktop), 998 rows and 3,118 links for Bucharest (86 screens). The indicator's name and the category under it led to the same page.
Many values tie at the very top or bottom, and then the page's order put near-identical figures of one dataset first.

## Decision

1. **Both lists, best and worst, go by category**, in the order of the page's tabs, a sub-category under its parent. The category is
   named once and opens its tab on the same place; a row keeps the links that lead somewhere of their own.
2. **A category shows its first 3 values and "Show all 58"; up to 5 are listed whole** (both assumed). The count beside its name,
   "3 of 58", always says what is held back.
3. **The most extreme come first, as before. Among equals (assumed): shares and rates before totals**, since a big place is highest in
   every total, **then each dataset's first value before any dataset's second.**
4. **An opened category stays open while the site is open** (`OpenedStandOuts`, in memory like the page's position), so Back from one of its
   values returns to it. It is not in the address.

## Consequences

- Which values stand out has not changed, nor their number: the tiles, the counts and the downloads are the same.
- Vaslui: 63 rows, 152 links; Bucharest: 75 rows, 184 links, before anything is opened.
- A value that is not among the first of its category is not found by the browser's own search until the category is opened.
- Paper shows what the screen shows, with the counts.
