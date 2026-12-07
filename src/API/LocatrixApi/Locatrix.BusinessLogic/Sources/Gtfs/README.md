# Sources/Gtfs: static GTFS city transit

## What it is

Reads static GTFS feeds (`GtfsFeed`), lists them in `GtfsFeedSources` (Core's `SourceRegistry.All` gets them through
`GtfsModule.SpecSources`) and builds counts per UAT with `GtfsStaticBuilder` for specs of kind `gtfs-static`
(`GtfsStaticKind`). Counts only: stops, routes, trips.

## Sources

The feeds are declared, each with its licence, in the spec file: 28 (wave 20b; was 17): TPBI (Bucharest), 16 city feeds
from external.gtfs.ro, 9 from gtfs.opendev.ro or the operators' own sites and 2 community feeds from OpenStreetMap
data. Licence: not stated for all but two (open question O16), so recorded as such. Checked 2026-12-06.

| Source id | Operator | Host | Licence | Calendar |
|---|---|---|---|---|
| `gtfs-ro-sibiu` | Tursib | tursib.ro | not stated | 2023-06-01 to 2027-06-30 |
| `gtfs-ro-timisoara` | STPT (SMTT) | smtt.ro | not stated | 2026-12-07 to 2027-03-31 |
| `gtfs-ro-brasov` | RATBV (unofficial, osm2gtfs) | github.com/szjozsef/osm2gtfs | ODbL 1.0 (OpenStreetMap; attribution, share-alike) | 2026-11-05 to 2028-03-05 |
| `gtfs-ro-galati-transurb` | Transurb Galați (unofficial) | codeberg.org/rapiteanu/public-transport | CC BY 4.0 (repository) + OpenStreetMap ODbL | 2026-01-01 to 2026-12-31 |
| `gtfs-ro-resita`, `-botosani`, `-buzau`, `-targoviste`, `-suceava`, `-ramnicu-sarat`, `-odorheiu-secuiesc` | TUR, Eltrans, Transbus, SPM, TPL, TUC, Urbana | gtfs.opendev.ro | not stated | see the build report |

Left out on purpose: Ploiești (calendar to 2080-12-31, over the kind's ten-year limit: the build would fail), the county
coach feeds of Buzău and Vrancea, Galați's Tegaltrans (Galați–Târgu Bujor) and Navrom Bac (3 stops): not city transport.

## Builds

`ro-city-transit` (spec `Countries/RO/Specs/transport/ro-city-transit.json`) and its ratio `ro-city-transit-per-1000`.

## Known source defects

- Oradea has 14 stops in Hungary (`geo.outside`).
- Calendars ending in 2026 (Sinaia and Transbus Buzău and Odorheiu Secuiesc 2026-12-30, Galați Transurb 2026-12-31): after that the build warns `gtfs.expired` and leaves them out.
- Suceava: 19 of 1,342 trips run on no date (`gtfs.trip-no-day`). Calendars that start years back (Sibiu 2023, Transbus 2019) are averaged over the whole span, so a service of one season weighs by its share of it.
- Hand checks use ANCPI's full polygons, not `boundaries-lau.geojson` (simplified: plus or minus 2 stops at borders).

## Adding to it

A new city: one feed in the spec file (source with licence, and URL), then rebuild `ro-city-transit`.
