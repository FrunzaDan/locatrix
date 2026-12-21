# Ins: the national statistics institute

INS is Romania's statistics office and the source of most per-UAT numbers. This folder holds its source files; the code
is in two modules: [Census](Census/README.md) (2021 and 2011 censuses) and [Tempo](Tempo/README.md) (TEMPO and the population
series). SIRUTA is read in [Geography](../../Geography/README.md).

## Sources

- `ins-siruta` - INS via data.gov.ro - CC-BY-4.0 (the UAT register and codes).
- `ins-census-2021` - INS - `ins-reuse` (commercial use allowed).
- `ins-census-2011` - INS - `ins-reuse` (commercial use allowed; the 2011 pages state no licence of their own).
- `ins-tempo` - INS - `ins-attribution` (commercial use allowed).

Builds and source defects: in the two module READMEs. A new INS product: a subfolder with its module and README; the
`*.source.json` files stay here.
