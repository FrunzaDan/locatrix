# Products/Links: links found by the build

`LinksStep` (ADR-0058, `--only links`): for each country and level with enough places, `LinkFinder` tests every
allowed pair of published, observed, non-categorical, non-total indicators at the closest years both have (ADR-0101) and writes the
strongest to `links.json`; `LinkChanges` tests kept links on % changes (ADR-0088), never over a span a
break in a side's series falls into (ADR-0106; for a dataset with breaks every year of the span is read). Controls and families come from the
pack. Pairs inside one category and identity x justice pairs are never tested (ADR-0048). One link is kept per pair of near-copy
groups, and none that one control explains by more than half (ADR-0144). Outside the
pack's pairings a link must also be stronger than chance could make among so many pairs, with no value held by over half the places (ADR-0145). No source of its own.
Rules: `ai_docs/pipeline/analytics-links.md`.
