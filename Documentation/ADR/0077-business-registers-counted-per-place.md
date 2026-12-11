# ADR-0077: Business registers counted per place (ONRC, MF statements, ANAF)

**Status:** Proposed (wave 24, 2026-12-09; owner asked for "onrc, companies list, numbers, statistics, map, new, old,
opened, closed companies, etc, correlations"). DPIA: Research 13.

## Context
- O9 held ONRC back until a DPIA (Research 13): the files name sole traders and give home seats, ANAF adds phones,
  representatives files are lists of persons.
- No SIRUTA code: ONRC writes "Sat Y, Comuna Z" or "Municipiul X", ANAF a free locality; `UatNameMatcher` (ADR-0046)
  reads both. ONRC has registration dates and today's status but no removal date. MF statements give turnover, profit
  and employees per CUI for 2008–2025, with no address. Files are 0.1–0.7 GB (ADR-0049).
- A single "business" module joining all three by CUI, and waiting for M2, were rejected.

## Decision
- One module per publisher, each placing firms on its own.
- **`Countries/RO/Sources/Onrc/`:** registrations per year 1991–last complete year by legal-form group; a snapshot of
  firms by state (in operation, temporarily inactive, dissolution/liquidation, insolvency/bankruptcy, removed) and form
  group; age of firms in operation; firms with a foreign parent. **Closures** come from ONRC's yearly snapshots (a firm
  removed in a later snapshot and not in the earlier one closed in that interval, at its later seat), because ANAF
  drops removed taxpayers (`DATA_RADIERE` set on ~1 % of rows).
- **`Countries/RO/Sources/Mf/`** (statements placed by CUI through ANAF's identification file): per year 2008–2025
  filers, net turnover, total revenue, net profit, net loss, average employees, and filers and employees per CAEN
  section. Unit "lei, current prices"; no `MoneyBasis` (that is for public money). A filer missing from ANAF's file is
  unplaced and reported with counts and sums.
- **TEMPO and Eurostat** county tables by spec files, the reference the register counts are checked against
  (ADR-0042).
- **Never published:** names, CUIs, addresses, phones, per-firm rows, points. Representative files never downloaded.
  No small-count threshold (owner's rule for public aggregates).
- No direction (no cited reference says more firms is better); ranks allowed. Link family `firms` (ADR-0058).

## Consequences
- Seat ≠ place of activity: Bucharest, Ilfov and county seats carry national firms' turnover and employees; notes say
  so, and INS's local-unit tables sit beside them. Today's seat is used for every past year; a firm moved to another
  county gets a new ONRC code, and registrations count each code once.
- About +60 MB of raw cache; the match report is the measure of quality.
