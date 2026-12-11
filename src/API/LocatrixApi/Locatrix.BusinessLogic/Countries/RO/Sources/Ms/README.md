# Ms: hospitals and health units

## What it is

Hospital beds and health units per county from health ministry and INSP workbooks (`CountySeries`).

## Sources

- `ms-hospitals` - Ministerul Sanatatii via data.gov.ro - CC-BY-4.0; `ms-hospitals-ogl` - old MS/yearbook files -
  OGL-ROU-1.0; `insp-hospitals` - INSP via data.gov.ro - CC-BY-4.0.

## Builds

`ro-ms-hospital-beds-county`, `ro-health-units-history`; ratio `ro-ms-hospital-beds-per-1000`.

## Known source defects

- 2020-2022 beds come from INSP's `unitati-cu-paturi` workbook in three year blocks.
- Yearbook signs: "-" not applicable, "..." not available: no value, never 0, reported per sign.
- Ratios come in pairs; see [Ckan](../../../../Sources/Ckan/README.md).
- No records behind the counts (ADR-0083): the yearbook and the yearly tables are county totals only; the 2015 and
  2018 "Lista unităților cu paturi" name each hospital and its beds, but a list for two of the eight years cannot be
  published (`ItemsWriter` checks every period of an indicator).

## Adding to it

A new layout: a block rule in the builder.
