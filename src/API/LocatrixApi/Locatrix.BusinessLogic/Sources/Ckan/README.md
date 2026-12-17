# Sources/Ckan: CKAN client and county series

A CKAN client (data.gov.ro) and `CountySeries`, the helper for county-by-year statistics (licence per package, county
match, national-total check). No builder or source of its own; used by Drpciv, Ms, Cnas and other data.gov.ro modules.

## Known source defects

- Package slugs are arbitrary (`gh`, `ff` for MDLPA): find packages by organisation plus title.
- data.gov.ro answers a Range request with 200 and the whole file (see `Core/README.md`).
- A package under another licence than expected is skipped with a warning.
- County-series ratios come in pairs: per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per
  inhabitant by domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year).
