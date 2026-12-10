# Twins: places that started alike (ADR-0066)

## What it is

Pipeline step `twins`: for each level the country pack gives a basis for, every place's 5 nearest places of the same
level at a start year, written to `twins/<CC>/<level>.json`. The place page shows them ("Places that started alike")
with their start values, distance and the paths of one indicator the reader picks. Ask and point: no verdict, no rank.

## Key files / paths

- `Locatrix.BusinessLogic/Products/Twins/`: `TwinsStep` (levels, credits, fingerprint, issues), `TwinBasisRules`
  (refusals, cap 6), `TwinBasisReader` (period nearest the start, streams only the wanted rows and yearly parts),
  `TwinFinder` (percentile ranks, nearest places).
- Basis: `ICountryPack.TwinBasis` → `TwinBasisLevel(level, startYear, toleranceYears, indicators)` (Core record).
  RO (`RomaniaPack`): population by domicile, density, the links step's `wealth` control, share aged 65+; counties +
  employees per 1,000 and agriculture's share of jobs, start 2012; UATs + living floor area per inhabitant, start 2014
  (no employees per 1,000 there: with own revenue it is the `jobs-and-revenue` family).
- Contract `Locatrix.Domain/Build/Twins.cs` → `twins.schema.json`; tests `Locatrix.Tests/Products/Twins/`.
- Web: `features/place/twins/` (`lx-place-twins`, pure helpers `twins.ts`), `LocatrixDataSource.twins(cc, level)`,
  translation area `twins`; e2e `e2e/place-twins.spec.ts`.

## How it works

- Basis entry refused (warning `twins.basis-refused`): sensitive (identity, justice, civic…), modelled, categorical,
  over 6 accepted; a basis without a population concept is a warning. Not published at the level, unreadable, or no
  period within the tolerance with values for ≥ 50 % of the places: `twins.basis-missing` (left out).
- Period: nearest the start year by its first 4 characters; ties: the year before the start, more places, earlier.
- Distance: each basis value → percentile rank 0–100 among places with every value ((mid-rank − 1) ÷ (n − 1) × 100,
  ties share), Euclidean distance; 5 nearest, ties by id; published with one decimal. Places missing a value are
  counted (`placesWithout`), not listed. A level needs ≥ 2 basis indicators and ≥ 10 places (`twins.level-skipped`).
- Dependent of the basis datasets only: `--only <basis dataset>` reruns it. Runs in the Links phase. Writes only
  when the content changes (not `generatedAt`).
- Web: the section loads the level file when it nears the viewport (`whenVisible`; never while its tab is hidden) or
  at once with `?twins` (the Analytics link from the first compared place), then held at the top for 2 s while the
  representation above loads (`hold-in-view.ts`; scrolling ends it). Paths: the dataset when it has ≤ 30,000 observations
  (`PATH_DATASET_LIMIT`), else the 5 twins' place files (the page's own file is reused); a file of another dataset
  version falls back to the dataset. Line colours: a categorical slot per place; sensitive indicator → neutral violet.
  Default indicator: first headline indicator offered at the level, else the first basis indicator.

## Gotchas / conventions

- Measured 2026-12-06 (RO): `build --only twins` step 1.4 s (12.0 s with whole-file reads before streaming); nuts3
  42 places, all compared; lau 3,180 of 3,181 (one place lacks own revenue 2014). Files: lau 820 kB raw / 187 kB gzip,
  nuts3 13.6 kB / 3.6 kB. A place file is ~45 kB gzip (lau), ~98 kB (nuts3); a dataset ~5.4–7.1 B gzip per observation.
- RO lau wealth (own revenue per inhabitant) has 2004–2014 and 2024 only: the start cannot move into 2015–2023.
- The distance is not a similarity percentage and is never coloured; equal distances within float noise may swap.
- Each twin row has a Compare link: the place page's side-by-side tab (`?vs=<id>`, UX wave 4).
