# Anmcs: hospital accreditation

## What it is

The quality authority's accreditation lists. `AnmcsAccreditationBuilder` reads them per county (county level only: the
addresses are free text).

## Sources

- `anmcs-accreditation` - ANMCS via data.gov.ro - CC-BY-4.0; `anmcs-accreditation-ogl` - same, 2018 package -
  OGL-ROU-1.0. The licence is checked per package.

## Builds

`ro-anmcs-hospital-accreditation`; its ratio `ro-anmcs-accredited-share` is in `Products/Ratios`.

## Known source defects

- Packages are found by organisation search, not by slug.
- Two .xlsx layouts: 2018-2022 give the "ciclul II" status including "in process"; 2023-2025 give categories only.
- The category is a Roman numeral, checked against its words.
- A county with no hospital in the list is 0.

## Adding to it

A new year or layout: extend `AnmcsAccreditationBuilder`; the licence is read per package.
