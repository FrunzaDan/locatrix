# Cnas: doctors and contracted providers

## What it is

The health insurance fund's lists per CAS (county house), county level only: quarterly doctors workbooks and
contracted-provider lists.

## Sources

- `cnas-doctors`, `cnas-providers` - CNAS via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-cnas-family-doctors`, `ro-cnas-outpatient-doctors`, `ro-cnas-outpatient-doctor-income`,
`ro-cnas-contracted-providers`; ratios `-family-doctors-per-10k`, `-outpatient-doctors-per-10k`,
`-contracted-providers-per-100k`.

## Known source defects

- The AOPSNAJ house is national only (`geo.not_a_county`).
- Family doctors per 10,000 have no direction (no cited norm).
- Income: a county mean only if every class and specialty is consistent (min <= mean <= max); a table repeating the
  previous quarter in every row is dropped.
- Providers: lists dated 31.03 only; type from the resource name; county from `CAS-XX` checked against the house name;
  providers = distinct fiscal codes; names never read. No UAT level (addresses are free text).

## Adding to it

A new list: a builder using `CountySeries` (`Sources/Ckan`); its ratio in `Specs/health/`.
