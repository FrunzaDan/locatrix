# Products/Links: links found by the build

`LinksStep` (ADR-0058, `--only links`): for each country and level with enough places, `LinkFinder` tests every
allowed pair of published, observed, non-categorical, non-total indicators at their latest period and writes the
strongest to `links.json`. `LinkChanges` tests each kept link on % changes over the longest 3–10-year span
(ADR-0088), reading only those years (`LatestValues.ReadPeriods`). Controls and families come from the pack (`LinkControlRef`, `LinkFamily`); `RatioInputMap`
maps a ratio to its inputs. Pairs inside one category and identity x justice pairs are never tested (ADR-0048). No
source of its own. Rules: `ai_docs/analytics-links.md`.

Adding: the pack's `LinkControls` / `LinkFamilies`, or `IndicatorPairs`, with a unit test.
