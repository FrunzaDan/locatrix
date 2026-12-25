# Products/Relations: every tested indicator, one row per indicator

`RelationsStep` (ADR-0090, `--only relations`): for each country and level with ≥ 30 places, the indicators the links
step tests and the pack's controls at their latest period, over one list of places. Writes
`relations/<CC>/<level>.json`, and for the evidence of one pair `<level>.context.json` and one file per earlier period
(`RelationsContextFiles`, the same numbers). Rules in `RelationRules`. No source of its own. Rules: `ai_docs/pipeline/relations.md`.
