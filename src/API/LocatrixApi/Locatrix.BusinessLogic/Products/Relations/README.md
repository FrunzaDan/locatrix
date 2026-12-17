# Products/Relations: every tested indicator, one row per indicator

`RelationsStep` (ADR-0090, `--only relations`): for each country and level with ≥ 30 places, the indicators the links
step tests (`TestedIndicators`, `IndicatorPairs.NotTested` null; sensitive ones included, the web app keeps the pair
rules) and the pack's controls, at their latest period with ≥ 30 places (`LatestValues`, coverage gaps kept as in Links
found), rounded to each indicator's decimals, over one list of places sorted by id. Writes
`relations/<CC>/<level>.json` (`RelationsArtifact`). No source of its own. Rules: `ai_docs/relations.md`.

`RelationRules` (pure): a ratio's `Inputs` (its terms' indicators, a single population or area denominator left out, as
the links step) and `PerInhabitant` (the denominator is one indicator whose catalog concept is `population.*`; an
observed rate a source publishes per inhabitant is not marked, its divisor is not published); the earlier period (the
year closest to 5 before the latest, 3–10, the more recent of two equally close, ≥ 30 places); the register ratio
(`ICountryPack.RegisterCensus`, 3 decimals). `Population`: the pack's first `PopulationIndicators` entry with values at
the level. `Parents`: the links' within-parent level (`LinksStep.Groups`); null where no parent has ≥ 8 places.

Adding: a rule in `RelationRules` or a pack member, with a unit test (`RelationsStepTests`).
