# Seap: public procurement contracts

## What it is

Contract value and count per UAT (town hall and its institutions) and county council, annual from 2022, `moneyBasis`
contracted (ADR-0046). `SeapContractsReader` streams the quarterly files; `SeapContractsBuilder` builds the dataset;
`MfPublicEntities` places authorities by CUI through the finance ministry's list; `SeapContractTotals` sums.

## Sources

- `seap-contracts` - ADR (SEAP/SICAP) via data.gov.ro - CC-BY-4.0; `mf-public-entities` - Ministerul Finantelor via
  data.gov.ro - OGL-ROU-1.0 ("Lista entitatilor publice").

## Builds

`ro-seap-contracts`. A year is published only when all four quarterly files are out.

## Known source defects

- 7 header layouts (typos, a title row in 2023 T1); the date order is detected per file; XLS, XLSX, CSV and ODS are
  streamed.
- A contract is keyed by CUI + notice + contract number + kind + date; a later quarter's file wins (58,085 revised values).
- Framework agreements (a ceiling, 580 bn lei) and concessions are left out.
- Contracts of 5 bn lei or more are kept and warned (ROMATSA's 125.9 bn lei in 2025 is almost certainly a typo; it is
  not placed).
- MF's list is today's snapshot: placement uses today's seats for every year.

## Adding to it

A new year: the quarterly files are found per year; a new header layout: a case in `SeapContractsReader`.
