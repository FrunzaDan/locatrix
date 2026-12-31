# Twins: places that started alike (ADR-0066)

Read when: you change the `twins` step.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

Pipeline step `twins` (Links phase): per level the pack gives a basis for, each place's 5 nearest places of the
same level at a start year, in `twins/<CC>/<level>.json`; a level whose file would pass 100 kB (RO municipalities) is
split per parent: that file is an index (`parts`), each part `twins/<CC>/<level>/<parentId>.json` holds the parent's
places and its twins' start values under other parents (`others`). The place page shows them ("Places that started alike")
with start values, distance and the paths of one indicator. Ask and point: no verdict, no rank, never coloured.

## Key files / paths

- `Products/Twins/`: `TwinsStep`, `TwinBasisRules` (refusals, cap 6), `TwinBasisReader`, `TwinFinder`. Contract
  `Locatrix.Domain/Build/Twins.cs`.
- Basis: `ICountryPack.TwinBasis` → `TwinBasisLevel(level, startYear, toleranceYears, indicators)`. RO: population
  by domicile, density, `wealth`, share aged 65+; counties + employees per 1,000 and agriculture's job share, start
  2012; UATs + living floor area per inhabitant, start 2014 (RO lau wealth has no 2015–2023).
- Web: `features/place/twins/` (`lx-place-twins`, `twins.ts`), area `twins`, under the similar places ([similar](../web/web-similar.md)), `e2e/place-twins.spec.ts`.

## How it works

- Refused basis entries (`twins.basis-refused`): sensitive, modelled, categorical, over 6. Unpublished, unreadable or
  < 50 % of places within tolerance: `twins.basis-missing`. A level needs ≥ 2 basis indicators and ≥ 10 places.
- Distance: each value → percentile rank 0–100 among complete places, Euclidean; 5 nearest, ties by id; one decimal.
  It is not a similarity percentage. Computed over the whole level, then split: twins cross parents.
- A dependent of the basis datasets only. Writes only when content changes; parts carry a hash the web appends
  (`?v=`); a part no longer written is deleted; a kept step must find every part its index names.
- Not "Similar places" (ADR-0147, [place-page-search](../web/place-page-search.md)): twins were alike at a start year, found by the build; those are alike
  today, by other traits, found in the browser. On a municipality's page the section stands under that tab, on a county's in Around.
- Web: loads the level file near the viewport (or at once with `?twins`), for a split level then the part of the
  place's parent (`twinsPartOf`, `LocatrixDataSource.twinsPart`); paths from the dataset when ≤ 30,000
  observations, else the twins' place files. Each row links to the side-by-side tab (`?vs=<id>`).
