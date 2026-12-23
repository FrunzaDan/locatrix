# 0103: Small groups are shown with their counts, not ranked

- Status: Accepted (owner, 2026-12-22: the limit of 20; no rank for infant deaths of one locality)
- Date: 2026-12-22
- Amends ADR-0027 (what a rank leaves out), ADR-0037 (ranks in the place files) and ADR-0087 (what stand-outs fit)

## Context

A percentage of few people looks as solid as one of thousands. In Biertan 3 of 11 pupils had an average of at least 5
at the national evaluation of 2026: the page said 27.3 %, "worse than" almost every other place, and nothing about the
11. A year earlier it was 6 of 12. One pupil more moves such a share by 9 points. One infant death in a village gave it
one of the worst infant mortality rates in the country.

## Decision

1. **Under 20 people or firms there is no rank.** A share, rate, mean or median over fewer than 20
   (`SmallGroups.Least`) keeps its value and gets the flag `small_group`; the catalog marks the flag `smallGroup`. It has
   no rank, percentile or band rank, and is not counted among the ranked places. Stand-outs neither fit nor list it. The
   web app also gives no verdict in words ("worse than the country").
2. **Infant deaths are never ranked among localities**, whatever the number of births (`unrankedAt`): one death changes
   the rate. Counties are ranked.
3. **The counts are said beside the share.** An indicator names its two published counts (`counts`), and the page writes
   "3 of 11 candidates". For a small group it adds the last three calendar years together, the sums divided, only when
   all three have both counts. Nothing is estimated.
4. **A count below 20 never stands out as low.** "1 firm" says that a place is small. It can still stand out as high.
5. **The value stays on the map and in its colour**, and in correlations, links, groups, gaps and Find: a rank or a
   verdict singles one place out, a pattern over thousands of places does not.

The rule is for ratios over people, pupils, births or firms. The median age of firms, over fewer than 20 firms, follows it too. Ratios over km, km² or inhabitants of a whole place are not
affected: no place has fewer than 20 inhabitants.

## Consequences

- At the 2026 national evaluation 1,315 localities are ranked instead of 2,444, so ranks of the others move.
- 20 is a limit of judgement, not of statistics: 5 of 25 is still uncertain. The counts let the reader see it.
- A new ratio over people or firms needs `smallGroup` in its spec; nothing adds it by itself.
- The map still colours a small group red or green; its flag is in the tooltip and the table.
