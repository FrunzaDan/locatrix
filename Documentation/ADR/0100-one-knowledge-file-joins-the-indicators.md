# 0100: One knowledge file joins the indicators

- Status: Proposed (the owner approved the plan on 2026-12-22; asked for all four themes the same day; the Romanian texts await a look)
- Date: 2026-12-22

## Context

The app published 2,469 indicators by category and by source. About 1,370 relations between them existed (ratio inputs,
parts of totals, links found, two-source checks) and 236 written questions, each in its own file and read by its own
page. About 1,600 indicators had none. A visitor had to know a dataset's name to find what belongs together, and a place
page listed over a thousand values with no path through them.

## Decision

1. **Concepts are country content.** `Countries/<CC>/Content/concepts.json` says what indicators measure, as patterns on
   dataset and indicator ids. The closest pattern decides. What no pattern names inherits the concept of what it is
   made of (a ratio its count's, a part its whole's). No spec is edited, and new data usually joins by itself.
2. **One step, `knowledge`, publishes one file per country**, `knowledge/<CC>.json`: concepts, relations grouped by kind,
   themes. It holds names only. Values stay in the place files and coefficients in `links.json`, so nothing can disagree.
3. **A kind of relation is one entry** in `RelationSources.All`. Readers skip a kind they do not know, so a new kind needs
   no new contract version.
4. **The existing rules hold everywhere.** Justice is never joined with civic or identity data (ADR-0048), in a relation or
   in a concept. A relation is never called a cause.
5. **Gaps are reported.** Indicators in no concept, patterns that match nothing and relations left out are in the build report.
6. **Themes answer questions about a place** on its Overview: an ordered chain of concepts, never of datasets. Each step
   shows published values in fixed sentences. No written conclusion, no verdict beyond the existing better/worse words. The address names the theme
   (`topic`), so a link opens it. Four themes: schools, health, jobs and money, homes.
7. **A step names a written question, not the strongest pattern.** The strongest patterns of the first theme were mostly
   beside the point (pupils per teacher and the age of cars). The full list is in the value's details.

## Consequences

- With the current data every indicator is in one of 149 concepts, and 2 have no connection at all.
- A pattern such as `*/hospital_beds*` can pull a new dataset into the wrong concept when it uses a word in another
  sense: check the membership when adding data.
- The place page reads one more file, and the example questions, when its Overview opens.
- Different years and population bases are said, not harmonised. That is a later decision.
