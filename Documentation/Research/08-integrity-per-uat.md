# Crime, integrity and politics per place: sources and limits (2026-12-04)

Question (owner): is there any open source of crime or integrity counts per UAT, or per county as a fallback? Every
link was opened on 2026-12-04 (curl, CKAN, TEMPO and Eurostat APIs, WebFetch). Rules that follow from it: ADR-0048
(sensitive indicators) and ADR-0046 (public money, "a correlation is a question").

## Answer
**Nothing per UAT exists as open data.** The finest open level is the county (INS TEMPO, Eurostat NUTS 3). Courts,
DNA, ANI and the Court of Accounts publish per named person, case or institution, or as all-rights-reserved reports.
Do not derive a UAT value from a county figure: it would be invented. A UAT page shows the county's value, labelled
as the county's (ADR-0048).

Built from this note: `ro-offences-solved-police-county` (JUS107B, JUS109A), `ro-persons-convicted-county` (JUS104C,
JUS107A), `ro-offences-by-type-nuts3` (Eurostat `crim_gen_reg`), `ro-domestic-violence-victims-county` (TFT0522).

## Sources checked

| # | Source | Place level | Licence / terms | Verdict |
|---|---|---|---|---|
| 1 | TEMPO `JUS107B` offences per 100,000 (`http://statistici.insse.ro:8077/tempo-ins/matrix/JUS107B`), 1990–2025 | 42 counties + regions | INS reuse terms (Research 06) | use (built) |
| 2 | TEMPO `JUS104C` persons convicted by final judgment; `JUS107A` convicted per 100,000; 1990–2025 | county | as 1 | use (built). Whether by court seat or residence: **not stated** in the metadata |
| 3 | TEMPO `JUS109A` offences solved by the police or referred to the Prosecutor's Office | county | as 1 | use (built) |
| 4 | TEMPO `TFT0522` domestic-violence victims per 100,000, by sex, 2014–2025 | county | as 1 | use (built) |
| 5 | TEMPO `JUS104D`, `JUS104G`, `JUS109B`, `TSZ1682`, `TSM1653`, `ZEC1631`, `ZBR0531` | national only | as 1 | no (national context) |
| 6 | Eurostat `crim_gen_reg` police-recorded offences by NUTS 3, 7 ICCS types; RO reports all types from 2015 (theft series break 2019); source IGPR | county | "Reuse … for commercial or non-commercial purposes is authorised provided the source is acknowledged" (https://ec.europa.eu/eurostat/web/main/help/copyright-notice) | use (built) |
| 7 | IGPR on data.gov.ro (20 packages, 2017–2024: activity, contraventions, domestic violence, protection orders) | national only | CC BY 4.0 (one "Other (Public Domain)") | no |
| 8 | MAI police results 2009–2012 on data.gov.ro | not verified | OGL-ROU-1.0 | no (the `.xls` links serve HTML) |
| 9 | ANP prisons (2016–2020) | prison unit | CC BY 4.0 / OGL-ROU-1.0 | no (a prison is not a UAT) |
| 10 | MJ court statistics (`rapoarte-statistice-*`, 2016–2024, 12 XLSX a year) | national by court tier; legal aid per named court | CC BY 4.0 (2020–2024), OGL-ROU-1.0 (2016–2019) | maybe (national context; a court area is not a UAT) |
| 11 | Courts' portal `portal.just.ro` | per case and party name | not readable (403) | **never** (every row names a party) |
| 12 | DNA reports and "Hotărâri definitive" (https://www.dna.ro) | territorial service / per ruling | "Toate drepturile rezervate" | no (names people) |
| 13 | ANI (https://integritate.eu) | national; county only as an image | no reuse clause | no (per UAT it is about one mayor) |
| 14 | Curtea de Conturi | per audited entity | not readable (403) | no |
| 15 | PICCJ reports (https://www.mpublic.ro) | national | "© 2026 PICCJ." | no |
| 16 | ANES domestic-violence services (`an-2024-date-statistice-violenta-domestica-anes-xlsx`, 2021–2024) | county | CC BY 4.0 | maybe (people served by social services, not offences) |
| 17 | County police "raport de eficiență" to the county council (PDF, one per county) | county; below not verified | not stated | maybe (the only route below county; read by hand) |
| 18 | OpenTender Romania red flags (https://data.open-contracting.org/en/publication/75) | per buyer | CC BY-NC-SA 4.0 | no |

Below county the only lawful route would be an owner request under Law 544/2001 to IGPR/IPJ for offences per locality
or police-station area, aggregated; whether such a breakdown exists is not verified.

**Not verified:** TEMPO values themselves (only metadata was read); `portal.just.ro`, `www.just.ro`,
`www.curteadeconturi.ro` (403); `politiaromana.ro` (TLS did not verify); old MAI files; sub-county tables in county
police reports.

## Pitfalls for money, party and integrity views (from the spending-politics research, 2026-12-04)
- Needs-based allocation: rural communes without sewers or paved roads should get more; party strongholds follow
  geography (PSD rural, UDMR in Harghita/Covasna/Mureș), so a party gap can be a needs gap. Show the needs indicator.
- Selection: money goes only to UATs that applied; applications track administrative capacity.
- Small populations make per-capita values explode: use bands and medians, flag small numbers.
- Timing: request → allocation → contract → payment span years; totals are multi-year and nominal.
- "Aligned with government": grand coalitions (2021–2025) and the technocratic cabinet (2015–2017) leave no contrast;
  552 mayors switched party under OUG 55/2014; reverse causality is possible.
- Ecological fallacy and multiple comparisons: a county pattern says nothing about one UAT; many views find chance
  patterns. Never fit a line between a party and money; show distributions.
- Integrity statistics measure institutions' activity, not corruption.

## Legal limits (not reviewed by a lawyer)
- GDPR art. 10 (offences) and art. 9 (political opinions); the presumption of innocence (Constitution art. 23(11)):
  never mix indictments and convictions. Defamation (Civil Code art. 72): never lay a party map over integrity data,
  never rank places as "corrupt".
- Owner, 2026-12-04 (roadmap O13), overriding the research's "county only, suppress small counts": per UAT allowed if
  a source ever exists, counts only, stages never mixed, no party overlay, no suppression of tiny counts.
- Never copy text from DNA/ANI/PICCJ reports (all rights reserved, they name people).
