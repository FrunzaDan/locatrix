# Seap: public procurement contracts

## What it is

Contract value and count per UAT (town hall and its institutions) and county council, annual from 2022, `moneyBasis`
contracted (ADR-0046). Authorities are placed by CUI through the finance ministry's list.

## Sources

- `seap-contracts` - ADR (SEAP/SICAP) via data.gov.ro - CC-BY-4.0; `mf-public-entities` - Ministerul Finantelor via
  data.gov.ro - OGL-ROU-1.0 ("Lista entitatilor publice").

## Builds

`ro-seap-contracts`; a year only once all four quarterly files are out.

## Known source defects

- 7 header layouts (typos, a title row in 2023 T1); date order detected per file; XLS, XLSX, CSV and ODS.
- Framework agreements (a ceiling) and concessions are left out.
- Contracts of 5 bn lei or more are kept and warned (ROMATSA's 125.9 bn lei in 2025 is almost certainly a typo; not
  placed).
- MF's list is today's: placement uses today's seats for every year.

## Disk cache (`SeapContractReduction`, ADR-0071)

- One entry for all files (`data/raw/_computed/ro-seap-contracts`): sums per place and year, no contract, except the
  build report's lines for contracts of 5 bn lei or more. Not one entry per file: a contract is counted once across
  files, which needs every contract's identity. So a new quarterly file reads all files again.
- The key holds the place of every authority of the MF list: matching runs in every build, and a new
  monthly list with any change of place reads the files again. Sums per authority would avoid that, but 2022 values have bani and a sum
  of doubles depends on the order, so published digits would change.
- Anything that may change the sums or issues: bump `SeapContractReduction.AnalysisVersion` and pin the new hash in
  `SeapContractReductionTests`.

## Adding to it

A new header layout: a case in `SeapContractsReader`.
