# ADR 0125: A figure leads to the Analytics tabs that can answer something about it

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0056 (links between pages), ADR-0100 (connected data), ADR-0118 (a link keeps the figure and the place)

## Context

Relations, Groups, Gaps and Clusters could be reached only from the tab bar of Analytics, and Stand-outs only from a place's own
stand-outs. Whoever looked at a figure on the map did not learn that these tabs can say more about it. Not every tab takes every
figure: a link to one that refuses it would open another figure with a notice.

## Decision

1. **`lx-analytics-links`: "Find out more in Analytics:"**, one link per tab, in Explore's side panel (under "Open in") and in a
   value's details (under the connected data). The two places are assumed; the dataset's page shows no level, so it has none.
2. **Each link has the tab's name and a question in plain words**: "Clusters: are neighbours alike?".
3. **One rule for the links and the tabs** (`shared/analytics/analytics-questions.ts`): the tabs offer their indicators with the
   same functions. `inRelations` is the twin of the build's `IndicatorPairs.NotTested`: change both.
4. **A link needs enough places with a value**: 30 for Relations, Clusters and Stand-outs, 5 for Gaps, 3 for Groups. Explore
   counts the values on the map; the details take the count of the place's file. While the count is unknown there is no link.
5. **The figure, the level and the period go along**; the place too, to Stand-outs, the only one of the five that can pick it out. That
   question is asked only about a place, so Explore reads the level's stand-outs file only then.
6. **A population or an area is not sent to Groups or Gaps**: how a population differs by size says nothing.

## Consequences

- With no tab to offer (a mayor's party, a region's figure with few places) nothing is drawn.
- Explore's count is of the period on the map, Relations uses its own period: for an old period with few values a link may be
  missing, or lead to the tab's notice.
- A new tab about one figure adds its rule, its link helper and its question here.
