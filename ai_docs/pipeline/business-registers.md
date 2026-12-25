# Business registers (ADR-0077)

Read when: you touch firms: ONRC or the Ministry of Finance.
Last verified: 2026-12-25, 1c49b69d

## What it is

Firms counted per place: the ONRC trade register (registrations, states, age, foreign parents, closures and stock
from yearly snapshots), the finance ministry's (MF) statements placed by ANAF seats, and the INS/Eurostat business
tables they are checked against. Counts and sums only (DPIA: Research 13). Defects: Onrc and Mf READMEs
([modules](modules.md)).

## Key files / paths

- `Countries/RO/Sources/Onrc/` (sources `onrc-firms` CC BY 4.0, `onrc-firms-ogl`), `Countries/RO/Sources/Mf/`
  (`mf-statements`, `mf-statements-ogl`, `anaf-identification`).
- Specs `Countries/RO/Specs/economy/` (`ro-onrc-*`, `ro-mf-*`, `ro-ins-int*`, `ro-eurostat-bd-*`).
- Content: link family `firms`, examples, gaps examples, scene `where-firms-are-born`, three two-source checks.

## How it works

- **ONRC**: seat text → UAT by `UatNameMatcher` (99.94 %); unplaced firms count in county and country.
- **Closures**: 14 snapshots (1 January 2014–2026); a firm removed (state 1084) in the later snapshot and not in the
  earlier one closed in that interval, at its later seat; old and new code forms are one key. Per 100 firms uses the
  `previous-year` ratio rule.
- **MF**: statements 2008–2025, CUI → seat from ANAF's 2026 identification (2021 fallback); lines I1–I20 summed;
  CAEN sections 2008–2025 (2025 mixes Rev.2/Rev.3 codes: placed through INS's correspondence only where both readings
  agree, the rest listed per code; series-break flag `caen_rev3`). Unit "lei, current prices", no `moneyBasis`.

## Gotchas / conventions

- Readers drop names, CUIs (beyond the join), addresses, phones at parse time; `OD_REPREZENTANTI_*` are never
  downloaded. No small-count threshold.
- Seat ≠ place of activity (Bucharest, Ilfov, county seats inflated); today's seat is used for every past year. Every
  example using turnover or employees says so.
- MF before ~2015: filers missing from ANAF's file count nationally only. ANAF's `DATA_RADIERE` is not a closure source.
- Counties hold unplaced firms, so UAT → county sums are info checks. Per-1,000 ratios have region values (`ro-population-uat` sums counties into regions for years every county has).
