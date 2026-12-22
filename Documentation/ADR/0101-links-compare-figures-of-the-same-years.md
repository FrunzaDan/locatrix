# 0101: Links compare figures of the closest years

- Status: Accepted (owner, 2026-12-22: at most 10 years apart, at most 20 links per dataset)
- Date: 2026-12-22
- Amends ADR-0058 (which years a pair is tested at) and ADR-0096 (the most years apart)

## Context

The links step took each indicator at its own latest period. 249 of the 546 links compared figures three or more years
apart, such as births of 2025 with pensioners of 2021, although most of those pairs had a year in common. Since
ADR-0100 the links are also shown beside a place's own values, where the gap is plain to see.

## Decision

1. **A pair is tested at the closest years both sides have**, and at the newest of those. A quarter or month stands for
   its year, the last one of the year first. An indicator is a candidate in every year it has enough places in.
2. **An election keeps its own year** (`LinkPairRules.Recent`): the other side comes to it. Taking an older election
   because a census is closer to it would answer a question nobody asked.
3. **At most 10 years apart** (Romania's pack; it was 15). A control is taken at its year closest to the pair's newer side.
4. **At most 20 links per dataset and level**, strongest first. The pack's pairings (the vote against age, education,
   identity, income and jobs) stand outside it, as they do outside the list's 300.
5. **The link carries the middle of each side** (`middleX`, `middleY`: the 40th and 60th percentile over the places counted).
   With it a place's page says whether the place fits a pattern of any year from its own series, without loading the
   dataset. The place's values shown under a pattern are those of the pattern's years.
6. **The web app says the years**: under every pattern of a figure and of a category, and in Links found when they differ.
   Correlation opens two figures nobody chose years for at their closest years (`axis-periods.ts`). An address that
   names years keeps them.

## Consequences

- 385 of the 539 links now compare one year (180 before), and 109 are three or more years apart (249). Most of those set
  an election against the 2021 census.
- About a third of the list changed. Few links left because they became too weak: the limits let others in ahead of them.
- A link can be older than either figure's latest value: when one series ends in 2011, both sides are of 2011.
- The step reads every year of the tested indicators. It takes seconds more.
- The Relations tab keeps the latest periods: every pair at its own years would multiply its files.
- The written examples keep the years they were written for. Of the 42 with years three or more apart, eight moved to the
  census year or the closest to it (owner, 2026-12-22); the others ask about a later effect, a change, a projection or an
  election, or have no better year.
