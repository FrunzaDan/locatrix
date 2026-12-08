# Sources/Gtfs: static GTFS city transit

## What it is

Reads static GTFS feeds (`GtfsFeed`), lists them in `GtfsFeedSources` (Core's `SourceRegistry.All` gets them through
`GtfsModule.SpecSources`) and builds counts per UAT with `GtfsStaticBuilder` for specs of kind `gtfs-static`
(`GtfsStaticKind`): stops, routes, departures per weekday.

Since ADR-0074 (owner, 2026-12-07: all 28 feeds, "licence not stated" ones included) the report step `transit`
(`TransitStep`, phase `Timetables`, `--only transit`) also publishes each feed's scheduled trips for the God's Eye map,
read by `GtfsTransit`:

- `transit/<CC>/<feed id>.json` (`TransitFeedArtifact`): routes (short name, else long, else the route_id, reported;
  mode from `route_type`; colour only for a valid 6-hex `route_color`), the stops trips call at (own position, else the
  parent station's; rounded to 6 decimals), services (`calendar.txt` rows with any day as `TimetableCalendar`, bit 0
  Monday, plus `calendar_dates` added/removed), trips (stop indexes and one time per stop: departure, arrival at the
  last; seconds from midnight, past 86,400 after midnight). Compact JSON, credits of the feed.
- `transit/<CC>/index.json` (`TransitIndexArtifact`): per feed its path, bbox of its stops, calendar, counts and modes;
  the time zone (agencies' `agency_timezone`), credits of every feed. `CountryInfo.Transit` names it.
- The feeds and their country come from the spec files (no country in C#). Unchanged content keeps its version
  (`yyyyMMdd-<sha8>`); files the index no longer lists are deleted; a feed that cannot be read is an error and its
  previous file and entry are kept. Sizes are reported per file raw and gzipped (`transit.size`); above 5 MB gzipped a
  warning (split then). Build of 2026-12-08: 28 feeds, 173,104 trips, 46.5 MB raw, 4.75 MB gzipped in all; the largest,
  TPBI, 20.6 MB raw, 2.07 MB gzipped: no split needed. About 9 s.

A call without a time is interpolated by stop order between the timed calls around it: `transit.interpolated` where
the feed marks it `timepoint=0`, `transit.interpolated-unmarked` where it does not (owner's decision, 2026-12-08,
ADR-0074). A trip with such unmarked blanks whose times give an average speed under 5 or over 150 km/h (straight lines
between stops) is left out (`transit.trip-implausible-speed`): its timed calls are wrong. For a blank first or last
time, decreasing times, unknown routes or services, services on no date, `frequencies.txt` trips (a headway, not a
timetable) and trips with fewer than two placed stops, the trip is left out. Calls at a stop without a
position are dropped (the trip runs straight past). Each case is a `transit.*` issue with its count and examples.

## Sources

The feeds are declared, each with its licence, in the spec file: 28 (wave 20b; was 17): TPBI (Bucharest), 16 city feeds
from external.gtfs.ro, 9 from gtfs.opendev.ro or the operators' own sites and 2 community feeds from OpenStreetMap
data. Licence: not stated for all but two (open question O16), so recorded as such; drawn on the owner's decision of
2026-12-07 (ADR-0074; dropped if a publisher objects; the ODbL feeds keep their share-alike terms). Checked 2026-12-06. TPBI's credit also adds "public information, reusable with credit (Law 179/2022)": it is an
association of public authorities (INS by phone, 2026-12-08, Research 06); the operators' feeds hosted by companies do not.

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

`ro-city-transit` (spec `Countries/RO/Specs/transport/ro-city-transit.json`) and its ratio `ro-city-transit-per-1000`;
the `transit` step (`transit/<CC>/`).

## Known source defects

Of the transit step (build of 2026-12-07):

- TPBI: 2,805 of the 2,810 metro trips (M1–M5) give times only at the ends, with `timepoint` empty: the stations
  between are interpolated (2,620 drawn). 185 M4 trips are left out (`transit.trip-implausible-speed`): their timed
  ends are 1–5 minutes or up to 10 hours apart on a line of about 15 minutes. 48 kept M4 trips are still odd
  (5–15 or 80–112 km/h). Build of 2026-12-08.
- Frequency-based trips left out (`transit.trip-frequencies`): Cluj 3 (line 183), Sinaia 22, Suceava 31.
- One-call trips left out (`transit.trip-too-few-stops`): Bistrița 25, Zalău 22, Dej 2, Oradea 2.
- Suceava: 19 trips run on no date (`transit.trip-no-day`).

Of the counts:

- Oradea has 14 stops in Hungary (`geo.outside`).
- Calendars ending in 2026 (Sinaia and Transbus Buzău and Odorheiu Secuiesc 2026-12-30, Galați Transurb 2026-12-31): after that the build warns `gtfs.expired` and leaves them out.
- Suceava: 19 of 1,342 trips run on no date (`gtfs.trip-no-day`). Calendars that start years back (Sibiu 2023, Transbus 2019) are averaged over the whole span, so a service of one season weighs by its share of it.
- Hand checks use ANCPI's full polygons, not `boundaries-lau.geojson` (simplified: plus or minus 2 stops at borders).

## Adding to it

A new city: one feed in the spec file (source with licence, and URL), then rebuild `ro-city-transit` and `transit`.
