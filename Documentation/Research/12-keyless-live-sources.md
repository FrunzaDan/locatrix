# Research 12: live sources for God's Eye (2026-12-04/07)

Which live sources can the browser fetch directly under the ADR-0050 allow-list (CORS open, no key, terms allow
display without storage, licence recorded), and which need the M2 proxy (ADR-0053)? Endpoints probed on
**2026-12-07** with `curl -sI -H 'Origin: https://example.org' <url>`; terms read on the publishers' pages or, where
marked, only through search. CORS can change without notice: re-probe before building. Locatrix is non-commercial for
now, so non-commercial terms are acceptable if recorded. Built so far: USGS and EMSC earthquakes (`catalog.live`).

## 1. Probe results

| Source | Endpoint probed | Status | `access-control-allow-origin` | Key | Cache header |
|---|---|---|---|---|---|
| Open-Meteo weather | `https://api.open-meteo.com/v1/forecast?latitude=44.43&longitude=26.10&current=temperature_2m,wind_speed_10m` | 200 | `*` | no | none; `X-RateLimit-Limit: 600`, window 60 s |
| Open-Meteo air quality | `https://air-quality-api.open-meteo.com/v1/air-quality?...&current=pm10,pm2_5,european_aqi` | 200 | `*` | no | same rate headers |
| EMSC (seismicportal FDSN) | `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=5&minlat=43.5&maxlat=48.3&minlon=20.2&maxlon=30&orderby=time` | 200 | `*` | no | `max-age=15` |
| CelesTrak GP | `https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json` | 200 | `*` | no | none seen |
| GDACS API | `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&fromdate=...&todate=...&alertlevel=green;orange;red&country=Romania` | 200 | `*` | no | none |
| GDACS RSS | `https://www.gdacs.org/xml/rss.xml` (460 kB) | 200 | **none** | no | `Last-Modified` |
| Copernicus EMS dashboard API | `https://rapidmapping.emergency.copernicus.eu/backend/dashboard-api/public-activations-info/?limit=3` | 200 | **none** (also on preflight) | no | none |
| Meteoalarm (ANM warnings) JSON | `https://feeds.meteoalarm.org/api/v1/warnings/feeds-romania` (107 kB, 16 alerts) | 200 | **none** | no | `max-age=0, private, must-revalidate` |
| Meteoalarm Atom | `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-romania` (77 kB) | 200 | **none** | no | same |
| ANM site | `https://www.meteoromania.ro/` | 200 | none; no machine feed | no | `no-store` |
| INHGA site | `https://hidro.ro/` | 200 | none; no machine feed | no | n/a |

## 2. Keyless candidates

### 2.1 Open-Meteo: current weather and air quality at a point
- JSON `current` block at the nearest grid cell (weather every 900 s, air every 3600 s; air quality is modelled: CAMS
  European forecast, ~11 km grid).
- Terms (`open-meteo.com/en/terms`): free API "for non-commercial use" (private or non-profit, "without subscriptions or
  advertising"); "less than 10'000 API calls per day, 5'000 per hour and 600 per minute", per IP. Data CC BY 4.0
  (`open-meteo.com/en/licence`: credit, licence link, "include a link next to any location Open-Meteo data are
  displayed", e.g. "Weather data by Open-Meteo.com"). Air quality also asks for CAMS credit (search only, verify). No
  caching clause found.
- Verdict: allowed browser-direct, on demand only (one call per asked point), labelled "model value, not a
  measurement", never coloured better/worse. Needs a `point-query` live kind (owner decision). Not built.

### 2.2 EMSC earthquakes (FDSN event service)
- `https://www.seismicportal.eu/fdsnws/event/1/query` with `format=json` returns a GeoJSON `FeatureCollection` (`id`,
  `properties.time` as an ISO string, `mag`, `magtype`, `depth` positive in properties, `flynn_region`, `auth`,
  `lastupdate`; depth is the third coordinate, negative). Parameters: `minlat/maxlat/minlon/maxlon`, `starttime`,
  `orderby=time`, `limit` (default and maximum 20000). A 30-day query for the country box returned 12 events (6.5 kB);
  `max-age=15`.
- Terms (`seismicportal.eu/fdsn-wsevent.html`): "The data provided by this service is distributed under the Creative
  Commons Attribution 4.0 International (CC BY 4.0)." No rate limit stated (poll no faster than 60 s, as for USGS).
  Commercial use allowed; credit "EMSC-CSEM SeismicPortal".
- **Built 2026-12-08** (owner: "EMSC as a separate layer"): `ro-emsc-earthquakes` beside USGS (ADR-0050 amendment),
  never merged, so events in both feeds are not double counted. Measured: 14 EMSC events vs 1 USGS event in the box
  over the 30 days before 2026-12-08 (EMSC carries the small Vrancea events).

### 2.3 GDACS events
- The JSON API sends `*` (the RSS does not). GeoJSON events (`eventtype`, `alertlevel`, dates, `country`,
  `severitydata`); 2026-06-01 to 2026-12-07 for Romania: 9 events, some multi-country. `country=ROU` returned 204: use
  the name.
- Terms page (`gdacs.org/About/termofuse.aspx`): alerts "are automatic, produced by algorithms and not reviewed by human
  experts"; "no guarantee … as to the completeness or timeliness". Reuse licence not read (search: credit "Global
  Disaster Alert and Coordination System, GDACS", EC reuse policy CC BY 4.0). Verdict: browser-direct after the terms
  are recorded; overlaps the earthquake layers.

### 2.4 CelesTrak satellite elements
- OMM JSON per group (`stations` 7.6 kB, `visual` 65 kB, `active` 4.36 MB), refreshed every 2 hours; CORS `*`.
- Usage policy (`celestrak.org/usage-policy.php`): "Only download data once per update"; more than 50 HTTP errors in 2
  hours or over 100 MB a day gets an IP firewalled. Licence not stated. Passes need `satellite.js` (MIT, a new
  package). Verdict: possible with a 2-hour browser cache and a small group; low value for Romania.

## 3. Sources that need a proxy (M2) or a pipeline snapshot
- **ANM warnings via Meteoalarm** (highest value for Romania): CAP alerts as JSON with NUTS 3 `geocode` (joins to
  counties), `severity`, `onset`, `expires` (filter expired ones), `awareness_level`. No CORS; Meteoalarm and ANM terms
  not read. Needs a proxy with a short cache.
- **Copernicus EMS rapid mapping**: the dashboard backend (undocumented, may change) returns activations (`code`,
  `countries`, `category`, `eventTime`, `centroid` WKT, `gdacsId`); the country filter is ignored. No CORS. Terms
  (`mapping.emergency.copernicus.eu/terms-and-conditions/`): free access for reproduction, distribution and adaptation;
  cite "Copernicus Emergency Management Service (© European Union, year)". Slow data: a build-time snapshot fits.
- **Bucharest GTFS-RT (TPBI)**: `https://gtfs.tpbi.ro/api/gtfs-rt/{vehiclePositions,tripUpdates,serviceAlerts}`, HTTP 200
  without a key (2026-12-05), no CORS header; no licence stated (tpbi.ro: "Users will use the information provided on
  the site at their own risk"). A tripUpdates body of exactly 32,000 bytes may be truncated: check.
- **Aircraft** (2026-12-04): OpenSky REST allows only its own origin; anonymous 400 credits a day; API docs: "for
  research and non-commerical purposes". adsb.lol: no key yet ("a key will eventually be required"),
  `x-ratelimit-limit: 500;w=86400`, no CORS header; historical data ODbL, API code BSD-3, API data licence not stated.
  adsb.fi: 1 request/s, no CORS; "for personal, non-commercial use only"; "You may not license, sell, rent, or lease any
  part of the data". airplanes.live: 403; non-commercial per search.
- **Ships**: aisstream.io shuts down on 2026-12-31 and refuses browsers; AISHub gives keys only to members running a
  receiver, 1 request a minute, and "passing on the raw data to others, for free or for money, is not allowed";
  MarineTraffic and VesselFinder are paid.
- **Trains, roads**: no official live train feed (InfoFer has delays only in its portal); road traffic only from paid
  TomTom/HERE (storage forbidden); CNAIR bulletins are text.
- **City transit**: Tranzy.ai (Cluj, Iași, Botoșani …) needs an account.
- **Webcams**: see [09-webcams.md](09-webcams.md).

Live layers are never published values (ADR-0050): no colouring, no ranks, no files; the chip "Live · not checked by
Locatrix" with source, licence and time. Every browser-direct fetch shows the reader's IP to the third party; the
privacy note must name each host.

**Not verified:** the Open-Meteo CAMS attribution wording, the EMSC terms-and-conditions page, the GDACS terms PDF,
Meteoalarm and ANM terms, the CelesTrak data licence, the OpenSky and airplanes.live terms pages (403).
