# live-transport: live transport data for Romania (research, 2026-12-04)

Method: WebSearch/WebFetch plus a few header-only curl probes (one request per host). The OpenSky terms page and the airplanes.live guide returned HTTP 403 to WebFetch; I did not try to get around that, so their terms rest on search summaries (flagged). All "seen" dates are 2026-12-04.

## Headline findings
- **aisstream.io shuts down on 2026-12-31** and refuses browser connections (https://aisstream.io/documentation, seen 2026-12-04: "aisstream.io will be deprecated and shut down on December 31, 2026 (UTC)"; "Direct browser connections are not permitted"; key creation "currently disabled"). Do not build on it.
- **There is no official live train feed.** Rail has a static GTFS only (timetable); delays are only inside InfoFer's portal.
- Free ADS-B community APIs are non-commercial or unspecified; OpenSky's CORS only allows its own origin. Nothing live should be shown from the browser against third parties without a proxy decision.

## Planes
| Source | Link status | Data / access | Key, CORS, limits | Terms | Group | Verdict |
|---|---|---|---|---|---|---|
| OpenSky REST, https://opensky-network.org/api/states/all?lamin=..&lomin=..&lamax=..&lomax=.. | 200 (curl); HTTP 200 anonymous | JSON state vectors, bbox query | Anonymous works but OAuth2 client credentials required for accounts created since 2025 (per https://openskynetwork.github.io/opensky-api/rest.html via search). Anonymous 400 credits/day, 10 s resolution; registered 4,000/day; 8,000 for feeders. Header `X-Rate-Limit-Remaining: 398` seen. CORS: with `Origin: https://example.org` the response was `Access-Control-Allow-Origin: https://opensky-network.org`, i.e. not open to other origins | Terms page 403 to WebFetch (not verified). Search summaries say research/non-commercial; a commercial tier is only on a third-party comparison (flyitalyadsb.com, not authoritative) | D | maybe: proxy only, non-commercial, confirm terms |
| adsb.lol, https://api.adsb.lol/v2/lat/45.9/lon/25/dist/250 | 200 | JSON, readsb/ADSBx-v2 style, point+radius | No key now ("a key will eventually be required", repo https://github.com/adsblol/api via search). Header seen `x-ratelimit-limit: 500, 500;w=86400`. No `Access-Control-Allow-Origin` header seen in my probe | Historical dataset ODbL (via search of adsblol repos); API code BSD-3. No official page found stating the API's data licence or commercial use ("not specified"). WebFetch of the API root had no text | D | maybe: best open licence signal; ODbL claim only partly verified |
| adsb.fi, https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm} | 200 | JSON, max 250 NM | 1 request/s; no ACAO header seen | https://github.com/adsbfi/opendata: "adsb.fi open data is for personal, non-commercial use only."; "You may not license, sell, rent, or lease any part of the data" | D | no: non-commercial, no resale |
| airplanes.live, https://api.airplanes.live/v2/point/45.9/25/250 | 403 to curl; guide page 403 to WebFetch | JSON | 1 req/s (via search of https://airplanes.live/api-guide) | Non-commercial, no SLA (via search, not verified from the page) | D | no: non-commercial |
| Airport arrivals/departures (Otopeni LROP) | Search only | No official open feed found (Bucharest Airports). Only commercial: Flightradar24 (paid), Plane Finder, Aviation-Edge, FlightStats | paid | not read | D | no: no open source found |

Note: ADS-B coverage of Romania is good (receivers exist), but the licence is the limit, not the data.

## Ships
| Source | Link | Access | Limits | Terms | Group | Verdict |
|---|---|---|---|---|---|---|
| aisstream.io, wss://stream.aisstream.io/v0/stream | site 200 | websocket, API key | key creation disabled; 3 connections/account; no browser | "no SLA or uptime guarantee"; shutdown 2026-12-31 | D | no: shutting down |
| AISHub, https://www.aishub.net/api | 200 | HTTP API, XML/JSON/CSV | "Every station that shares its data gets an API key." 1 request per minute | Terms at aishub.net/terms not read; sharing-only membership (a receiver is needed) | D | no: requires running a receiver; redistribution terms unknown |
| MarineTraffic / VesselFinder | not fetched | paid APIs | | not read | D | no: paid |
| Danube / Black Sea | no live open feed found | Statistics only: Danube Commission yearly reports (https://www.danubecommission.org/dc/?p=1797), INS port/waterway traffic PDFs (insse.ro, quarterly "transportul portuar de marfuri pasageri") | | not read | A/C (national/year) | maybe: INS/CN APM Constanta totals are per port, not per UAT |

## Trains
| Source | Link | Data | Access | Terms | Group | Verdict |
|---|---|---|---|---|---|---|
| InfoFer, https://mersultrenurilor.infofer.ro | 302 to /ro-RO/ | timetable + delays in portal | web only; no API seen. https://www.infofer.ro footer links "Termeni de utilizare" PDF (not read); site says "Informatică Feroviară NU OPEREAZĂ TRENURI" | not read | D | no: no open API; scraping not advised |
| Rail timetable (XML), data.gov.ro org https://data.gov.ro/organization/sc-informatica-feroviara-sa (named in https://github.com/FlashWebIT/ROTI, seen 2026-12-04) | not opened directly | static annual timetables | XML | OGL-ROU-1.0 per Mobility Database entry below | B (stops) / A (service counts per UAT) | use |
| GTFS rail, https://jbb.ghsq.de/gtfs/ro-railway.gtfs.zip (Mobility Database https://mobilitydatabase.org/feeds/gtfs/mdb-3236) | not downloaded | GTFS: 2,103 routes, service Dec 14 2025 to Dec 12 2026, downloaded by MDB 2026-12-03 | zip, community conversion of Informatica Feroviara data | "OGL-ROU-1.0" (MDB page) | B/A | use (derived feed; also vasile/data.gov.ro-gtfs-exporter, WTFPL code) |
| cfr.webgis.ro | 200 | animation only | https://cfr.webgis.ro says it is "based on the official railway timetables" from data.gov.ro, converted with data.gov.ro-gtfs-exporter; (c) Vasile Cotovanu | code/licence not read | E | no: reference, not live (simulated) |
| Private operators (Regio Calatori, Astra, Softrans, Transferoviar) | not checked separately | They appear as agencies in the same GTFS (Transitland/MDB list Astra Trans Carpatic, CFR Calatori, CFM, Interregional) | | | | not verified individually |

## Freight and cargo
- CN APM Constanta port statistics: no downloadable monthly feed found. Figures only through press (ZF/Agerpres): 92.6 Mt (2023), 77.5 Mt (2024), 67 Mt (2025); INS Q1 2026 over 11.1 Mt (Economedia, via search). Group A at port level (not per UAT). Verdict: maybe (yearly INS/Eurostat table, cited).
- AFDJ: no dataset page found (press quotes only). Rail freight (CFR Marfa, private) and road freight: nothing open found. All "not verified".

## Road traffic
- CNAIR (https://www.cnadnr.ro, owner's list): bulletins and restrictions as text/web; no open API verified here. CESTRIN ArcGIS app: not examined by me. TomTom/HERE paid; Waze for Cities is a partnership (not contacted). Group D, verdict no (paid or manual).

## City public transport
| Source | Finding | Verdict |
|---|---|---|
| Tranzy.ai, https://www.tranzy.ai/opendata redirects 302 to https://apps.tranzy.ai/accounts ("tranzy.ai - Open Data Portal" only; account needed, so key required) | Cities per homepage via search: Cluj-Napoca, Iasi, Botosani, Chisinau; Oradea/Constanta onboarding. Terms, GTFS-RT, limits not verified | maybe: needs account (we may not create one); D |
| Bucharest (TPBI) https://maps.mo-bi.ro | Page title "Harta de Monitorizare in Timp Real a Transportului Public din Bucuresti"; says GTFS-realtime and open API (via search); links, licence, key not read | maybe: read the developer section; D |
| STB `info.stbsa.ro/rp/api` | Only on a community repo, unconfirmed. FlashWebIT converters archived 2023-06-11 | no |
| Cluj CTP | Static GTFS at external.gtfs.ro/cluj/CLUJ.zip (MDB mdb-2121, service to 2026-06-30, so likely expired). Live map since Feb 2023, no documented open feed | no for live; static maybe |

## Architecture
- **Static site, directly in the browser (live layer):** only sources that are CORS-open, keyless, with terms allowing it. Found none: OpenSky allows only its own origin, adsb.lol/adsb.fi send no ACAO header in my probe, aisstream forbids browsers. So every live layer needs a proxy.
- **Needs a proxy/backend (M2):** all ADS-B and AIS, Tranzy, mo-bi. The proxy holds keys, respects limits (OpenSky 400/day anonymous, adsb.fi 1 req/s, AISHub 1/min), caches 10-60 s and serves one shared snapshot.
- **Build-time (C, static):** rail GTFS (OGL-ROU-1.0): stations/stops per UAT, trains per day per UAT; port tonnage per year; Danube/Black Sea yearly stats. These fit the existing pipeline.
- **Legal limits:** adsb.fi non-commercial and no resale; OpenSky non-commercial (per summaries); AISHub members only; TomTom/HERE forbid storing. Do not store or redistribute live positions; show them as "live, not checked by Locatrix" with the provider's attribution. If Locatrix is non-commercial/public-interest, adsb.lol (ODbL: attribute, share-alike on derived databases) is the least risky ADS-B choice, but its API terms need confirming.

## Recommendations
1. **Rail GTFS as group A/B.** Download https://jbb.ghsq.de/gtfs/ro-railway.gtfs.zip (or the exporter's output), check licence on data.gov.ro, and count stops and daily departures per UAT via the stop coordinates. First step: fetch the zip into a scratch folder, read stops.txt and calendar.
2. **Live aircraft as a D layer through an M2 proxy** using adsb.lol (primary) with OpenSky as fallback, after reading adsb.lol terms. First step: an ADR for the live layer (proxy, cache, attribution), as the owner's note anticipates.
3. **Port/Danube yearly traffic (group A, national/port level)** from INS tables and Danube Commission reports. First step: find the INS TEMPO or PDF series for port cargo and cite it.
Drop: aisstream.io (shut down), AISHub, adsb.fi, airplanes.live (non-commercial).

## Not verified
OpenSky terms text (page 403); airplanes.live guide text (403, summaries only); adsb.lol API licence and CORS (no ACAO seen, but I probed one URL only); AISHub terms; Tranzy terms/API/GTFS-RT; mo-bi.ro endpoints and licence; STB API; CNAIR/CESTRIN services; InfoFer terms PDF; CN APM and AFDJ downloads; private rail operators individually; the MDB-listed rail GTFS file contents (not downloaded); data.gov.ro rail dataset page itself.
