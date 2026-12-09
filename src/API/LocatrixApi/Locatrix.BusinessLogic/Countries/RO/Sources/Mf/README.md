# Mf: firms' annual financial statements (Ministry of Finance, ANAF)

## What it is

Filers and the sum of every statement line per UAT, county and country, 2008–2025, and filers, employees and turnover
per CAEN Rev.2 section, 2008–2024 (ADR-0077, Research 13). `MfStatementFiles` picks the files, `MfStatementLayout`
reads each column specification, `MfStatementReader` streams the rows, `AnafIdentification`/`AnafSeats` place a CUI at
its seat through `UatNameMatcher`, `MfStatementsSource` reduces once per run (disk cache, ADR-0049).

## Sources

- `mf-statements` (CC-BY-4.0, packages 2019–2025 and the 2020/2021 republished files), `mf-statements-ogl`
  (OGL-ROU-1.0, packages 2008–2018), `anaf-identification` (CC-BY-4.0, June 2026 file, July update; June 2021 file as
  fallback). Licences re-checked per package on every build.

## Builds

`ro-mf-statements`, `ro-mf-statements-caen`; ratios `ro-mf-statements-ratios` (spec file in `Specs/economy`).

## Known source defects

- Layouts: full statements (BL/BS/SL) 21 columns 2008–2015, 20 from 2016; abbreviated (UU) 19 columns 2011–2015, 20
  from 2016; IFRS 20/19/20 columns. The UU 2014–2015 specification names i16 "Pierdere neta" (it is the gross loss);
  the IFRS specification of 2018–2025 writes "12" for i12. Both corrected and reported.
- MF republished 2011–2020 files with late filers in the 2020 and 2021 packages, 2023 in 2025, 2024 in 2026: the file
  modified last per year and type wins. 2010 has no abbreviated file; 2008–2010 have one combined file.
- Placeholder values: employees 999999999999999, 666666666666666, 9999999 and values up to 901,438 (read as 0 above
  100,000 or below 0); a few statements with lines of 10^12–10^14 lei (left out). Both counted per file in the report.
- The 2025 CAEN codes mix Rev.2 and Rev.3 (142 codes, 89,274 filers not seen in 2024): 2025 has no sections.
- ANAF's file lists today's taxpayers: firms deregistered before 2021 have no seat (national value only); their share
  falls from 46 % of the filers (20 % of net turnover) in 2008 to 4 % (0.2 %) in 2024. `DATA_RADIERE` is set on about 1 % of rows (ANAF drops
  removed taxpayers), so no closures dataset is built from it. `DATA_INREGISTRARE` is the last change, not the founding.
- A cached file is checked whole (ends with a line break) before reading; a cut file stops the build. A cut at a line
  break passes, so compare the cache size with the server's when in doubt (one such copy was seen and removed).
- Sums: county = its UATs + firms whose seat names no single UAT of it; country = all filers. No `sumsTo` check.

## Adding to it

A new year is found by package name; a new line label stops the build until `MfStatementLayout.Labels` knows it.
