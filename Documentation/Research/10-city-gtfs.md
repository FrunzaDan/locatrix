# Research 10-6: other Romanian city GTFS (2026-12-05)

Research only. Read 2026-12-05 (wave 16, agent R).

- **Hub:** https://external.gtfs.ro (GTFS Inspector; list `https://external.gtfs.ro/metadata/feeds.json`). It hosts, "self"
  mirrored, feeds for Cluj, Iasi, Craiova, Constanta, Oradea, Sinaia, Zalau, Satu Mare, Braila, Dej, Tulcea and others
  (also Bulgaria, Moldova). No licence or terms text on the site.
- **Cluj (CTP):** https://external.gtfs.ro/cluj/CLUJ.zip, 1,763,164 bytes, Last-Modified 2026-11-15; Mobility Database
  mdb-2121: "Official Feed", no validation errors, service 2026-11-01 to 2027-04-30 (the earlier note "likely expired" is out
  of date). Licence: none stated.
- **Iasi (CTP Iasi):** https://external.gtfs.ro/iasi/IASI.zip, 914,845 bytes, Last-Modified 2026-09-19; 53 routes (tram, bus);
  no licence; the older GitHub exporter notes missing stop times (check stop_times).
- **Timisoara (STPT), Brasov (RATBV):** no feed at external.gtfs.ro (404 for the guessed paths). Transitland lists an active
  RATBV static feed (page 403 from this tool, unread). STPT: only its site and app; no open GTFS found.
- **Others seen:** Sibiu Tursib (57 routes), Ploiesti Express (gtfs.opendev.ro/GTFS-305.zip, community), the rail feed
  (already in live-transport.md, OGL-ROU-1.0 per MDB, mdb-1104 states none).
- **CORS / key:** static files, no key; CORS not checked for the zips (CLUJ.zip and feeds.json returned no ACAO header). Build-time only.
- **Join:** stops lat/lon to UAT by point-in-polygon, as the rail GTFS plan; same keys as 10-bucharest-gtfs.
- **Personal data:** none.
- **Recommendation: later**, together with Bucharest: one generic GTFS builder (stops and trips per day per UAT) fed by a
  list of feed URLs in the spec, so no city is hard-coded. Coverage is uneven (a dozen cities), so show "no feed" as
  no data, never zero. Owner question: accept feeds with a blank licence (O16 rule), or ask each operator?
- **Not verified:** each feed's calendar, licence on the operator's own site, Brasov and Timisoara data.
