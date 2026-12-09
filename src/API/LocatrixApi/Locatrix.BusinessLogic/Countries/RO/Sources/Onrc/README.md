# Onrc: the trade register, counted per place

## What it is

ONRC's open data (one row per firm ever registered, its state codes) reduced to counts per UAT, county, development
region and the country (ADR-0077, wave 24). Never a firm: no name, code, CUI or address is published (Research 13).

## Sources

- `onrc-firms`: ONRC via data.gov.ro, the newest `firme-DD-MM-YYYY` package and the `nomenclatoare-` package of the same
  date; CKAN `license_id` CC-BY-4.0 (checked 2026-12-09 and on every build); commercial use allowed with attribution.
- Read: `OD_FIRME` (six columns only, `OnrcFirm`), `OD_STARE_FIRMA`, `OD_SUCURSALE_ALTE_STATE_MEMBRE`, `N_STARE_FIRMA`.
  Never downloaded: `OD_REPREZENTANTI_LEGALI`, `OD_REPREZENTANTI_IF`. Not read: `OD_CAEN_AUTORIZAT` (authorised
  activities, not the main one: owner question 6; main activity comes from the MF statements), `N_CAEN`.

## Builds

`ro-onrc-registrations` (1991 → the year before the register's date, by form group), `ro-onrc-firms-by-state`,
`ro-onrc-firm-age` (bands and median age), `ro-onrc-foreign-parent`; ratio specs `ro-onrc-firms-per-1000`,
`ro-onrc-registrations-per-1000`, `ro-onrc-sole-trader-share` (`Specs/economy`). `OnrcReduction` reads the files once
(state codes into sorted arrays, one pass over `OD_FIRME`), shared by the four builders (`RunMemo`) and cached in
`data/raw/_computed/ro-onrc/` (ADR-0049). State precedence: `OnrcStates`; form groups: `OnrcForms`; seats:
`OnrcPlacer` over `UatNameMatcher`. Firms on no UAT count in their county and the country, never spread
(`geo.unmatched` per reason and county); declared checks: county → region exact, UAT → county and county → country as
information (the gap is those firms), range ≥ 0, coverage.

## Known source defects

Measured on `firme-03-12-2026`:
- 4,709 rows repeat a registration code (mostly old Bucharest `J40` codes again with an Ilfov seat): counted once.
- 2,338 seats are `***localitatea negasita***` (Prahova 1,356, Vâlcea 890, Brașov 92); 158 rows have no county.
- Dates are `dd/MM/yyyy`, since 2024 also with a time; 54 are blank; 65 rows have no code. No removal date (see `Mf`).
- `ADR_SECTOR` is also filled outside Bucharest (0–8): only the locality text "Bucureşti Sectorul N" is used.
- `TARA_FIRMA_MAMA` is given for branches ("România" is not abroad); no code list for `FORMA_JURIDICA`.
- data.gov.ro once cut the `OD_FIRME` download at 15.7 MB and the cache kept it: a file not ending in a line break fails.

## How to add

A state code: a set in `OnrcStates` (the test fails on an unknown one); a form: `OnrcForms`; a measure: an
`OnrcPlaceCounts` field and an `OnrcDatasets` entry; Romanian in `Core/Localisation/ro/onrc.json`.

## Closures and stock from the yearly snapshots (agent H, wave 24)

ONRC has no removal date and ANAF drops removed taxpayers, so firms closed per year come from comparing ONRC's
snapshot packages (84 on data.gov.ro, 2013-10-21 → today).
- Sources: `onrc-firms-ogl` (CKAN `uk-ogl` = OGL-ROU-1.0, packages up to 2020-05) and `onrc-firms` (CC-BY-4.0, from
  2020-08); `license_id` read per package on every build, any other value fails the step.
- Choice (`OnrcHistory.Choose`): for each 1 January B, the complete package closest to it within 70 days (once a package
  of year B exists), plus the newest. Dates from the title ("… până la data de 03 februarie 2014", "… 02.06.2025") or
  the name `firme-DD-MM-YYYY`. Chosen on 2026-12-09: see the datasets' notes (2014-02-03 … 2026-01-09, 2026-12-03).
- Layouts (`OnrcHistoryFiles`, found from the headers): 2014–2017 `|` with `JUDET`/`LOCALITATE` (2017 `.txt` parts
  quoted); 2018–2020 `^` with one `ADRESA` text (locality = first part, or "Sat/Loc. Y, Comuna/Oraş Z"; county = the
  "Județ W" part; Bucharest has none); 2021–2024 `^` with `ADR_JUDET`/`ADR_LOCALITATE`; from 2025-05 `OD_FIRME` +
  `OD_STARE_FIRMA` (`OnrcFiles`). Removed = state code 1084. Parts after the first may have no header (read with
  their kind's header); records end with CRLF (a bare LF inside an address stays in the record); older parts often
  end without a line break (accepted when the last record is whole; `OD_*` files must end with one). 2021–2024 rows
  mostly end with one `^` more than the header (an empty last field, accepted).
- Codes: since 2024 ONRC writes `J2014001572130` for `J13/1572/2014` and rewrote many older firms' codes so (526,265
  not-removed codes of 2021-12-09 are listed so on 2026-12-03, same CUI). `OnrcHistory.TryCodeKey` gives both forms one
  key (letter, year, number, county; the check digit left out); without it 2025 had 1.95 M "missing" codes.
- Builds: `ro-onrc-closures` (closures per year by form group; period Y = from the 1 January Y snapshot to the
  1 January Y+1 one; the newest package's partial year is left out, owner question 4) and `ro-onrc-register-stock`
  (firms not removed; period = the year the snapshot ends, the newest package its own year). Ratios:
  `ro-onrc-closures-per-1000` (population by domicile, same year) and `ro-onrc-closures-per-100-firms` (stock of the
  previous year, rule `previous-year`).
- Interval rule (`OnrcHistory.Closures`): removed in the later snapshot and not removed in the earlier, or absent from
  it and registered after it (date from the snapshot or the newest `OD_FIRME`, else the code's year); at the later
  seat. Not counted, reported per year: removed codes absent from the earlier snapshot though registered before it,
  codes that leave the register without a removal, removals undone. Form groups: the snapshot's (OD layout) or the
  newest register's.
- Memory and cache: each snapshot becomes an `OnrcSnapshotTable` (sorted 64-bit code keys, flags, place index;
  column by column, Brotli, in the disk cache, area `ro-onrc-history-<B>` / `-latest`: 2.8–6.7 MB each, 58 MB in all),
  so a new monthly package reads only itself. Two tables and the newest are in memory at a time. Measured 2026-12-09:
  14 snapshots, 46.7 M rows reduced in 83 s; from the cache 14 s.
- Measured on 2026-12-09 (build report per year): removed codes absent from the earlier snapshot though registered
  before it 3–252 a year, codes leaving without a removal 0–363, removals undone 34–119; not-removed codes of an older
  snapshot the newest register lacks (form group other) 33–147.
