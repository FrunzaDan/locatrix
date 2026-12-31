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

- The AOPSNAJ house is national only (`geo.not_a_county`). It sends family doctors in some quarters only, so it is in no value of
  `ro-cnas-family-doctors`: the country is the sum of the 42 county houses, and has no value when one is missing.
- A house with 0 family doctors in every class sent no data (Prahova 2022-Q2, Constanța 2022-Q4, Dâmbovița 2024-Q4): no value.
- A county row repeated in a table is reported (`DuplicateObservation`) and counted once, in the county and nationally.
- Income: a county mean only if every class and specialty is consistent (min <= mean <= max); a table repeating the
  previous quarter in every row is dropped.
- Providers: lists dated 31.03 only; type from the resource name; county from `CAS-XX` checked against the house name;
  providers = distinct fiscal codes. No UAT level (addresses are free text).
- Records behind the provider counts (ADR-0083), at county level: one per fiscal code with the list's type (2025,
  2026). Name and fiscal code only for a legal entity (`HealthProviderNames`): a practice named after its doctor, a sole trader, an SCM or a name with a common given name has neither. 2024 lists have no
  type column, so a nameless 2024 record is empty. A company named after a surname alone cannot be told apart.

## Adding to it

A new list: a builder using `CountySeries` (`Sources/Ckan`); its ratio in `Specs/health/`.
