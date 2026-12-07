# Mdlpa: development ministry programmes and PNRR chargers

## What it is

The development and public-works ministry's money programmes and EV-charger list. `MdlpaSources` finds the packages,
`MdlpaFiles` and `MdlpaWorkbook` read them, `MdlpaLedger` keeps rows once, `MdlpaAllocationsBuilder` and
`MdlpaPaymentsBuilder` build the money datasets (ADR-0046: each indicator names its `moneyBasis`),
`PnrrChargersBuilder` the chargers. Local budgets have their own module: [LocalBudgets](LocalBudgets/README.md).

## Sources

- `mdlpa-programmes` - MDLPA via data.gov.ro (organisation `mdrap`) - CC-BY-4.0; `mdlpa-programmes-ogl` - MDRAP - OGL-ROU-1.0;
  `pnrr-ev-chargers` - MDLPA via data.gov.ro - CC-BY-4.0. Local budgets: `mdlpa-local-budgets`, `-ogl`, `-site` (see LocalBudgets).

## Builds

Allocated: `ro-saligny-allocations` (list 2022-11), `ro-pndl-allocations` (PNDL I/II at 01.10.2018). Paid, annual by payment
date: `ro-saligny-payments`, `ro-pndl-payments`, `ro-pnrr-mdlpa-payments`. `ro-pnrr-ev-chargers`.
Allocations and payments are never added together. County councils are a county indicator.

## Known source defects

- Package slugs are arbitrary: find packages by CKAN organisation `mdrap` plus title; the licence is checked per package
  (another licence skips it with a warning). Hidden PNRR sheets are skipped (`MdlpaWorkbook` reads sheet visibility).
- A payment repeated in an overlapping later file is counted once. ADIs, partnerships and national bodies (Apele Romane,
  hospitals, universities) are reported with their sums, never placed.
- A row whose explanation names no county is placed only when one UAT in the country has the name; a bare county name is
  never guessed. Excel turned "1 Decembrie" / "23 August" into dates (read back). Firm columns are never read.
- A file name's year later than its upload falls back to the upload or package title (`source.file_date`).
- One `source.money_split` line per dataset per year plus an "all files" line (`MdlpaPaymentsBuilder.SplitLines`;
  552 lines became 24).
- Chargers: "X Total" and "Grand Total" rows are checks; county councils are a county indicator; Bucharest's sectors are
  added to the municipality; 14 national bodies (87 stations) are reported, not placed.

## Adding to it

A new programme: a file kind in `MdlpaFiles.cs` and a line in the builder; new name aliases in `UatNameMatcher`.
