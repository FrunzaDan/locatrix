# ADR 0145: Examples in every Analytics tab, and one question about party and money

- Status: Accepted (owner, 2026-12-31)
- Amends: ADR-0144 (points 1, 4 and 5), ADR-0087 (what the Stand-outs tab holds equal, in the web app)
- Builds on: ADR-0063 and ADR-0070 (examples as content), ADR-0104 (written views), ADR-0106 (breaks), [Research 19](../Research/19-examples-for-every-analytics-tab.md)

## Context

After the Correlation tab (ADR-0144) the owner asked for the examples of every other tab to be studied the same way, over all the data. Groups had 38 examples, 22 of them on the mayor's party or on mayors who stayed, most near-copies.
Gaps had 21, one of them wrong because of an unmarked break. Over time had national charts only. Neighbours, Stand-outs and Relations had none and opened on whatever the build ranked first. Research 19 tested about 100 proposals and let other
readers try to disprove each.

## Decision

1. **Fewer and better, in every tab:** Over time 24 (12 before), Correlation 79 and 12 in 3D (77 and 14), Groups 10 (38), Gaps 11 (21), and five each in Neighbours, Stand-outs and Relations. The tests an example must pass are those of ADR-0144; one story stands in one tab
   unless another tab asks something else about it.
2. **Three new content files**, `clusters.json`, `standouts.json` and `relations.json`, in the pattern of `gaps.json`, published as additive optional members of the examples file. A Stand-outs example names no period (the tab's size and wealth are always the latest) and no place.
   Neighbours and Stand-outs open on their first example when the link says nothing.
3. **A chart over time may name places:** a figure of a written view has `places` (up to six) and `others` (the level's other places in grey). Places are chosen by a rule (the two ends, the largest cities), never picked for the story.
4. **Party and money, one exception.** ADR-0144 let no example set a party against money. One may ask whether town halls led by the party that came first in the county council election get more from the county council's fund. It names no party, was found alike under
   councils led by different parties and in three years, and its text says that the data does not show why. Its indicator, `ro-mayor-county-council`, says only same party, another party or independent. Everything else in ADR-0144, point 4, stands: nothing on
   investment or growth by party, no claim about corruption.
5. **Links found, three more rules** (amends ADR-0144, point 5): a link outside the votes needs a correlation that chance would hardly give among all the pairs tried; volunteers' map counts, population density and narrow age bands are never tested; nor is
   an indicator with one value in more than half of the places. Good links are lost too; the tab says that it leaves links out.
6. **The Stand-outs tab holds size and wealth equal, not age,** as its text, the build and the place pages always said: it reads the factors the build used.
7. **A figure known to be wrong is withheld** (ADR-0102), also when the error is in the source: exchanged rows, a region far below all its counties, land above twice a municipality's area. We never put the value right ourselves.
   A total that such a value moves by two points or more is withheld with it: Romania's share of registered land has no value now. Copied rows in a budget table (Dolj 2022) are looked for in every year.
   A zero we would write ourselves is not written for a large part that vanishes while its total stays (household gas of Tulcea).
8. **The new population base of 2022 gets a note, not a break:** a break would close most comparisons per resident before 2022 for a step of a few per cent in most counties.

## Consequences

- Most examples ask a question whose answer is "no" or "not as expected". That is intended.
- Counts per municipality from INS that moved by one percentage for a whole county are not used for change over time.
- The exception in point 4 is for this question only. Another one needs the owner's yes.
- "Do communes invest more than towns?" was approved and then left out: it counted one budget title, and with EU and PNRR projects the gap nearly disappears (2025) or turns (2023).
- The examples were chosen on the data of 2026-12-31. A new year can change an answer; the texts state none, so they stay true.
- The "keeps its link" wording of Relations uses one threshold for 42 counties and for 3,181 municipalities. So no example there uses "several at once" for counties.
