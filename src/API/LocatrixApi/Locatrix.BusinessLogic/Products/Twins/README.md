# Products/Twins: places that started alike

`TwinsStep` (ADR-0066, `--only twins`): for each level the pack gives a basis for (`TwinBasis`), every place's 5
nearest places of the same level at the start year (`TwinFinder`). Writes `twins/<CC>/<level>.json`, split per parent
when over 100 kB. No source of its own. Rules: `ai_docs/pipeline/twins.md`.

## Known source defects

- RO lau: local budgets lack own revenue per inhabitant for 2015–2023, so the start year is 2014 or earlier.
