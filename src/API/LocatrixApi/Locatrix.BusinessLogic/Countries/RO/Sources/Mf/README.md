# Mf: firms' annual financial statements (Ministry of Finance, ANAF)

## What it is

Filers and the sum of every statement line per UAT, county and country, 2008–2025, and filers, employees and
turnover per CAEN Rev.2 section, 2008–2025 (ADR-0077, Research 13). A CUI is placed at its ANAF seat through
`UatNameMatcher`; reduced once per run (disk cache, ADR-0049).

## Sources

- `mf-statements` (CC-BY-4.0, packages 2019–2025 and the 2020/2021 republished files), `mf-statements-ogl`
  (OGL-ROU-1.0, 2008–2018), `anaf-identification` (CC-BY-4.0).
  Licences re-checked per package every build.
- `ins-caen` (INS re-use terms): INS's CAEN Rev.2 - CAEN Rev.3 correspondence, kept as code
  pairs in `CaenRev3Table.cs` (URL, date and SHA-256 in `CaenRev3`).

## Builds

`ro-mf-statements`, `ro-mf-statements-caen`; ratios `ro-mf-statements-ratios`.

## Known source defects

- Layouts: BL/BS/SL 21 columns 2008–2015, 20 from 2016; UU 19 columns 2011–2015, 20 from 2016; IFRS 20/19/20. UU
  2014–2015 names i16 "Pierdere neta" (it is the gross loss); IFRS 2018–2025 writes "12" for i12. Both corrected and
  reported.
- Files are republished with late filers in later packages: the
  last-modified file per year and type wins. 2010 has no abbreviated file; 2008–2010 have one combined file.
- Placeholders: employees 999999999999999, 666666666666666, 9999999 and values up to 901,438 (read as 0 above 100,000
  or below 0); a few lines of 10^12–10^14 lei (left out). Counted per file.
- 2025 CAEN codes mix Rev.2 and Rev.3 and a code does not say its revision: each is read both ways (`CaenRev3`), the
  Rev.3 reading through INS's table, and counts in a section only when the readings agree. Codes that can mean two
  sections and codes of neither revision count in none, listed per
  code with filers, employees and turnover; 2025 values carry the series-break flag `caen_rev3`.
- ANAF lists today's taxpayers: firms deregistered before 2021 have no seat (national value only). `DATA_RADIERE` is set on about 1 % (removed taxpayers are dropped), so
  no closures from it. `DATA_INREGISTRARE` is the last change, not the founding.
- A cached file must end with a line break; a cut at a line break passes, so compare sizes when in doubt.
- County = its UATs + firms whose seat names no single UAT of it; country = all filers. No `sumsTo` check.

## Adding to it

A new year is found by package name; a new line label stops the build until `MfStatementLayout.Labels` knows it.
