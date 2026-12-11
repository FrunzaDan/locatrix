# ADR-0050: Live layers in a static site

**Status:** Proposed (2026-12-05, wave 16); follows owner decision O15 of 2026-12-04 ("USGS earthquakes
browser-direct only; the rest waits for an M2 proxy; no key in the browser"). Research 07 ADR 1.

## Context
- Every value Locatrix shows is published by the pipeline, cited and checked. A live feed is someone else's signal,
  fetched by the reader's browser. Locatrix is a static site (ADR-0001) and cannot keep a key secret.
- Probed (Research 07): USGS earthquake GeoJSON feeds send `Access-Control-Allow-Origin: *`, `max-age=60`, need no
  key and are public domain. ANM warnings send no CORS header; aircraft, transit and webcam feeds need a key, a proxy
  or forbid storage.

## Decision
- **Allow-list rule:** a live source may be fetched by the browser only when CORS is open, no key is needed, the terms
  allow display without storage, and its licence is recorded like any source. Others wait for a proxy (ADR-0053).
- **A live layer is not a published value:** never colours places, never in ranks, files, CSVs or the place page, not
  redistributed. In God's Eye it is drawn by shape and ink, with a chip "Live · not checked by Locatrix", the source,
  licence link and "updated HH:MM (n s ago)"; states live → stale (3 × refresh without success) → failed, each
  announced once.
- **Catalog:** `catalog.live[]` (`id`, `title`, `sourceIds`, `url` template, `bbox`, `refreshSeconds`, `kind`); the app
  fetches only URLs listed there.
- **Polling:** at the source's cadence (USGS 60 s), never faster; stops when the tab is hidden, after 10 minutes idle,
  and under `saveData`. Off by default; a scene never switches one on.
- **Time:** God's Eye "History | Now"; History or the period player pauses live layers.
- **Accessibility:** live features are table rows; "Live summary" (key `L`) reads on request; no per-update
  announcements; a new event grows one ring once (none under reduced motion).
- **URL:** keeps which layers are on and the window (1 h / 24 h / 7 d), never fetched data.

## Consequences
- The first live layer (USGS `all_{window}.geojson`, the country's box + 1°) needs no backend and no new source.
- e2e stubs the feed; a performance case measures the layer.

## Amendment (2026-12-08, owner): EMSC as a second layer and a start-time token
- `ro-emsc-earthquakes` (feed `emsc-fdsn-geojson`, 60 s, hour/day/week, the USGS box) beside `ro-usgs-earthquakes`,
  never merged. Source `emsc-seismicportal`: CC BY 4.0, commercial use allowed, terms read 2026-12-08; CORS `*`, no
  key. Over the 30 days before 2026-12-08 the box held 14 EMSC events and 1 USGS event (Research 12 §2.2).
- A URL may carry `{start}` instead of `{window}`: the browser fills in the window's start (UTC, minute) per request;
  allowed only with windows of known length. Open-Meteo, satellite passes, ANM warnings, Copernicus EMS: not now.
