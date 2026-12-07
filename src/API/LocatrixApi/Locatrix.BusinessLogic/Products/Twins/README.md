# Products/Twins: places that started alike

## What it is

`TwinsStep` (ADR-0066): for each country and level its pack declares a basis for (`ICountryPack.TwinBasis`, a Core
record `TwinBasisLevel`), every place's 5 nearest places of the same level at the start year. Each basis indicator is
read at its published period nearest the start year (within the tolerance, with values for at least half the places),
turned into a percentile rank among the places with every basis value (`TwinFinder`), and places are compared by
Euclidean distance over those ranks; ties by id. `TwinBasisRules` refuses sensitive, modelled and categorical entries
and caps the basis at 6. The rules are in `ai_docs/twins.md`.

## Sources

None of its own. It reads published datasets only.

## Builds

The report step `twins` (`--only twins`, or `--only <basis dataset>`) and `twins/<CC>/<level>.json`.

## Known source defects

- RO lau: the local budgets have no own revenue per inhabitant for 2015–2023, so the wealth control limits the start
  year to 2014 or earlier.

## Adding to it

A new basis or level: the pack's `TwinBasis`. A new rule: `TwinBasisRules` or `TwinFinder`, with a unit test. The step
registers in the module class.
