# Products/Links: links found by the build

`LinksStep` (ADR-0058, `--only links`): for each country and level with enough places, `LinkFinder` tests every
allowed pair of published, observed, non-categorical, non-total indicators at the closest years both have (ADR-0101) and writes the
strongest to `links.json`; `LinkChanges` tests kept links on % changes (ADR-0088). Controls and families come from the
pack. Pairs inside one category and identity x justice pairs are never tested (ADR-0048). No source of its own.
Rules: `ai_docs/analytics-links.md`.
