# Anofm: registered unemployment

## What it is

The employment agency's monthly unemployment per county, from data.gov.ro CSVs.

## Sources

- `anofm` - ANOFM via data.gov.ro - CC-BY-4.0; `anofm-ogl` - same - OGL-ROU-1.0. Other licences are skipped.

## Builds

`ro-registered-unemployment` (county). UAT unemployed (`ro-registered-unemployed-uat`) is a TEMPO matrix.

## Known source defects

- Two CSV layouts and odd county names. The May 2019 file is the wrong file.
- 2019-02 to 2019-11 repeat the national rate: dropped (`RejectRepeatedCountyRates`).
- Copied months: May 2020's file is April 2020's bytes, November 2025's is October 2025's. A month whose values
  equal an earlier month's is left out with a `duplicate.observation` warning (`LeaveOutCopies`).
- County sum checked against the national total (1 % tolerance).

## Adding to it

A new layout: extend the parser in `AnofmUnemploymentBuilder`.
