# Onrc: the trade register, counted per place

## What it is

ONRC's open data (one row per firm ever registered, with state codes) reduced to counts per UAT, county, region and
country (ADR-0077). Never a firm: no name, code, CUI or address is published (Research 13). Firms on no UAT count in
their county and the country, never spread (`geo.unmatched`). Closures come from comparing yearly snapshots
(`OnrcHistory`), because ONRC has no removal date and ANAF drops removed taxpayers.

## Sources

- `onrc-firms`: ONRC via data.gov.ro, the newest `firme-DD-MM-YYYY` package and the `nomenclatoare-` package of the same
  date, and snapshot packages from 2020-08; CC-BY-4.0 (checked 2026-12-09), commercial use with attribution.
- `onrc-firms-ogl`: snapshot packages up to 2020-05; CKAN `uk-ogl` = OGL-ROU-1.0. `license_id` is read per package
  every build; any other value fails the step.
- Read: `OD_FIRME` (six columns), `OD_STARE_FIRMA`, `OD_SUCURSALE_ALTE_STATE_MEMBRE`, `N_STARE_FIRMA`. Never
  downloaded: `OD_REPREZENTANTI_LEGALI`, `OD_REPREZENTANTI_IF`. Not read: `OD_CAEN_AUTORIZAT` (authorised, not main
  activity; main activity comes from Mf), `N_CAEN`.

## Builds

`ro-onrc-registrations` (from 1991, by form group), `ro-onrc-firms-by-state`, `ro-onrc-firm-age`,
`ro-onrc-foreign-parent`, `ro-onrc-closures` (period Y = 1 January Y to 1 January Y+1 snapshot; the newest partial year
left out), `ro-onrc-register-stock`; ratios `ro-onrc-firms-per-1000`, `-registrations-per-1000`, `-sole-trader-share`,
`-closures-per-1000`, `-closures-per-100-firms`.

Per-1,000 ratios have region values (wave F3): the denominator `ro-population-uat` publishes each development region as
the sum of its counties for every year in which all of them have a value (`TempoUatPopulationBuilder.RegionSums`).

Newer packages: a plain build keeps a step whose recorded files are unchanged in the raw cache (ADR-0038) and asks no
server. `build --changed` asks the live `package_search` of organisation `onrc` (both requests, 100 and 200 rows, are
recorded as `ckan-search` sources: "N packages, latest <metadata_modified>"), so a new or re-uploaded package runs every
ONRC step with a fresh download, no `--refresh` needed (test `A_newer_onrc_package_is_noticed_...`).

Every firm count carries a listing without a related list (ADR-0084; owner 2026-12-11: totals only for ONRC): the
web app says no list is shown. No firm's name, code or address is published (ADR-0077).

## Known source defects

Measured on `firme-03-12-2026` and the snapshots of 2014-02-03 to 2026-12-03 (84 on data.gov.ro since 2013-10-21):
- 4,709 rows repeat a registration code (mostly old Bucharest `J40` codes again with an Ilfov seat): counted once.
- 2,338 seats are `***localitatea negasita***` (Prahova 1,356, Vâlcea 890, Brașov 92); 158 rows have no county.
- Dates are `dd/MM/yyyy`, since 2024 also with a time; 54 blank; 65 rows without a code. No removal date.
- `ADR_SECTOR` is filled outside Bucharest too (0–8): only "Bucureşti Sectorul N" in the locality is used.
- `TARA_FIRMA_MAMA` is given for branches ("România" is not abroad); no code list for `FORMA_JURIDICA`.
- data.gov.ro once cut `OD_FIRME` at 15.7 MB and the cache kept it: a file not ending in a line break fails.
- Snapshot layouts: 2014–2017 `|` with `JUDET`/`LOCALITATE`; 2018–2020 `^` with one `ADRESA` text (Bucharest has no
  county part); 2021–2024 `^` with `ADR_JUDET`/`ADR_LOCALITATE`, rows mostly one `^` longer than the header; from
  2025-05 `OD_*` files. Later parts may lack a header; records end with CRLF (a bare LF stays inside); older parts may
  end without a line break. Removed = state 1084.
- Since 2024 ONRC writes `J2014001572130` for `J13/1572/2014` and rewrote many older codes (526,265 codes of
  2021-12-09 so on 2026-12-03, same CUI): both forms get one key, else 2025 had 1.95 M "missing" codes.
- Not counted as closures, reported per year (2026-12-09): removed codes absent from the earlier snapshot though
  registered before it 3–252, codes leaving without a removal 0–363, removals undone 34–119; not-removed codes the
  newest register lacks 33–147.

## Adding to it

A state code: a set in `OnrcStates` (a test fails on an unknown one); a form: `OnrcForms`; a measure: an
`OnrcPlaceCounts` field and an `OnrcDatasets` entry; Romanian in `Core/Localisation/ro/onrc.json`.
