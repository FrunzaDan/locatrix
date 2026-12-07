# Products/Links: links found by the build

## What it is

`LinksStep` (ADR-0058): for each country and level with enough places, every allowed pair of published, observed,
non-categorical, non-total indicators at their latest period, tested by `LinkFinder`; the strongest pairs are written to
`links.json` at the data root. Controls (size, wealth) are `LinkControlRef` and families `LinkFamily`, Core records
(`Core/Countries`) the pack returns. `RatioInputMap` maps a ratio to its
inputs. Forbidden pairs (identity x justice) are never tested. The rules are in `ai_docs/analytics-links.md`.

## Sources

None of its own. It reads published datasets only.

## Builds

The report step `links` (`--only links`) and `links.json`.

## Known source defects

- Pairs inside one category are not tested; sensitive categories follow the forbidden-pair rule (ADR-0048).

## Adding to it

A new control or pair rule: the pack's `LinkControls` / `LinkFamilies`, or `IndicatorPairs`, with a unit test. The step
registers in the module class.
