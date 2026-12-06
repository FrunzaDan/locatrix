# Pipeline sources (4): points, lines and registers (wave 14)

## What it is

Source defects and rules for the wave 14 sources placed on the map or per UAT: Wikidata monuments, INP museums and
places of worship, ANAR hydrography, rail timetables, NASA FIRMS, the ANCPI cadastre and PNRR chargers. Part 1:
[pipeline-sources](pipeline-sources.md). Counting an overlay's points: `point-count` in [pipeline-specs](pipeline-specs.md).

## Gotchas (source defects the validation caught; keep it)

- RO-ADAPT (ANM, CC BY 4.0, wave 15): UAT `ID` = SIRUTA, county = ISO letters, region = 1–8 (`RoAdaptClimateBuilder`);
  Bucharest comes as six sectors, so the UAT takes county B's value (reported); percentiles are across the models
  (found from the data, not documented); `tr` contradicts its definition (lower than `txge35`), so it is not used;
  values and band edges are published to 2 decimals, rounded only after the 30-year means (wave 16; −3.7 % in places);
  no national value (colours fall back to the shown places' average). `Datasets/RoAdaptCsv` streams the yearly tables.
- APIA LPIS zips (1.0–1.6 GB, CC BY 4.0, wave 15): only the `.dbf` is read (`Sources/Shapefile/DbfTable`), ha summed
  per SIRUTA × use code (`ApiaLandReader`), cached by `Pipeline/ReducedCache` in `data/raw/_computed/<dataset-id>/`.
  Undocumented codes (PA, TAn/PPn/CPn, TAi/PPi/CPi) go to "other use codes", listed in the report. Yearly packages are a
  fixed list in `ApiaLandBuilder` (one line per new year).
- Wikidata monuments: the LMI property is **P1770** ("Romania LMI code"); P1587 is the Slovene register (Research 07
  had it wrong). 30,247 items, 7,073 with coordinates: a subset, said so on the layer; the count per UAT
  (`ro-wikidata-monuments-count`) is a `coverage-gap` zero ("none recorded on Wikidata").
- INP museum guide: EDM XML without SIRUTA or coordinates; the UAT is found by name (the commune after "com.", else the
  locality before the county, within the county). Places of worship: a `|`-separated CSV with bare quotes (no quoting
  parser); record numbers repeat (361), so rows are counted. Shared helper `Datasets/InpCounts.cs`.
- Shapefiles: `Sources/Shapefile/ShapefileReader` streams SHP + DBF from a zip (`.cpg` encoding; Z/M read as 2D).
  Stereo70 (EPSG:3844) → WGS 84 in `Geography/Stereo70` (oblique stereographic + EPSG:15995, ~3 m). ANAR rivers: a
  249 MB SHP read in seconds, simplified to 3 m while reading. ANAR's Danube length is 1,873 km (shown as the source's
  figure); importance categories outside A–D and classes outside I–V are "not stated" (warnings); the dam holder is
  never published (it can name a person).
- Rail timetables (Informatică Feroviară XML, `trnIfSchema_v4`): `Zile` bits 0–6 are Mon–Sun; a date runs when it
  is in a `CalendarTren` range and its bit is set. No publisher documentation (9 data.gov.ro packages, 2026-12-05);
  proven by the data: ranges cut out exactly the holidays whose bit is set (R 2201 Mon–Sat, R 2083 Mon–Fri+Sun), so a
  one-day entry without its bit is a leftover, not a run. Every `Tip` is `Da`; a train with another is left out
  (the reader's `rail.*` issues; the step no longer repeats them as `timetables.*`, wave 17 C; suspect positions add only
  an Info count, `timetables.position-marked`). Bit 7 ("also on holidays"?) is not read, assumed: `timetables.holiday-bit` (Info) names
  the trains it would change (3 in 2026-27); bits 8, 9, 14 unused. `TipOprire` C and A are passenger stops; "Auto…"
  services are replacement buses (left out). Positions joined by station code from the MIT GTFS exporter's `stops.geojson` (pinned commit) and
  checked against railway km (12 suspect stretches, a warning) and against OSM `railway=station|halt` (`rail.position-osm`,
  report only, no OSM coordinate copied: 7 misplaced ends found, 2 junctions not in OSM). Licence read per operator package (OGL-ROU-1.0 or
  CC BY 4.0); operators without a current timetable are reported, never counted. "Per weekday" = share of the 260
  Mon–Fri dates a train runs, summed over trains.
- Timetable times: `OraP` (departure) wraps to 0 after midnight, `OraS` (arrival) can pass 86,400;
  `RailTimetable.Unwrap` adds a day to a time over 12 h before the previous one. `RailTrain.Stops` keeps repeated
  calls. Step `timetables` (`Timetables/`, own `StepCode` hash) writes `timetables/<CC>.json` (1,912 trains, 27,700
  stops, 1,630 stations, 276 KB gzip); the 21 ends of suspect stretches carry `positionSuspect`.
- NASA FIRMS (CC0): yearly per-country CSVs (VIIRS 2012+, MODIS 2001+; the path is not a documented API; 2000 MODIS
  starts in November, skipped). Low-confidence and non-vegetation types left out (counted). Detections, never "fires":
  agricultural burning is included. The NASA licence page answers 403 to tools (quote kept from Research 07).
- ANCPI cadastre (`ro-cadastre-uat`): the month is the file-name date (stock on the 1st; 2022+ files are titled the
  month before). 2017-10 and 2020-07 are copies and 2020-02 drops ~11 %: left out, warnings. Bucharest comes as its
  sectors and 2016 files use three old village codes: counted through SIRUTA's parent. The registered-area share
  exceeds 100 % in up to 213 UATs and is published uncapped (warning). Nothing after 2024-02 on data.gov.ro.
- PNRR chargers (`PnrrChargersBuilder`): "X Total" and "Grand Total" rows are checks; county councils are a county
  indicator; Bucharest's sectors are added to the municipality; 14 national bodies (87 stations) are reported, not placed.
- City GTFS (`GtfsStaticBuilder`, wave 17): TPBI + 16 external.gtfs.ro feeds, licence not stated (O16), counts only.
  Oradea has 14 stops in Hungary (`geo.outside`); Sinaia's calendar ends 2026-12-30 (then `gtfs.expired`). Hand checks
  use ANCPI's full polygons, not `boundaries-lau.geojson` (simplified: ±2 stops at borders).
