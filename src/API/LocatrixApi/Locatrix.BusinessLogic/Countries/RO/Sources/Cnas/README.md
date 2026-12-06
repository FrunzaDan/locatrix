# Cnas: doctors and contracted providers

## What it is

The health insurance fund's lists, county level only. `CnasFamilyDoctorsBuilder`, `CnasOutpatientDoctorsBuilder` and
`CnasOutpatientIncomeBuilder` read the quarterly doctors workbooks per CAS (county house);
`CnasContractedProvidersBuilder` reads the contracted-provider lists.

## Sources

- `cnas-doctors`, `cnas-providers` - CNAS via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-cnas-family-doctors`, `ro-cnas-outpatient-doctors`, `ro-cnas-outpatient-doctor-income`,
`ro-cnas-contracted-providers`. Ratios in `Products/Ratios`: `ro-cnas-family-doctors-per-10k`,
`ro-cnas-outpatient-doctors-per-10k`, `ro-cnas-contracted-providers-per-100k`.

## Known source defects

- Doctors per CAS come in quarterly .xlsx; the AOPSNAJ house is national only (`geo.not_a_county`).
- Family doctors per 10,000 have no direction (no cited norm).
- Income tables publish a county mean only if every class and specialty is consistent (min <= mean <= max); a table
  that repeats the previous quarter in every row is dropped.
- Providers: lists dated 31.03 only; type from the resource name; county from the `CAS-XX` code checked against the house
  name; providers = distinct fiscal codes per house; names never read. No UAT level (addresses are free text).
- `Houses` (ISO county letters, "B" = Bucharest) is reused by Edu's teachers builder.

## Adding to it

A new list: a builder here that uses `Sources/Ckan` `CountySeries`; add its ratio spec in the country's `Specs/health/`.
