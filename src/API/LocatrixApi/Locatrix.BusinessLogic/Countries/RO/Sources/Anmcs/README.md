# Anmcs: hospital accreditation

## What it is

The quality authority's accreditation lists, per county only (addresses are free text).

## Sources

- `anmcs-accreditation` - ANMCS via data.gov.ro - CC-BY-4.0; `anmcs-accreditation-ogl` - same, 2018 package -
  OGL-ROU-1.0. Licence checked per package.

## Builds

`ro-anmcs-hospital-accreditation`; ratio `ro-anmcs-accredited-share`.

## Known source defects

- Two .xlsx layouts: 2018-2022 give the "ciclul II" status including "in process"; 2023-2025 categories only.
- The category is a Roman numeral, checked against its words. A county with no listed hospital is 0.
- Records behind the counts (ADR-0083), county level: one per counted row (a hospital listed twice is two). Name
  (`Cnas/HealthProviderNames`, a list of establishments), category or status as written; 2018-2022 add ANMCS code,
  type, address, website and the supervising authority when it is a public body (never a private owner); 2023-2025 the
  period of the category. E-mail never read.

## Adding to it

A new year or layout: extend `AnmcsAccreditationBuilder`.
