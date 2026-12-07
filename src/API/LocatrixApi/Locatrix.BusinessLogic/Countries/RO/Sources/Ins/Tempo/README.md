# Ins/Tempo: TEMPO matrices and the population series

## What it is

INS's TEMPO online statistics. `TempoClient` fetches matrices (retrying HTTP 5xx twice, 5 s then 10 s; never a timeout or
an empty answer). `TempoLocalityBuilder` (spec kind `tempo-locality`, 33 specs) and `TempoCountyBuilder` (kind
`tempo-county`, 13 specs; `TempoCountyLayout.cs` reads its dimensions) build from spec files. `TempoUatPopulationBuilder` and `TempoUatPopulationAgeBuilder` build the
population series. Sources: `ins-tempo` (`ins-attribution`, commercial use allowed) and `ins-siruta` (see [Ins](../README.md)).

## Builds

`ro-population-uat` (POP107D, from 1992), `ro-population-age-uat`, plus every spec of kind `tempo-locality` or
`tempo-county`: `grep -l '"kind": "tempo-' Countries/*/Specs/*/*.json`. Ratios in `Products/Ratios`
(`ro-population-age-structure`: shares, old-age dependency, women per 100 men).

## Known source defects

In [DEFECTS.md](DEFECTS.md): pivot zeros and hangs, `firstYear`, series breaks, justice, land fund, POP107D, age cells and
county matrices.

## Adding to it

A matrix: a spec file of kind `tempo-locality` or `tempo-county` in `Countries/RO/Specs/<category>/`; no code. A county
matrix with a second category (SCL109B: levels × forms) is read with `fixed` (one option of the other dimension) in
one file per dimension: `ro-graduates-county` (forms at "Total") and `ro-graduates-form-county` (levels at "Total").
