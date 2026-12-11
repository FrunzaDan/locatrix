# Sources/Ckan: CKAN client and county series

## What it is

A CKAN client (data.gov.ro: package by organisation and title, resources, licence) and `CountySeries`, the helper for
county-by-year statistics (licence per package, county match, national-total check). No builder of its own; used by
Drpciv, Ms, Cnas and other data.gov.ro modules.

## Sources

None of its own; each publisher keeps its `*.source.json`.

## Known source defects

- Package slugs are arbitrary (`gh`, `ff` for MDLPA): find packages by organisation plus title.
- data.gov.ro answers a Range request with 200 and the whole file (see `Core/README.md`).
- A package under another licence than expected is skipped with a warning.
- County-series ratios come in pairs: per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per
  inhabitant by domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year).

## Adding to it

A new county series: use `CountySeries`; put the builder in the publisher's folder.
