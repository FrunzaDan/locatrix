# Products/Twins: places that started alike

`TwinsStep` (ADR-0066, `--only twins`): for each level the pack gives a basis for (`TwinBasis`), every place's 5
nearest places of the same level at the start year, by Euclidean distance over percentile ranks of the basis
indicators (`TwinFinder`). `TwinBasisRules` refuses sensitive, modelled and categorical entries and caps the basis at
6. Writes `twins/<CC>/<level>.json`; a level whose file would pass 100 kB (`DefaultSplitBytes`) is split per parent:
that file becomes an index of `twins/<CC>/<level>/<parentId>.json` parts (wave F2). No source of its own. Rules:
`ai_docs/twins.md`.

## Known source defects

- RO lau: local budgets lack own revenue per inhabitant for 2015–2023, so the start year is 2014 or earlier.

Adding: a basis in the pack's `TwinBasis`; a rule in `TwinBasisRules` or `TwinFinder`, with a unit test.
