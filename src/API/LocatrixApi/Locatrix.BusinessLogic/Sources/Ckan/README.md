# Sources/Ckan: CKAN client and county series

## What it is

A client for CKAN catalogues such as data.gov.ro (find a package by organisation and title, read its resources and its
licence) and `CountySeries`, the helper that county-by-year statistics from CKAN packages share: licence check per
package, county match, national-total check. It has no builder of its own; the publisher modules use it.

## Sources

None of its own. The licence is checked per package and each publisher keeps its `*.source.json`.

## Builds

Nothing directly. Used by DRPCIV (`Countries/RO/Sources/Drpciv`), Ministry of Health and INSP hospitals (`Ms`), CNAS
doctors (`Cnas`) and other data.gov.ro modules.

## Known source defects

- Package slugs are arbitrary (`gh`, `ff` for MDLPA): find packages by organisation plus title, never by slug.
- data.gov.ro sends `Accept-Ranges` but answers a Range request with 200 and the whole file, so a broken download
  restarts there (the download layer is described in `Core/README.md`).
- A package under another licence than the module expects is skipped with a warning, never read.
- County series: ratios come in pairs, per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per
  inhabitant by domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year), so 2026 gets
  values.

## Adding to it

A new county series: use `CountySeries` for the licence, county and total checks; put the builder in the publisher's
folder, not here.
