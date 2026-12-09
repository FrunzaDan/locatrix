# ADR-0077: Business registers counted per place (ONRC, MF statements, ANAF)

**Status:** Proposed (wave 24, 2026-12-09; owner: "try starting something in the business sector, onrc, companies
list, numbers, statistics, map, new, old, opened, closed companies, etc, correlations"). DPIA: Research 13.

## Context
- O9 held ONRC back until a DPIA. Research 13 is that DPIA: the files name sole traders and give home seats,
  ANAF adds phones; representatives files are lists of persons.
- The registers have no SIRUTA code: ONRC writes "Sat Y, Comuna Z" or "Municipiul X"; ANAF writes a free locality.
  `UatNameMatcher` (ADR-0046) already reads both styles, Bucharest's sectors and villages rolled up to their UAT.
- ONRC has registration dates and today's status but no removal date; ANAF has `DATA_RADIERE`. MF statements give
  turnover, profit and employees per CUI for 2008–2025, with no address.
- Files are 0.1–0.7 GB each: streamed, never held whole (ADR-0049).

## Options
1. One "business" module reading all three and joining by CUI.
2. One module per publisher, each placing firms on its own: ONRC by its seat text; MF statements by CUI through
   ANAF's identification file (same ministry), with ANAF's own deregistration dates for closures.
3. Wait for M2 (database, spatial joins).

## Decision
Option 2.
- **`Countries/RO/Sources/Onrc/`** (register): registrations per year 1991–last complete year by legal-form group;
  a snapshot of firms by state (in operation, temporarily inactive, in dissolution or liquidation, in insolvency or
  bankruptcy, removed) and by form group; age of firms in operation; firms with a foreign parent. Period of the
  snapshot = the package's year; the package date in the notes.
- **`Countries/RO/Sources/Mf/`** (statements + ANAF identification): per year 2008–2025, filers, net turnover,
  total revenue, net profit, net loss, average employees, and filers and employees per CAEN section; closures per
  year was planned from `DATA_RADIERE`, but ANAF drops removed taxpayers (the date is set on ~1 % of rows), so
  **closures come from ONRC's yearly snapshots** instead (as built: a firm removed in a later snapshot and not in the
  earlier one closed in that interval, at its later seat). Money: unit "lei, current prices", nominal in the notes;
  no `MoneyBasis` (its values describe public money). A filer missing from ANAF's file is unplaced and reported with
  counts and sums, never spread.
- **TEMPO and Eurostat** county tables by spec files (`tempo-county`, `eurostat-regional`): the official counts
  INS and Eurostat publish, the reference the register counts are checked against (two-source checks, ADR-0042).
- **Never published:** names, CUIs, addresses, phones, per-firm rows, points. Representative files never downloaded.
  No small-count threshold (owner's rule for public aggregates).
- Indicators have no direction (no cited reference says more firms is better); ranks allowed (not sensitive).
- Same-measure link family `firms` (counts of the same register) so Links found does not pair them with each other.

## Consequences
- Seat ≠ place of activity: Bucharest, Ilfov and county seats carry national firms' turnover and employees; every
  note says so, and INS's local-unit tables (where activity happens) sit beside them.
- Today's seat is used for every past year (firms that moved are counted at their last seat), as for SEAP.
- Removed firms keep their last seat; firms registered in a county and moved get a new ONRC code: registrations
  count each code once (noted).
- About +60 MB of raw cache per build input set; place files grow by the new indicators (measured at merge).
