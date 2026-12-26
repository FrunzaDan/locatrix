# Mdlpa: development ministry programmes, PNRR chargers and town plans

## What it is

The development ministry's money programmes and EV-charger list. Each money indicator names its `moneyBasis`
(ADR-0046). Local budgets have their own module: [LocalBudgets](LocalBudgets/README.md).

## Sources

- `mdlpa-programmes` - MDLPA via data.gov.ro (organisation `mdrap`) - CC-BY-4.0; `mdlpa-programmes-ogl` - MDRAP -
  OGL-ROU-1.0; `pnrr-ev-chargers`, `mdlpa-industrial-parks`, `mdlpa-saligny-gas` - MDLPA via data.gov.ro - CC-BY-4.0.
- `mdlpa-pug-register` - MDLPA's Date Locale platform, the register's page - CC-BY-4.0.

## Builds

Allocated: `ro-saligny-allocations` (list 2022-11), `ro-pndl-allocations` (PNDL I/II at 01.10.2018). Paid, annual by
payment date: `ro-saligny-payments`, `ro-pndl-payments`, `ro-pnrr-mdlpa-payments`. `ro-pnrr-ev-chargers`. `ro-industrial-parks` (list of October 2024). `ro-saligny-gas-allocations`
(`SalignyGasBuilder`, list of May 2024; ratio `saligny_gas_per_inhabitant` in `ro-public-money-per-inhabitant`). `ro-pug-status` (`PugStatusBuilder`): the status of each UAT's general town plan. Allocations
and payments are never added; county councils are a county indicator.

Records behind the values (ADR-0083, `items.json`): allocations, one per objective on a UAT; chargers, one per beneficiary row
with stations. County councils' indicators get none; objectives and beneficiaries on no place have none.

## Known source defects

- Package slugs are arbitrary: found by organisation `mdrap` plus title; licence checked per package. Hidden PNRR
  sheets are skipped.
- Anghel Saligny's list of November 2026 pays requests in part: "Plăți parțiale" is the sum paid, "Valoarea solicitată"
  the sum asked. The unpaid rest is reported (`source.part_paid`), and a part-paid request listed again is warned about.
- A payment repeated in an overlapping later file counts once. ADIs, partnerships and national bodies (Apele Romane,
  hospitals, universities) are reported with their sums, never placed.
- A row naming no county is placed only when one UAT in the country has the name; a bare county name is never
  guessed. Excel turned "1 Decembrie" / "23 August" into dates (read back). Firm columns are never read.
- A file-name year later than its upload falls back to the upload or title (`source.file_date`). A file that cannot
  be read (damaged XLS, not a workbook, cut-off XLSX or sheet XML: `MdlpaSources.IsUnreadable`) is warned
  (`source.missing_resource`) and skipped; the other files are built.
- Place names: 37 clear misspellings with one possible UAT in the row's county (`MdlpaPaymentSpellings`) are matched (`geo.spelling`). Names under another county's
  block, names fitting two places and county-only rows stay `geo.unmatched`.
- Chargers: "X Total" and "Grand Total" rows are checks; Bucharest's sectors go to the municipality; 14 national
  bodies (87 stations) are reported, not placed.

- Gas projects: none of the 807 numbers is in the programme's full list, which has no gas project. 127 are of associations (4.4 of 12.9 billion lei): county and
  country only.
- Town plans: the page has one PUG per UAT (3,181) and 66 PUZ rows, which are left out. "Necunoscut" (1,177) is a value with a coverage-gap flag: grey, never "no plan".
- Industrial parks: the place is only in the park's name, in words; `IndustrialParksBuilder.Places` holds the eight names
  that do not say it readably, each with its reason. One park lies in two UATs (Salcea and Dumbrăveni) and counts in the
  first. The administrator, contact and telephone columns are never read. 76 of 117 parks work.

## Adding to it

A new programme: a file kind in `MdlpaFiles.cs` and a line in the builder.
