# ADR 0104: Written views filled by country content

- Status: accepted (owner, 2026-12-22: "yes, build all four batch 1 ideas, after that batch 2")
- Builds on: ADR-0063 (country content), ADR-0070 (additive members), ADR-0102, ADR-0103

## Context

New parts of the site answer one plain question with several datasets: what is here, where the local budget goes, how many of
your generation are here, the climate of your childhood, by train to work (later also `claims`, `one-page`, `find-questions` and
`map-gaps`, the layers known to be incomplete). Each needs to know which indicators to read and who
counts them ("INS counts 0 family doctors with their main job here"). The web app names no country and no dataset.

## Decision

1. **A view belongs to the app, its figures to the country.** The app knows a view by its id and knows how to read its figures.
   `Countries/<CC>/Content/views/<id>.json` lists the figures (published indicators, a label, an icon, a group, a number, a
   range) and the words only that country can give, in every language. The content step checks each against the catalog and
   publishes them as `views` in `content/<CC>.json`.
2. **A view with a problem is left out whole** and reported (`content.invalid`): half a list or half a sum would mislead.
3. **A country without a view's file does not show the view.** A place without the view's first figure does not either.
   "What is here" is a list: it shows when any of its figures can be read, a missing one said as such.
4. **On a place's page** "What is here" is on the Overview, on a phone before the map. The others sit at the top of the category tab of their first figure, and
   the Overview links to them, so the Overview does not grow with each view.
5. **Words.** A view states published values and sums, differences or shares of them, and says which. "0" is said as what the source
   counts, a missing value as what the source does not list; never yes or no, never "since", never a cause or a forecast. A
   flagged or withheld value is never used without its flag (ADR-0102), and a small group is never ranked (ADR-0103).

## Consequences

- A new view needs web code and one content file; no pipeline code.
- `content/<CC>.json` is read on every page, so view files stay short.
