# Products/Standouts: places far from what their size and wealth predict

`StandoutsStep` (ADR-0087, `--only standouts`): for each country and level with ≥ 30 places, every non-sensitive tested
indicator is fitted on the pack's `StandoutControlIds` (`StandoutFit`, percentile ranks, least squares); places with
|z| ≥ 2.5 list it. Writes `standouts/<CC>/<level>.json`. No source of its own. Rules: `ai_docs/pipeline/standouts.md`.
