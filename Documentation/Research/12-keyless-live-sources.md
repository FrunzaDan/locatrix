# Research 12: keyless live sources for God's Eye (2026-12-07)

Research only, wave C (agent C5); no code, no pipeline. Question: which live sources beyond USGS can the browser fetch
directly under the ADR-0050 allow-list rule (CORS open, no key, terms allow display without storage, licence
recorded), and which need the M2 proxy (ADR-0053)?

Method. Every endpoint was fetched on **2026-12-07** with `curl -sI -H 'Origin: https://example.org' <url>` (and a body
fetch for shape and size). No personal data and no custom user agent were sent. Terms were read on the publishers' pages
(WebFetch) or found by web search; where a clause could not be read it is marked "not verified". CORS is the part that
can change without notice: re-probe before building. Locatrix is non-commercial for now (owner), so non-commercial-only
terms are acceptable if recorded.

## 1. Probe results

| Source | Endpoint probed | Status | `access-control-allow-origin` | Key | Cache header |
|---|---|---|---|---|---|
| Open-Meteo weather | `https://api.open-meteo.com/v1/forecast?latitude=44.43&longitude=26.10&current=temperature_2m,wind_speed_10m` | 200 | `*` | no | none; headers `X-RateLimit-Limit: 600`, window 60 s |
| Open-Meteo air quality | `https://air-quality-api.open-meteo.com/v1/air-quality?...&current=pm10,pm2_5,european_aqi` | 200 | `*` | no | same rate headers |
| EMSC (seismicportal FDSN) | `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=5&minlat=43.5&maxlat=48.3&minlon=20.2&maxlon=30&orderby=time` | 200 | `*` | no | `max-age=15` |
| CelesTrak GP | `https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json` | 200 | `*` | no | none seen |
| GDACS API | `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&fromdate=...&todate=...&alertlevel=green;orange;red&country=Romania` | 200 | `*` | no | none |
| GDACS RSS | `https://www.gdacs.org/xml/rss.xml` (460 kB) | 200 | **none** | no | `Last-Modified` |
| Copernicus EMS dashboard API | `https://rapidmapping.emergency.copernicus.eu/backend/dashboard-api/public-activations-info/?limit=3` | 200 | **none** (also none on an OPTIONS preflight) | no | none |
| Meteoalarm (ANM warnings) JSON | `https://feeds.meteoalarm.org/api/v1/warnings/feeds-romania` (107 kB, 16 alerts) | 200 | **none** | no | `max-age=0, private, must-revalidate` |
| Meteoalarm Atom | `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-romania` (77 kB) | 200 | **none** | no | same |
| ANM site | `https://www.meteoromania.ro/` | 200 | none; no machine feed found | no | `no-store` |
| INHGA site | `https://hidro.ro/` | 200 | none; no machine feed found | no | n/a |

## 2. Candidates

### 2.1 Open-Meteo: current weather and air quality at a point
- **What.** JSON `current` block at a lat/lon (nearest grid cell; the response echoes the grid point used: 44.4249,
  26.0669 for a 44.43, 26.10 request, elevation 83 m). Weather `current.interval` 900 s; air quality `interval` 3600 s
  (probe: Bucharest, 2026-12-07 21:00 UTC: PM10 50.1, PM2.5 44.6 µg/m³, EAQI 57, temperature -1.0 °C, wind 8.4 km/h).
  Covers the whole country (global models). Air quality is modelled (CAMS European forecast, about 11 km grid; the
  grid is not a measurement).
- **Terms.** `open-meteo.com/en/terms`: free API "for non-commercial use": private or non-profit sites or apps
  "without subscriptions or advertising", public research, educational content; "less than 10'000 API calls per day,
  5'000 per hour and 600 per minute", limits per IP address. Data under CC BY 4.0 (`open-meteo.com/en/licence`: "You
  must give appropriate credit, provide a link to the licence, and indicate if changes were made"; "include a link next
  to any location Open-Meteo data are displayed", example "Weather data by Open-Meteo.com"). Air quality: its docs ask
  for a clear attribution to the CAMS data provider as well as Open-Meteo (from a web search, not read on the docs page;
  verify). Upstream licences named: C3S (Copernicus licence), ECMWF and DWD (CC BY), NOAA. No clause on caching or
  storage found; the terms page speaks only of log retention (90 days).
- **Fit with ADR-0050.** CORS open, no key, display-only fits. Because the limit is per IP, each reader's browser counts
  alone (good for a static site; a shared proxy would pool readers and hit 600 per minute).
- **Shows.** A "weather and air at this point" row in the view summary or the area report for the map centre or a
  selected place: temperature, wind, precipitation, PM10, PM2.5, EAQI. Not a layer of many points (one call per point).
  Honesty label: "Live model value, not a measurement; Open-Meteo (CC BY 4.0), CAMS; not checked by Locatrix".
  It must not be coloured good/bad (colour rule) and must not sit beside measured station data as if the same kind.
- **Verdict.** Allowed browser-direct now, on demand only (one call when the reader asks for a point; never a grid
  poll). Effort: small (one adapter, one catalog entry, one source record `open-meteo` with `commercialUse:
  non-commercial`). The catalog `live[]` today describes feature feeds with a URL template and bbox (ADR-0050); a point
  query is a different shape, so it needs a small `kind: "point-query"` addition (owner decision).

### 2.2 EMSC earthquakes (FDSN event service)
- **What.** `https://www.seismicportal.eu/fdsnws/event/1/query` with `format=json` returns GeoJSON `FeatureCollection`
  (`id`, `properties.time`, `mag`, `magtype`, `depth`, `flynn_region`, `auth`, `lastupdate`; depth is the third
  coordinate, sign negative). Parameters used: `minlat/maxlat/minlon/maxlon`, `starttime`, `orderby=time`, `limit`
  (default and maximum 20000 per the docs). A 30-day query for the country box returned 12 events (6.5 kB). Updates:
  `max-age=15`; the first event of the probe was a ML 2.5 event in Vrancea region 2026-12-07.
- **Terms.** `seismicportal.eu/fdsn-wsevent.html`: "The data provided by this service is distributed under the
  Creative Commons Attribution 4.0 International (CC BY 4.0)." No rate limit stated (keep to 60 s as for USGS).
  Storage terms not stated; CC BY allows copies with credit. The linked terms and conditions were not read (not
  verified).
- **Fit.** CORS open, no key, display-only fits. It is the same kind as the USGS layer, so the adapter and layer chip
  exist (`shared/live/usgs-earthquakes.adapter.ts`); a second adapter parses a very similar GeoJSON (`properties.time`
  is an ISO string, not epoch ms; `depth` positive in properties). Value: EMSC lists small Romanian events (the Vrancea
  zone, ML 2 and above) that USGS rarely carries (USGS global feeds are usually complete only from about M4.5 outside
  the US; this is general knowledge, not measured here: measure by comparing the 30-day counts of both feeds before
  claiming it).
- **Shows.** A second live earthquake layer or one merged layer with a "source" column. Duplicates (same event in USGS
  and EMSC) must not be double counted: show both layers separately, or de-duplicate by time and distance and say so.
  Label: "Live · EMSC (CC BY 4.0) · not checked by Locatrix".
- **Built (2026-12-08, owner: "EMSC as a separate layer"):** `ro-emsc-earthquakes`, a second layer beside USGS
  (ADR-0050 amendment). Measured: 14 EMSC events vs 1 USGS event in the box over the 30 days before 2026-12-08. The
  terms page was read: CC BY 4.0, commercial use allowed, credit "EMSC-CSEM SeismicPortal". The owner skipped the
  other sources of this note for now.
- **Verdict.** Allowed browser-direct now. Effort: small (adapter and spec, `emsc` source record, catalog `live[]` entry
  with window as `starttime`; the ADR-0050 URL template uses a `{window}` token for USGS, so a time token is needed).

### 2.3 Copernicus EMS rapid mapping activations
- **What.** The Rapid Mapping dashboard backend (`.../backend/dashboard-api/public-activations-info/`) returns
  JSON: `count` (271 on the probe day), `results[]` with `code` (EMSR939), `countries[]`, `name`, `category`,
  `eventTime`, `activationTime`, `lastUpdate`, `centroid` (WKT point), `closed`, `gdacsId`, `n_aois`, `n_products`.
  Whether it supports a country filter was not verified (a `countries=Romania` query returned all 271 events, so the
  filter was ignored; filter client side or on the proxy). The endpoint is the website's own backend, not a documented
  public API (`public-activations/?code=` also works): it may change without notice. The old RSS URL is gone (404).
- **CORS.** None (no `access-control-allow-origin`, also none on a preflight). A browser cannot read it.
- **Terms.** `mapping.emergency.copernicus.eu/terms-and-conditions/`: users "are granted free access to the data of
  CEMS On-Demand Mapping" for reproduction, distribution, public communication and adaptation; the user "shall inform
  the recipients of the source of that data and information"; citation form "Copernicus Emergency Management Service
  (© European Union, year)". Commercial use not addressed; third-party information may carry other terms. No clause
  on API use or caching.
- **Shows.** A "Rapid mapping activations" layer: points (centroid), name, category, date, link to the activation page.
  Label: "Event activations requested by civil protection; not a damage assessment".
- **Verdict.** Needs a proxy (M2), or a pipeline step: because activations are slow (days), the pipeline could fetch
  the list at build time into an artifact (ADR-0049 style, "latest at build time, rebuilt daily") and avoid a proxy.
  That is a published, cited, checked value, not a live layer. Not allowed browser-direct. Effort: medium (module, source
  record, schema), small if left to a proxy later. For Romania the list may hold few or no events at a time; show
  "no activation in <window>" only if the filter is checked.

### 2.4 CelesTrak satellite elements and passes
- **What.** `https://celestrak.org/NORAD/elements/gp.php?GROUP=<group>&FORMAT=json` returns OMM JSON elements
  (`OBJECT_NAME`, `NORAD_CAT_ID`, `EPOCH`, `MEAN_MOTION`, `INCLINATION`...). Sizes measured: `stations` 7.6 kB,
  `visual` 65 kB, `active` 4.36 MB (JSON is about three times the CSV). GP data is refreshed "once every 2 hours".
  Passes are computed in the browser from the elements with SGP4.
- **Library.** `satellite.js` (npm): licence **MIT**, version 7.2.0, `npm view` unpacked size 686 kB (this is the
  package on disk, not the browser bundle; the bundle size must be measured before adoption). It would be a new npm
  package: ADR/owner decision (CLAUDE.md: check licence, done: MIT; the "no new package" rule of the wave means not now).
- **CORS.** `*`. No key.
- **Terms.** `celestrak.org/usage-policy.php` and `gp-data-formats.php`: "Only download data once per update";
  "CelesTrak only checks for new GP data once every 2 hours, so there is no need for you to check more often"; a limit
  on HTTP errors "of 50 in a 2-hour period" before an IP is blocked; "If you are using more than 100 MB/day you can
  expect that your IP address may end up in the firewall"; directory queries not more than once per hour; stop for 15
  minutes after a 500/503. "It is up to those organizations to figure out a way to set up a proxy to cache these
  queries" (said of large user bases). Licence and attribution are not stated on the pages read; the elements come from
  the US government 18th Space Defense Squadron (public) via CelesTrak (not verified). Commercial use not addressed.
  Browser storage of the small group (localStorage with the epoch) is what the policy asks for.
- **Fit.** Rules are per IP, so each browser fetches its own small group (`visual` 65 kB or `stations` 7.6 kB, never
  `active`). A bad request loop could get a reader's IP blocked: needs the fetch at most once per 2 h per browser,
  cached, and no retry on 403/404.
- **Shows.** A "satellites passing over the map centre in the next hour" list and a ground track line: computed in the
  browser; no person data. Label: "Computed in the browser from CelesTrak elements (epoch <date>) with satellite.js
  (SGP4); straight prediction, accuracy falls with the age of the epoch". A "live" sub-point that moves would need a
  second-by-second redraw (reduced motion: no animation).
- **Verdict.** Allowed browser-direct (conditional on a small group, a 2-hour cache and the new package). Effort:
  medium (adapter, pure SGP4 wrapper, tests, package decision, bundle measurement). Value for Romania is low (nothing
  country-specific): lowest priority.

### 2.5 GDACS (global disaster alerts), found as another candidate
- **What.** JSON API `.../gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&fromdate=&todate=
  &alertlevel=green;orange;red&country=Romania` returns GeoJSON events (`eventtype`, `eventid`, `name`, `alertlevel`,
  dates, `country`, `severitydata`). The probe (2026-06-01 to 2026-12-07, Romania) gave 14 kB and 9 events; one event
  lists a multi-country `country` string including Romania, so a country filter picks regional events too. Whether
  `country=ROU` works is unclear (it returned 204 No Content): use the name. Event types: earthquake, tropical
  cyclone, flood, volcano, drought, wildfire. Mostly European floods and earthquakes for Romania.
- **CORS.** The API sends `*`. The RSS (`rss.xml`) does not (use the API only).
- **Terms.** The terms page (`gdacs.org/About/termofuse.aspx`) speaks of disclaimers: earthquake, tsunami and cyclone
  alerts "are automatic, produced by algorithms and not reviewed by human experts"; "They should not be used for
  decision making without prior confirmation of their validity"; "no guarantee is provided as to the completeness or
  timeliness". The reuse licence was not read on that page; a web search reports the API quickstart asking to credit
  "Global Disaster Alert and Coordination System, GDACS", and the European Commission reuse policy (CC BY 4.0). Not
  verified at the source (read the March 2025 terms PDF before building). No rate limit found; it sets a session cookie.
- **Fit.** CORS open, no key; terms need a recorded read. Duplicates the EMSC/USGS earthquakes (do not add EQ type
  when 2.2 exists) and Copernicus activations (carries `gdacsId`).
- **Shows.** Event points with alert level as text and ink (not rating colours). Label: "Alerts compiled by GDACS
  (automatic); not checked by Locatrix".
- **Verdict.** Allowed browser-direct after the terms are recorded; effort small to medium. Lower value than 2.6.

### 2.6 ANM warnings via Meteoalarm (the warnings that matter most for Romania)
- **What.** `feeds.meteoalarm.org/api/v1/warnings/feeds-romania` returns CAP alerts as JSON (`sender` ANM, `status`,
  `info[].area[].areaDesc` with NUTS3 `geocode` (RO211 ...), `severity`, `onset`, `expires`, `awareness_level`
  (yellow, orange, red) and `awareness_type`, Romanian and English text). 16 alerts on the probe day (107 kB; the
  first two are expired warnings of 2026-12-03/04, so the client must filter on `expires`). An Atom variant with
  `cap:` elements exists. The areas are counties (NUTS3), which Locatrix can join to its county geography by code; no
  hard-coded country needed beyond the catalog entry.
- **CORS.** None on either feed; `cache-control: max-age=0, private`. Not readable by a browser (ADR-0050 already
  recorded that ANM sends no CORS header).
- **Terms.** Meteoalarm's terms-of-use page could not be read (the 420 kB page was not parsed to its terms section;
  not verified). Meteoalarm's page lists "Redistributors" and feeds, no key or registration for the feeds was
  seen. ANM's own terms not found. Therefore: licence unrecorded.
- **Verdict.** Needs a proxy (M2) or a daily/hourly pipeline snapshot. ANM warnings are issued a few times a day, so a
  pipeline step "latest at build time" is not live enough; a proxy with a 5 min cache is. Terms must be read and
  recorded first. This is the highest-value live source for Romania: put it first in the proxy list. Effort: medium
  (proxy, CAP parser, county join, expiry handling, warning colours following the rule "colours say better or worse":
  awareness levels are an official scale, ink in text and shape).

### 2.7 INHGA hydrology and ANM stations (other)
- No machine-readable keyless feed was found on `hidro.ro` or `meteoromania.ro` (HTML sites, no CORS header on the
  pages; `meteoromania.ro` serves a WordPress REST root that reflects any origin, but it holds site content, not
  data). ANAR/INHGA data are already pipeline overlays (rivers, dams, lakes). Verdict: not allowed now (nothing to
  fetch); the owner could ask INHGA for a feed (the memory note "never ask publishers" is a standing rule, so no).

## 3. Cross-cutting

- **A live layer is not a published value** (ADR-0050): no colouring, no ranks, no files, no redistribution; the chip
  "Live · not checked by Locatrix" with source, licence link, "updated HH:MM". A point query (2.1) fits the area report
  but its numbers must say "model" or "computed in the browser from <source>".
- **Counts.** The wave C area report can count live events inside a drawn area only from events already loaded in the
  browser (USGS, EMSC adapters), said so ("from the last 30 days loaded"); a layer not loaded is "not loaded".
- **Rate limits are per IP**, which suits browser-direct fetches (each reader has their own allowance) and works against
  a shared proxy; a proxy must cache per source terms (CelesTrak 2 h; Meteoalarm minutes).
- **Source records.** Each new source needs a `*.source.json` like `usgs-comcat.source.json` (id, publisher, licence id
  and url, `commercialUse`, attribution). Open-Meteo is `non-commercial`-limited (terms), the others CC BY 4.0 or
  not yet verified.
- **Privacy.** No source gets a user identifier. One caveat: every browser-direct fetch reveals the reader's IP to the
  third party (as with USGS and map tiles); the privacy note should say so for each new host.
- **Not verified in this note.** The Open-Meteo air-quality attribution wording on its docs page, the EMSC terms and
  conditions page, the GDACS terms PDF, the Meteoalarm and ANM terms, the Copernicus dashboard API's stability and
  country filter, the CelesTrak data licence. CORS headers were verified on 2026-12-07 only.

## 4. Ranked recommendation

| Rank | Source | Verdict | Effort | Why |
|---|---|---|---|---|
| 1 | EMSC earthquakes | allowed browser-direct now | small | Same kind as the USGS layer, CC BY 4.0, open CORS, adds small Romanian events (to be measured against USGS) |
| 2 | Open-Meteo weather and air at a point | allowed browser-direct now, on demand | small | One call per asked point; model value, non-commercial terms and CAMS credit to record; needs a point-query kind in the catalog |
| 3 | ANM warnings (Meteoalarm) | needs a proxy (M2) | medium | Most useful for Romania, county level; no CORS; terms unread |
| 4 | GDACS events | allowed after terms recorded | small to medium | Open CORS; automatic alerts, overlaps 1 and 5 |
| 5 | Copernicus EMS activations | needs a proxy, or a daily pipeline snapshot | medium | No CORS; undocumented backend; slow data suits the pipeline |
| 6 | CelesTrak passes | allowed with caveats (2 h cache, small group, new MIT package) | medium | Little country value; package decision and bundle size to measure |
| - | INHGA / ANM stations | not possible now | - | No feed |

## 5. Open questions for the owner
1. Add EMSC as a second earthquake layer now (separate layers, or merged with de-duplication)?
2. Allow `satellite.js` (MIT, new package) for pass computation, or skip satellites?
3. Is a point-query live kind (Open-Meteo) acceptable in `catalog.live[]`, and may a click on the map trigger one call
   per point (on demand only)?
4. ANM warnings: wait for M2, or build a pipeline snapshot refreshed more often than the daily build as a stop-gap
   (it would be a published, cited value, not live)?
5. The Meteoalarm, GDACS and EMSC terms need a full read before any of them is recorded as a source (a short job for
   the next wave).
