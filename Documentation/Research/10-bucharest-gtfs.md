# Research 10-5: Bucharest public transport GTFS and GTFS-RT (2026-12-05)

Research only. Read 2026-12-05 (wave 16, agent R); URLs probed with curl, one request at a time.

- **Publisher:** TPBI (Asociatia de Dezvoltare Intercomunitara pentru Transport Public Bucuresti-Ilfov), https://tpbi.ro;
  maps https://maps.mo-bi.ro. It covers STB (bus, tram, trolleybus), Metrorex and regional operators, one feed.
- **Static:** https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip, HTTP 200, 8,642,965 bytes, Last-Modified 2026-11-04;
  Mobility Database mdb-2098: 202 routes (tram, metro, bus, trolleybus), service 2026-10-07 to 2027-01-05, downloaded 2026-11-05.
- **Live:** GTFS-RT at https://gtfs.tpbi.ro/api/gtfs-rt/{vehiclePositions,tripUpdates,serviceAlerts}: HTTP 200 without a key
  (vehiclePositions 1,570 bytes, tripUpdates 32,000 bytes at 2026-12-05 00:00, protobuf, Cloudflare in front, Express).
  **CORS: no `Access-Control-Allow-Origin` header returned** (GET with an Origin header), so not browser-direct; it needs
  the proxy of ADR-0053. Update rate not measured. A tripUpdates size of exactly 32,000 bytes may mean truncation: check.
- **Licence:** none stated. tpbi.ro open-data page and Terms of use were read: no licence; only the disclaimer "Users will use
  the information provided on the site at their own risk." MobilityData and Transitland pages state no licence either.
  Commercial use: not stated. Use needs the "blank licence, gap recorded" rule (O16) and non-commercial (O12).
- **Other feeds:** STB's own `info.stbsa.ro/rp/api` is unconfirmed (live-transport.md). Bucharest city hall open-data portal: not found.
- **Join:** stops have lat/lon: place by point-in-polygon to UAT (Bucharest has 6 sectors; UAT is the municipality unless the
  sector polygons are in the catalog). Counts: stops, routes and departures per day per UAT, including Ilfov communes.
- **Personal data:** vehicle positions only, no drivers or passengers.
- **Recommendation: build static (stops and departures per UAT) now-ish; live later** via proxy. Owner question: write to
  TPBI to ask for the licence and rate limits (otherwise the gap is recorded).
- **Not verified:** whether the feed refresh is hourly or faster; STB-only vs all-operator split.
