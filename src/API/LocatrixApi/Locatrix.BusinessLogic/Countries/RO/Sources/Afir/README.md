# Afir: rural development projects

## What it is

The rural investment agency's list of applications to the rural development programme PNDR 2014–2020: contracted projects
per UAT, by SIRUTA code.

## Sources

- `afir-pndr-projects` - AFIR via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-rural-development-projects` (`AfirProjectsBuilder`); ratio `rural_contracted_per_inhabitant` in
`ro-public-money-per-inhabitant`.

## Known source defects

- One row per application, 44,001 of 74,561 contracted. The file is of July 2023 and was not updated since.
- No currency: the fixed grants (15,000 for measure 6.3, 40,000 for 6.1) show euro.
- 257 contracted projects have more paid than contracted; published as listed (`source.paid_over_contracted`).
- One project carries a village's code (Ciocile, Brăila); it goes to the commune through SIRUTA.
- The columns `denumirebeneficiar`, `titluproiect`, `codproiect`, `latitude` and `longitude` are never read: most
  beneficiaries are people. No records (ADR-0083) for the same reason.
- `www.afir.ro` answers 403 to the logo step, so the source has no logo.

## Adding to it

The 2007–2013 programme is the package's other file (`proiectepndr2013.csv`), not opened. A new measure: one line in `Parts`.
