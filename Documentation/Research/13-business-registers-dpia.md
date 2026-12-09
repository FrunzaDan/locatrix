# 13 — Business registers: sources and data-protection assessment (DPIA)

Research date: **2026-12-09** (wave 24). The owner asked for "the business sector: ONRC, companies, numbers,
statistics, map, new, old, opened, closed companies, correlations". Roadmap O9 said "ONRC aggregates after a DPIA";
this note is that assessment, written before any code. **Assumed** until the owner reviews it (O19 rule).

## Sources checked (2026-12-09, CKAN `package_show`/`package_search`, headers read from the files)

| Source | Package | Licence (CKAN) | Size | What it holds |
|---|---|---|---|---|
| ONRC trade register | `firme-03-12-2026` (modified 2026-12-09; 84 ONRC packages back to 2014, monthly since 2025) | CC-BY-4.0 (packages since 2020-08; older `uk-ogl` = OGL-ROU-1.0) | `OD_FIRME.CSV` 698,962,892 B; `OD_STARE_FIRMA.CSV` 92.7 MB; `OD_CAEN_AUTORIZAT.CSV` 443.6 MB; `OD_REPREZENTANTI_LEGALI.CSV` 341 MB; `OD_REPREZENTANTI_IF.CSV` 13 MB; `OD_SUCURSALE_ALTE_STATE_MEMBRE.CSV` 19 kB; code lists in `nomenclatoare-03-12-2026` | One row per firm ever registered: name, CUI, registration code and date, EUID, legal form, seat (county, locality, street, number, block, flat, postcode, sector), web site, parent's country |
| MF financial statements | `situatii_financiare_2008` … `situatii_financiare_2025` (+ `_2024_actualizat`) | 2008–2018 `uk-ogl`; 2019–2025 CC-BY-4.0 | 2025: `WEB_UU_AN2025.txt` 79.5 MB, `WEB_BL_BS_SL_AN2025.txt` 8.6 MB, ONG 8.7 MB, small files for banks, insurers, brokers, funds | One row per filer: CUI, CAEN, 20 indicators (fixed and current assets, stocks, receivables, cash, debts, capital, net turnover, total revenue and expenses, gross/net profit and loss, **average number of employees**) |
| ANAF taxpayer identification | `date_de_identificare_platitori_actualizate_iunie_2026` (+ yearly packages 2021–2025) | CC-BY-4.0 | two halves of ~435 MB (cp1250, `^`) | One row per taxpayer: tax code, name, parent, unit type, PJ/PF, locality, street, number, **registration date**, phone, fax, trade-register number, VAT, **deregistration date (`DATA_RADIERE`)**, state, county, tax-vector flags |
| INS TEMPO | INT101O, INT101R, INT101Y, INT102D, INT104D, INT105D, INT105E (county level, CAEN Rev.2) | INS terms (Research 06) | small | Active enterprises and local units by CAEN section and size, private entrepreneurs by type, staff, turnover and investment of local units |
| Eurostat | `bd_hgnace2_r3`, `bd_size_r3` (NUTS 3, 2008–2020) | Eurostat reuse, CC BY 4.0 | small | Business demography: births, deaths, survival, high-growth enterprises |

Measured on the ONRC file of 2026-12-03: 4,245,950 firms; 2,198,447 with status `1084 radiată` (removed), 1,585,502
with only `1048 funcțiune`; the rest in dissolution, liquidation, insolvency, temporary interruption or with an expired
seat. Legal forms (first 1.5 M rows): SRL 66 %, PFA 18 %, II 6 %, PF 4.5 %, AF 2.9 %, IF 1.3 %, SA 0.8 %, others.
Registration dates 1990–2026. Seats: 15,707 county–locality pairs; 99.9 % of locality texts name the UAT type
("Municipiul X", "Sat Y, Comuna Z", "Loc. Y, Oraş Z", "Bucureşti Sectorul N"). No removal date in ONRC; ANAF has one.
onrc.ro (its own monthly statistics) was under maintenance on 2026-12-09.

## Personal data in these files

- **Natural persons as traders.** PFA, II, IF and old PF rows are named after the person ("CRISTEA R. DUMITRU … PF");
  their seat is often the home address. ANAF rows add phone and fax numbers.
- **Representatives.** `OD_REPREZENTANTI_*` are lists of persons (names, roles).
- **Company finances.** Per-company statements are public by law (mfinante.gov.ro shows them per CUI); companies are
  not natural persons. Sole traders do not file these statements (to be confirmed per file by the agent; any PF/PFA
  row found is counted only in totals and reported).

## Assessment

- Purpose: counts and sums per place (UAT, county, region, country) and year, for maps, place pages, ranks and
  correlations. No per-firm view, search, list or point layer is needed for that purpose.
- Necessity and minimisation: readers keep only legal form, CUI (as a join key, in memory), registration date,
  status codes, locality and county, parent's country, CAEN and the 20 statement numbers. Names, street, number,
  block, flat, postcode, web site, phone, fax and EUID are **skipped at parse time** and never stored outside the raw
  download cache (`data/raw`, git-ignored, never published, already the case for SEAP and SITUR).
  `OD_REPREZENTANTI_LEGALI` and `OD_REPREZENTANTI_IF` are **never downloaded**.
- Re-identification: a UAT with one PFA registered in a year reveals "someone in that commune registered a PFA that
  year"; the register itself is public and searchable by name, so the aggregate adds no new fact about a person. A
  UAT with one filing company shows that company's public statement totals. Following the owner's rule for public
  aggregates (no suppression of tiny counts, ADR-0048), **no threshold**. Exam results (ADR-0020) keep theirs: those
  are children's grades, not public registers.
- Published artifacts: values per place only. Never names, CUIs, addresses, per-firm rows or coordinates. Tests use
  real rows with name and address fields replaced.
- Residual risks accepted: raw files on the build machine (same as today); seat ≠ place of activity (a statement's
  turnover and employees count where the seat is: Bucharest and county seats are inflated, stated in every note).

## Decision (assumed, ADR-0077)

Use ONRC, MF statements and ANAF identification as **counts and sums per place only**, under the rules above. The
owner may overturn any of: no threshold; ANAF's deregistration date as "closed"; today's seat for every past year.
