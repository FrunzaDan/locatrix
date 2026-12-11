# Twins: places that started alike (ADR-0066)

## What it is

Pipeline step `twins` (Links phase): per level the pack gives a basis for, each place's 5 nearest places of the
same level at a start year, in `twins/<CC>/<level>.json`. The place page shows them ("Places that started alike")
with start values, distance and the paths of one indicator. Ask and point: no verdict, no rank, never coloured.

## Key files / paths

- `Products/Twins/`: `TwinsStep`, `TwinBasisRules` (refusals, cap 6), `TwinBasisReader`, `TwinFinder`. Contract
  `Locatrix.Domain/Build/Twins.cs`.
- Basis: `ICountryPack.TwinBasis` → `TwinBasisLevel(level, startYear, toleranceYears, indicators)`. RO: population
  by domicile, density, `wealth`, share aged 65+; counties + employees per 1,000 and agriculture's job share, start
  2012; UATs + living floor area per inhabitant, start 2014 (RO lau wealth has no 2015–2023).
- Web: `features/place/twins/` (`lx-place-twins`, `twins.ts`), area `twins`, `e2e/place-twins.spec.ts`.

## How it works

- Refused basis entries (`twins.basis-refused`): sensitive, modelled, categorical, over 6. Unpublished, unreadable or
  < 50 % of places within tolerance: `twins.basis-missing`. A level needs ≥ 2 basis indicators and ≥ 10 places.
- Distance: each value → percentile rank 0–100 among complete places, Euclidean; 5 nearest, ties by id; one decimal.
  It is not a similarity percentage.
- A dependent of the basis datasets only. Writes only when content changes.
- Web: loads the level file near the viewport (or at once with `?twins`); paths from the dataset when ≤ 30,000
  observations, else the twins' place files. Each row links to the side-by-side tab (`?vs=<id>`).
