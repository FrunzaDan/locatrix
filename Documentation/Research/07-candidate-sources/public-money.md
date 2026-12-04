# Research: public money (budget execution, procurement, EU projects, ANAF), 2026-12-04

Method: data.gov.ro CKAN API (`https://data.gov.ro/api/3/action/package_show?id=...`, works, no key), plus sample
downloads read locally (all checked 2026-12-04). mfinante.gov.ro could not be read from here (see "Not verified").

## Key finding
The per-UAT budget execution 2015-2023 is **not** on data.gov.ro and **not verified** on mfinante.gov.ro (site refuses
my requests). But procurement can be summed per UAT through a **CUI bridge that is open**: MF "Lista entităților
publice" gives for each public-entity CUI the county and the "UAT pe raza căreia își desfășoară activitatea" (by name,
not SIRUTA). Procurement files carry the authority CUI. So: CUI -> (county, UAT name) -> SIRUTA by name+county match.

## Sources
| # | Source and URL | Link status | Publisher | Data, format, level, ids | Years, cadence | Licence (quote, URL) | Group | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | SEAP/SICAP open data `https://data.gov.ro/dataset/achizitii-publice-2022` (also `-2023` ... `-2026`) | OK (API 200) | Agenția pentru Agenda Digitală a României (org per data.gov.ro; not re-checked) | Per quarter 7-8 files: Achiziții directe (50-175 MB XLS/XLSX), Contracte (7-115 MB), Notificări de atribuire, Anunțuri de inițiere, Date din modificare contract, SAD. 2023 Q3-Q4 also CSV; 2026 Q2 files are ODS. Contracte columns (read from 2025 Q3 file, 143,317 rows): Autoritate contractanta, **CUI autoritate contractanta**, Tip anunt, Tip procedura, Data publicare, Tip contract, Cod CPV, Denumire CPV, Numar lot, Data contract, Valoare contract (RON), Ofertant castigator, **CUI ofertant**. No county, no SIRUTA, no address | 2022 T1 - 2026 T3 (2026-11-26 update); quarterly, a month or two after quarter end | CC BY 4.0: CKAN `license_title` "Creative Commons Attribution 4.0" (`package_show?id=achizitii-publice-2025`) | A (sum per UAT/year) | **use** (largest public-money signal; needs the CUI bridge, #3) |
| 2 | Older SEAP 2007-2021 on data.gov.ro (e.g. `centralizatorul-achizitiilor-publice...` 2017) | OK | ANAP / digital agenda | Not checked beyond a 2017 semester summary xlsx | 2017 seen | CC BY 4.0 (that package) | A | maybe: not verified for full 2015-2021 coverage |
| 3 | **CUI bridge**: MF "Lista entităților publice" `https://data.gov.ro/dataset/listaentitatipublice` (file `lista_ep_portal_01112026.xls`, 4 MB) | OK | Ministerul Finanțelor | One XLS, 13,485 rows. Columns: Judet, CIF Entitate Publica, CIF in scop TVA, Denumire Entitate Publica, **Denumire UAT pe raza careia isi desfasoara activitatea**, Adresa de corespondenta, CIF/denumire ordonator principal (1,2). 3,278 distinct (county, UAT) pairs; 3,190 rows are UAT-level (name starts Comuna/Municipiul/Oras/Sectorul in column E). Ids: CUI, names only, **no SIRUTA** | Monthly snapshots 2017-2026 (latest 01.11.2026) | OGL-ROU-1.0 (CKAN `license_title`) | E/bridge | **use** |
| 3a | Test join (my check) | - | - | 2,218 distinct authority CUIs in 2025 Q3 Contracte: 1,893 (85%) found in the list; 1,047 of them are UAT primării themselves (schools, hospitals etc. hang under their UAT via column E) | 2025 Q3 only | - | - | Name match to SIRUTA still needed (diacritics: file mixes forms); not run |
| 4 | MF "Date de identificare plătitori" `https://data.gov.ro/dataset/date_de_identificare_platitori_actualizate_iunie_2026` | OK | Ministerul Finanțelor / ANAF | Two ~430 MB CSV/TXT files (a, b) of all registered taxpayers by county: "operatori economici și entități publice" | Yearly June snapshots 2018-2026 | CC BY 4.0 | E (CUI -> address) | maybe: fallback bridge for CUIs missing in #3; huge; I did not open it (over 20 MB), columns not verified |
| 5 | MF financial statements `https://data.gov.ro/dataset/situatii_financiare_2024` | OK | MF | Per-company balance indicators (societăți, ONG, banks...). Public institutions/UATs are **not** among the file types (per `descriere-fisiere-web-bilant.txt`) | 2008-2025 yearly | CC BY 4.0 (2024) / OGL-ROU-1.0 (older) | A (companies/NGOs per place) | no for public money: not about UAT budgets (maybe for another area: firms) |
| 6 | MF monthly budget execution `.../executii-bugetare-lunare-2016/17/18`, `executii-bugetare`, `decadale` | OK | MF | National general consolidated budget XLS (summary), no UAT breakdown | 2014-2018 only | OGL-ROU-1.0 | A national | no: no per-UAT |
| 7 | UAT revenue/expenditure 1999-2014 `https://data.gov.ro/dataset/situatia-venituri-si-cheltuieli-uat-uri-1999-2014` | OK | MDLPA (ex-MDRAP) | 16 XLS, one per year; sheets "total tara", "total CJ", ... Row key = unit **name** (no ids); revenue columns (own, VAT-shared, subsidies, EU funds, other) | 1999-2014, one-off (2017-07-07) | OGL-ROU-1.0 | A | maybe: pre-2015 only, name matching, does not close the 2015-2023 gap |
| 8 | UAT arrears `https://data.gov.ro/dataset/arierate` | OK | MF | 249 small XLS ("arierate pe UAT") | 2013 snapshots | OGL-ROU-1.0 | A | no: stale (2013) |
| 9 | MF budget execution per UAT, mfinante.gov.ro ("Execuție bugetară", "Bugetul local") | **Not reachable from my network**: `https://mfinante.gov.ro` answers 302 -> `/ro/web/site`, then every request (curl and WebFetch) fails with connection reset/timeout, also `www.` and deep paths | MF | Existence of per-UAT annual/monthly files **not verified** | not verified | not verified | A | **maybe**: must be checked by the owner in a browser; web search found nothing (only Moldova's mf.gov.md) |
| 10 | EU projects, MIPE `https://data.gov.ro/dataset/proiecte-contractate` | OK | Ministerul Investițiilor și Proiectelor Europene | 119 XLSX "Lista proiectelor contractate" per programme (POIM, POC, POCU, POAT, POR, POCA, POAD) per cut-off date. POR file 31.08.2025 (3.4 MB, ~8,150 rows) columns: Cod SMIS, Titlu, Denumire beneficiar, Rezumat, start/end date, Rata cofinanțare UE, Regiune, **Județ, Localitate** (names), Tip beneficiar, Valoare eligibilă, Total valoare, Stadiu, **Plăți către beneficiari (lei)**, Fonduri UE, Buget național. Location = names, no SIRUTA | Quarterly cut-offs 2018-06 ... 2025-08 (file dated 2026-07-09); POR: 2023-03 to 2025-08 | OGL-ROU-1.0; `license_url` `https://data.gov.ro/pages/licence` | A (EU money per locality/year) and B (no coordinates) | **use** (programmes 2014-2020; match Județ+Localitate to SIRUTA) |
| 11 | EU absorption 2021-2027 `https://data.gov.ro/dataset/stadiul-absorbtiei-fonduri-europene-politica-de-coeziune-2021-2027` | OK | MIPE | 25 monthly XLSX (Dec 2024 - Oct 2026), ~385 KB each; programme-level absorption (not opened for columns) | monthly, last 2026-11-19 | CC BY 4.0 | A national/programme | no for places: programme level |
| 12 | SMIS exports 2014-2016 `https://data.gov.ro/dataset/informatii-derulare-fonduri-europene-smis` | OK | Ministerul Fondurilor Europene | 58 files: financing contracts, reimbursements, procurement contracts, nomenclators (counties, localities) | 2014-2016 | OGL-ROU-1.0 | A | maybe: 2007-2013 period history; not opened |
| 13 | MySMIS portal / mfe.gov.ro `https://mfe.gov.ro` | 200 | MIPE | Portal; no download link found by my search; `https://www.fonduri-ue.ro` returned 403 to curl | - | not verified | D/E | no: data.gov.ro lists (#10) are the primary open copy |
| 14 | e-licitatie.ro `https://www.e-licitatie.ro` | 200 -> `/pub` | ADR | Live portal, search UI | daily | not verified | D | no: use #1 |
| 15 | ANAF open data per UAT | none found | ANAF | data.gov.ro "ANAF" has 48 sets: budgets, strategy, performance reports (no per-UAT). Per-UAT tax (e.g. cote defalcate) not found | - | CC BY 4.0 (sets seen) | - | no |
| 16 | ANFP institutions list `https://data.gov.ro/dataset/institutii-autoritati-publice-care-raporteaza-situatia-lor-catre-anfp-an-2025` | OK | ANFP | XLSX 4,325 rows: DenumireInstitutie, TipInstitutie, Judet, Localitate; no CUI/SIRUTA | 2020-2025 yearly | CC BY 4.0 | E | no: #3 is better (has CUI) |

## Recommendations (top 3)
1. **Procurement per UAT** (#1 + #3). First step: write a one-off script (outside the repo) that reads `lista_ep_portal_*.xls`,
   keeps rows where entity name is a Comuna/Oras/Municipiul/Sectorul and joins by normalised (county, name) to the SIRUTA
   catalogue; report the unmatched UATs. Then sum `Valoare contract (RON)` from Contracte files per authority CUI per
   year (Q1-Q4 files; CC BY 4.0). Count also entities under a UAT (schools, hospitals: column E) only as a separate
   "of which" figure. Direct purchases (Achiziții directe, up to 175 MB per quarter) add the small UATs; they need streaming.
2. **EU funds per locality** (#10). First step: take the 31.08.2025 POR list and match Județ+Localitate to SIRUTA; value =
   Fonduri UE and Plăți către beneficiari per locality, by SMIS code (dedupe across cut-off snapshots: use the latest only).
3. **Owner check of mfinante.gov.ro** (#9) in a browser, for per-UAT annual execution 2015-2023; if absent, accept 1999-2014
   (#7, names only) plus procurement/EU money as the "public money" picture and state the gap in the build report.

## Caveats for any use
- Procurement is contract value at signing and spans years, not spending; contracts of utility firms (e.g. regional companies) do not map to a UAT. Say so in the metric label.
- No SIRUTA in any of the sources: matching is by name and county; unmatched must go to the build report.

## Not verified
- Anything on mfinante.gov.ro (all requests reset); whether per-UAT local-budget execution exists there and for which years.
- Full column list of #4, #11, #12 and of Achiziții directe files; the other POIM/POC/POCU files' location columns (POIM may list location differently).
- Publisher organisation of the achizitii-publice packages (CKAN `author` empty); the owner's note says Agency for the Digital Agenda.
- Join rate to SIRUTA by name (only the CUI-to-list rate, 85%, was measured, on one quarter).
- Whether the 2022-2026 Contracte files cover all contracts or only above a threshold (direct purchases are separate files).
