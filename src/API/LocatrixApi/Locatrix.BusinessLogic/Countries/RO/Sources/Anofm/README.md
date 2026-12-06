# Anofm: registered unemployment

## What it is

The employment agency's monthly unemployment per county. `AnofmUnemploymentBuilder` reads the CSV packages from
data.gov.ro.

## Sources

- `anofm` - ANOFM via data.gov.ro - CC-BY-4.0; `anofm-ogl` - same - OGL-ROU-1.0. The licence is read per package: other
  licences are skipped.

## Builds

`ro-registered-unemployment` (county level). UAT-level unemployed (`ro-registered-unemployed-uat`) is a TEMPO matrix,
see [Ins/Tempo](../Ins/Tempo/README.md).

## Known source defects

- Two CSV layouts and odd county names.
- The May 2019 file is the wrong file.
- 2019-02 to 2019-11 repeat the national rate: `RejectRepeatedCountyRates` drops them.
- The county sum is checked against the national total (1 % tolerance).

## Adding to it

A new layout: extend the parser in `AnofmUnemploymentBuilder`; the licence is read per package.
