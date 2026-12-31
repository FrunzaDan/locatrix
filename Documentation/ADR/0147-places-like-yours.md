# ADR 0147: Places like yours

- Status: Accepted (owner, 2026-12-31: "build it"; the details below are assumed)
- Builds on: ADR-0066 (places that started alike), ADR-0104 (written views), ADR-0105, ADR-0146, [Research 19](../Research/19-examples-for-every-analytics-tab.md)

## Context

A place's page compares it with every municipality, with its county and with places of its size. None of them is a fair yardstick for a commune next to a large city or for an old one in the hills. "Places that started alike" answers another
question: who was alike in 2014, and where they went.

## Decision

1. **The 20 places most alike today**, by five traits a town hall can hardly change soon: residents (2021 census, not the register), how close together people live, the share aged 65 and over, the distance from a large city, and
   the adults' schooling (2011, the latest census that has it by municipality). Each value becomes a percentile rank, but the residents a logarithm on the same spread (a rank put București beside Eforie, 8,600 residents); the nearest 20 by Euclidean distance. The reader can leave traits out, two at least stay.
2. **Why these:** over 12 outcomes the median of the 20 follows a place's own value more than twice as closely as with size alone (mean rank correlation 0.45 against 0.21), also for other years, other outcomes and 10 or 30 places. Without schooling it falls to 0.38. How close
   people live adds nothing measurable and stays because it is what people mean by alike.
3. **What is compared** and in which words is content, the written view `similar-places`: nine published, ranked indicators, never a trait. One that jumps from year to year is the mean of its last three years (jobs: two, since INS splits Vâlcea's employees differently from 2023), only for places with all of them.
   Exam marks of small schools count when the three years have 20 candidates together (ADR-0103); one year alone would leave out more than half of the places. Class size is the last school year's, after a break. Left out: pharmacies (a third of places have none), living space
   (census recounts, empty homes), registered unemployment (counties register differently), investment (budget titles).
4. **The build publishes values, the browser finds the places** (`peers/<CC>/<level>.json`), so leaving a trait out needs no other file.
5. **No score and no verdict:** for each measure the place's value, the 20 as dots, their middle half, and "higher than N of 20". No total, no better or worse, no colour that judges. A place whose 20th nearest is farther than 35 (93 places: București, Vaslui, Sinaia) is told that few are like it, and on what it differs. 35 is a judgement from reading the lists.
   A place where a fifth of the registered people live elsewhere is told that figures per registered inhabitant look low.
6. A tab of its own on a municipality's page, with "Places that started alike" under it; a way in from Compare. Counties have none: 42 are too few for 20 alike.

## Consequences

- Leaving one trait out changes about half of the 20; another year of the age share about two of them; the page names them all. "Higher than N of 20" is good to about two places, and the page says so.
- Similar on five traits is not the same: a mountain resort and a commune with a factory can be on one list. The page says what alike means here.
- Schooling is from 2011 and also follows from what a place offers; whoever minds can leave it out.
