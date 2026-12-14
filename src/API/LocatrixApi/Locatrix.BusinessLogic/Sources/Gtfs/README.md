# Sources/Gtfs: static GTFS city transit

## What it is

`GtfsFeed` reads static GTFS feeds; `GtfsFeedSources` lists them (via `GtfsModule.SpecSources`); `GtfsStaticBuilder`
counts stops, routes and weekday departures per UAT (kind `gtfs-static`). The `transit` step (`TransitStep`,
`--only transit`, ADR-0074) publishes each feed's scheduled trips for the God's Eye map: `transit/<CC>/<feed>.json`
(routes, stops, services, trips; credits of the feed) and `transit/<CC>/index.json` (per feed bbox, calendar, counts,
modes; time zone). A feed that cannot be read is an error and keeps its previous file. Over 5 MB gzipped per file
warns. Build of 2026-12-14 (wave F): 29 feeds, 181,696 trips, 48.1 MB raw, 4.91 MB gzipped (Ploiești 8,592 trips,
1.59 MB, 160 KB gzipped).

A call without a time is interpolated by stop order: `transit.interpolated` (`timepoint=0`) or
`transit.interpolated-unmarked` (owner, 2026-12-08). A trip with unmarked blanks averaging under 5 or over 150 km/h is
left out (`transit.trip-implausible-speed`). Also left out, each a `transit.*` issue: blank first or last time,
decreasing times, unknown routes or services, no service date, `frequencies.txt` trips, fewer than two placed stops.

## Sources

29 feeds, each with its licence in the spec file: TPBI (Bucharest), 16 from external.gtfs.ro, 10 from gtfs.opendev.ro
or operators' sites, 2 community feeds from OpenStreetMap. Licence not stated for all but two (open question O16):
recorded as such and drawn on the owner's decision of 2026-12-07 (ADR-0074; dropped if a publisher objects). Checked
2026-12-06. TPBI, an association of public authorities, adds "public information, reusable with credit (Law
179/2022)" (INS by phone, 2026-12-08, Research 06); company-hosted feeds do not.

| Source id | Operator | Host | Licence | Calendar |
|---|---|---|---|---|
| `gtfs-ro-sibiu` | Tursib | tursib.ro | not stated | 2023-06-01 to 2027-06-30 |
| `gtfs-ro-timisoara` | STPT (SMTT) | smtt.ro | not stated | 2026-12-07 to 2027-03-31 |
| `gtfs-ro-brasov` | RATBV (unofficial, osm2gtfs) | github.com/szjozsef/osm2gtfs | ODbL 1.0 (OpenStreetMap; share-alike) | 2026-11-05 to 2028-03-05 |
| `gtfs-ro-galati-transurb` | Transurb Galați (unofficial) | codeberg.org/rapiteanu/public-transport | CC BY 4.0 + OpenStreetMap ODbL | 2026-01-01 to 2026-12-31 |
| `gtfs-ro-resita`, `-botosani`, `-buzau`, `-ploiesti`, `-targoviste`, `-suceava`, `-ramnicu-sarat`, `-odorheiu-secuiesc` | TUR, Eltrans, Transbus, TCE, SPM, TPL, TUC, Urbana | gtfs.opendev.ro | not stated | see the build report |

Ploiești (`gtfs-ro-ploiesti`, TCE, gtfs.opendev.ro GTFS-305, licence not stated, checked 2026-12-14) has a calendar
from 2024-07-01 to 2080-12-31. A calendar over ten years is averaged from the build date (its start if later) to the
end of the dated service with the most trips among those ending within ten years of that (tie: the later end; Ploiești:
`LV_An scolar`, 2,685 trips, to 2027-06-18), or over one year when every service is open-ended (plan 2026-12-14
question 9, amended twice); `gtfs.calendar-clipped`
(information) in both steps names the window and why, and the feed's note says so. Left out: the county coach feeds of Buzău and Vrancea, Tegaltrans (Galați–Târgu Bujor) and Navrom Bac:
not city transport.

## Builds

`ro-city-transit` and its ratio `ro-city-transit-per-1000`; the `transit` step.

## Known source defects

- TPBI metro: 2,805 of 2,810 trips time only the ends (`timepoint` empty), so stations between are interpolated. 185
  M4 trips are left out (implausible speed); 48 kept M4 trips are still odd (5–15 or 80–112 km/h). Build 2026-12-08.
- Frequency-based trips left out: Cluj 3, Sinaia 22, Suceava 31. One-call trips left out: Bistrița 25, Zalău 22, Dej 2,
  Oradea 2. Suceava: 19 of 1,342 trips run on no date.
- Oradea has 14 stops in Hungary (`geo.outside`).
- Calendars ending in 2026 (Sinaia, Transbus Buzău and Odorheiu Secuiesc 2026-12-30, Galați Transurb 2026-12-31):
  afterwards `gtfs.expired`, left out.
- Calendars that start years back (Sibiu 2023, Transbus 2019) are averaged over the whole span.
- Records (ADR-0083, spec `"items": true`): the stops behind each UAT's `transit_stops`, named as in `stops.txt`,
  `Ref` = source id + stop key, `operator` = the `agency.txt` names of the routes calling there. Routes (a county
  counts a route once) and departures (averages) have no list.
- Hand checks need ANCPI's full polygons; `boundaries-lau.geojson` is simplified (±2 stops at borders).

## Adding to it

A new city: one feed in the spec file (source, licence, URL); rebuild `ro-city-transit` and `transit`.
