# Mdlpa: development ministry programmes and PNRR chargers

## What it is

The development ministry's money programmes and EV-charger list. Each money indicator names its `moneyBasis`
(ADR-0046). Local budgets have their own module: [LocalBudgets](LocalBudgets/README.md).

## Sources

- `mdlpa-programmes` - MDLPA via data.gov.ro (organisation `mdrap`) - CC-BY-4.0; `mdlpa-programmes-ogl` - MDRAP -
  OGL-ROU-1.0; `pnrr-ev-chargers` - MDLPA via data.gov.ro - CC-BY-4.0.

## Builds

Allocated: `ro-saligny-allocations` (list 2022-11), `ro-pndl-allocations` (PNDL I/II at 01.10.2018). Paid, annual by
payment date: `ro-saligny-payments`, `ro-pndl-payments`, `ro-pnrr-mdlpa-payments`. `ro-pnrr-ev-chargers`. Allocations
and payments are never added; county councils are a county indicator.

Records behind the values (ADR-0083, `items.json`): allocations, one per objective on a UAT (title, programme, lei,
years, Saligny's ID), counted once for `*_objectives` and weighed by its lei for `*_allocated`
(`MdlpaAllocationItems`); chargers, one per beneficiary row with stations, weighed by them. County councils' indicators
get none (records are given at UAT level only); objectives and beneficiaries on no place have none.

## Known source defects

- Package slugs are arbitrary: found by organisation `mdrap` plus title; licence checked per package. Hidden PNRR
  sheets are skipped.
- A payment repeated in an overlapping later file counts once. ADIs, partnerships and national bodies (Apele Romane,
  hospitals, universities) are reported with their sums, never placed.
- A row naming no county is placed only when one UAT in the country has the name; a bare county name is never
  guessed. Excel turned "1 Decembrie" / "23 August" into dates (read back). Firm columns are never read.
- A file-name year later than its upload falls back to the upload or title (`source.file_date`). A file that cannot
  be read (damaged XLS, not a workbook, cut-off XLSX or sheet XML: `MdlpaSources.IsUnreadable`) is warned
  (`source.missing_resource`) and skipped; the other files are built.
- Place names: 37 clear misspellings with one possible UAT in the row's county (`MdlpaPaymentSpellings`, each with its
  SIRUTA code and why; "43700" is Excel's 23 August) are matched (`geo.spelling`). Names under another county's
  block, names fitting two places and county-only rows stay `geo.unmatched` (listed for the owner in the roadmap).
- Chargers: "X Total" and "Grand Total" rows are checks; Bucharest's sectors go to the municipality; 14 national
  bodies (87 stations) are reported, not placed.

## Adding to it

A new programme: a file kind in `MdlpaFiles.cs` and a line in the builder.
