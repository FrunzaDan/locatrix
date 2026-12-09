# Business registers (wave 24, ADR-0077)

## What it is

Firms counted per place: the ONRC trade register (registrations, states, age, foreign parents, closures and the
register's stock from yearly snapshots), the finance ministry's (MF) financial statements placed by ANAF's seats,
and the official INS/Eurostat business tables they are checked against. Counts and sums only (DPIA: Research 13).

## Key files / paths

- `Countries/RO/Sources/Onrc/` (README): `OnrcFiles`, `OnrcStates` (state precedence), `OnrcForms` (form groups),
  `OnrcPlacer`, `OnrcReduction`, `OnrcDatasetBuilder`; history: `OnrcHistoryFiles`, `OnrcSnapshotReader`,
  `OnrcSnapshotTable`, `OnrcHistory`, `OnrcHistoryBuilder`. Sources `onrc-firms` (CC BY 4.0), `onrc-firms-ogl`.
- `Countries/RO/Sources/Mf/` (README): `MfStatementLayout`, `MfStatementReader`, `MfStatementFiles`, `AnafIdentification`,
  `CaenSections`, `MfStatementsBuilder`, `MfStatementsCaenBuilder`. Sources `mf-statements`, `mf-statements-ogl`,
  `anaf-identification`.
- Specs `Countries/RO/Specs/economy/ro-onrc-*`, `ro-mf-*`, `ro-ins-int*`, `ro-eurostat-bd-*`, `ro-ins-business-per-1000`.
- Content: link family `firms` (`RomaniaPack`), 12 examples, 2 gaps examples, scene `where-firms-are-born`, 3 checks.

## How it works

- **ONRC** (newest `firme-*` package): `OD_STARE_FIRMA` into a compact code map, one pass over `OD_FIRME`; seat text
  ("Sat Y, Comuna Z", "Bucureşti Sectorul N") → UAT by `UatNameMatcher` (99.94 %); unplaced firms count in county
  and country. Datasets `ro-onrc-registrations` (1991–last full year), `-firms-by-state`, `-firm-age`,
  `-foreign-parent` + ratios.
- **Closures**: 14 snapshots, one per 1 January (within 70 days) 2014–2026; a firm removed (1084) in the later
  snapshot and not in the earlier one closed in that interval, at its later seat; codes in old (`J13/1572/2014`) and new
  (`J2014001572130`) form are one key. `ro-onrc-closures` (2014–2025), `ro-onrc-register-stock`, per 1,000
  inhabitants and per 100 firms (`previous-year` period rule).
- **MF**: statements 2008–2025 (UU, BL/BS/SL, IR files; layouts from each year's spec CSV), CUI → seat from ANAF's
  2026 identification (2021 as fallback). `ro-mf-statements` (every line I1–I20 summed, filers, loss-making filers),
  `ro-mf-statements-caen` (21 sections, 2008–2024), ratios. Unit "lei, current prices", no `MoneyBasis`.
- **INS/Eurostat**: `tempo-county` and `eurostat-regional` spec files (INT101O/R/Y, INT102D, INT104D, INT105D/E;
  `bd_hgnace2_r3`, `bd_size_r3`).

## Gotchas / conventions

- Readers drop names, CUIs (beyond the join), addresses, phones at parse time; `OD_REPREZENTANTI_*` are never downloaded
  (the builders throw). No small-count threshold.
- Seat ≠ place of activity: Bucharest, Ilfov and county seats carry national firms' turnover and employees; say so in
  any example. Today's seat is used for every past year.
- MF before ~2015: filers missing from ANAF's file (closed since) count nationally only (46 % of 2008 filers).
- ANAF's `DATA_RADIERE` is not a closure source (removed taxpayers are dropped); `DATA_INREGISTRARE` is a last-change date.
- Counties hold their unplaced firms: UAT → county sums are info checks, not exact.
- A big text download must end with a line break, and `RawStore` refuses a body shorter than its `Content-Length`.
- Per-1,000 ratios have no development-region values (the domicile population has no region rows).
