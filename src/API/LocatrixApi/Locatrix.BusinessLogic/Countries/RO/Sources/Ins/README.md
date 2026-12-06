# Ins: the national statistics institute

## What it is

INS is Romania's statistics office and the source of most per-UAT numbers. This folder holds its three source files; the
code is split into two modules: [Census](Census/README.md) (the 2021 census tables) and [Tempo](Tempo/README.md)
(the TEMPO online database and the population series). The SIRUTA register itself is code in
`Countries/RO/Geography`, see its [README](../../Geography/README.md).

## Sources

- `ins-siruta` - INS via data.gov.ro - CC-BY-4.0 (the UAT register and codes).
- `ins-census-2021` - INS - `ins-reuse` (commercial use allowed).
- `ins-tempo` - INS - `ins-attribution` (commercial use allowed).

## Builds

See the two module READMEs. Most ratios in `Products/Ratios` divide an INS count by `ro-population-uat`.

## Known source defects

Kept with the module that reads the file: Census and Tempo.

## Adding to it

A new INS product: a folder under this one with its module class and README; keep the `*.source.json` files here.
