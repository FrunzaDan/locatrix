# ADR-0096: What Links found leaves out, and who voted for whom

**Status:** Accepted (owner, 2026-12-21). Amends ADR-0048 (who may be named) and ADR-0058 (which pairs are tested).
Amended by ADR-0144 (what religion, ethnicity and mother tongue are tested against, a census group now needs 1 % everywhere; near-copies; links a control explains).

## Context
Links found ranks pairs by strength alone. The owner went through 57 of its 368 links and kept 43. All six that set
turnout or the voters' age and sex against another topic were rejected; 99 links of the file were of that kind. What the
owner wants of elections is who voted for whom, against the voters' age, education, income and jobs, and religion and
ethnicity. Neither vote choice nor education level per county or municipality was published.

## Decision
- **The country pack declares what the links step leaves out** (`ICountryPack.LinkPairRules`): indicators never tested,
  a least national value for shares of groups, how recent the latest value must be, pairings (indicators tested only
  against named partners), and the most years between two periods. The indicators stay published, and Correlation and
  Relations still offer them.
- **Romania's rules:**
  - Turnout is never tested. The voters' age and sex are tested only against the vote of the same election, round and
    year, also inside one category.
  - A vote share is tested only against the four topics the owner chose: the voters' age and sex, education level,
    income and jobs, and religion and ethnicity. Tested against everything, it filled the list with pairs such as a
    candidate and a county's sewer network.
  - Only the latest elections: a vote share counts when its last year is at most one year behind its dataset's newest
    (today both presidential votes, 2024 annulled first round and 2025, and the 2024 Chamber and European votes). Each
    election in that window is tested on its own, with the voters' age and sex of the same election: a candidate of both
    2024 and 2025 has two results (owner, 2026-12-21; the latest alone had left out Elena Lasconi, under 3 % in 2025).
  - A census group needs 0.1 % of the residents (about 19,000 people), and 1 % to be set against the vote (owner,
    2026-12-21: agnostics marked large cities, Jehovah's Witnesses marked Transylvania); a party or candidate 3 % of the national vote.
  - The two periods are at most 15 years apart (10 since ADR-0101): the municipalities' education level is of the 2011 census and stays
    testable; school spending of 2005 does not.
  - "Other" and "independent" vote lines are remainders, not a choice, and are never tested.
- **A pairing has its own quota**: the limits per category pair and per indicator count inside the pairing, and its links
  do not use the list's 300. A pairing's link is over the limit per indicator only when both sides are: otherwise the
  first four links of "higher education" closed it to every other party. Without this, votes and identity crowded each
  other and the other topics out.
- **A link that repeats a kept one with the sign turned is dropped**: in a run-off of two, one share is 100 % minus
  the other, so every link of one candidate is the other's, reversed. The stronger is kept, or the first of a tie.
- **Vote choice is published** per municipality, county and country from AEP's polling-station results
  (`ro-vote-presidential`, `ro-vote-parliamentary`, `ro-vote-european`), sensitivity `civic`: no direction, no rank,
  never paired with `justice`.
- **Presidential candidates are named** (owner, 2026-12-21), beside members of parliament the only people who are.
  Independents at other elections are published as one sum, and a party named after a person by its abbreviation.
- **Education level** comes from INS's censuses: counties 2021, municipalities 2011, the last census INS published it
  for by municipality (`ro-census-education`, `ro-census-education-shares`). The links name the year.

## Consequences
- The links compare places, never voters: a party's larger share where voters are older does not say how older people
  voted. The caveat above the list says so.
- The list grew: 455 county links and 91 municipality links on 2026-12-21, 155 and 32 of them of votes.
- Of the census groups, the Hungarian, Romanian, Orthodox, Roman Catholic and Reformed shares have vote links; the
  Roma share and the Pentecostals pass the 1 % and have none of |ρ| ≥ 0.5.
- An indicator can stand in the list at two years. A category's page names no years, so it lists a pair once per level.
- A new election needs its vote file and its presence file for the voters' age and sex pairs to appear.
- The bounds are choices, not measurements: a few links the owner kept in the review (Bulgarian ethnicity and firms
  with losses) fall under them.
