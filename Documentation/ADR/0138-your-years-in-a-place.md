# ADR 0138: A reader's birth year on a place's Overview

- Status: Proposed (assumed)
- Builds on: ADR-0104 (written views), ADR-0093 (key events), ADR-0103 (small groups)

## Context

What a place's figures say about a reader's own life was split over two views, "Your generation here" and "The climate of your
childhood", on two tabs with a field each. A reader had to find both.

## Decision

1. **One card on the Overview, "Your years here"**, after "In short": one field for the year of birth, then what the place's file says for
   that year: the reader's five-year generation, the people registered then and now, the hot days of the childhood years, and the age
   reached in the year of up to four key events.
2. **It adds no figure and no rule.** Numbers, limits and sentences are those of the views `generations`, `childhood` and `one-page`; each
   fact names its source and leads to its whole view, set to the same year. The two views stay as they are.
3. **The year is in the address only** (`years=`). Nothing is stored and nothing is sent. The card says so.
4. **Only a heading, a sentence and the field until a year is given.** No example year: a made-up reader's facts are nobody's.
5. What cannot be said is left out or says why; with fewer than two facts the card says that the figures say little.

## Consequences

- A copied link carries the birth year, as the childhood view's link already does.
- Regions have no such card: neither view has figures for them.
- The country's content does not rank its key events, so of more than four the card names the first, the last and two between.
