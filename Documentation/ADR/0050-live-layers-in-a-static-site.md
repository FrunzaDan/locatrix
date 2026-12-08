# ADR-0050: Live layers in a static site

**Status:** Proposed (2026-12-05, wave 16 (`Documentation/Roadmap/history.md`)); follows the owner's decision O15 of
2026-12-04 ("USGS earthquakes browser-direct only; the rest waits for an M2 proxy; no key in the browser"). Research 07
ADR 1 (`gods-eye-design.md` §1, §4–6; `live-transport.md`; `live-webcams.md`).

## Context
- Every value Locatrix shows today is published by the pipeline, cited and checked. A live feed (earthquakes now,
  warnings, positions) is someone else's signal, fetched by the reader's browser and not checked by Locatrix.
- Locatrix is a static site (ADR-0001: pipeline + static artifacts, API later): no server of its own, no key that can
  be kept secret.
- Probed (Research 07): the USGS earthquake GeoJSON feeds send `Access-Control-Allow-Origin: *` and `max-age=60`, need
  no key, and are public domain. ANM warnings send no CORS header; aircraft, transit and webcam feeds need a key, a
  proxy or terms that forbid storage.

## Decision
- **The allow-list rule.** A live source may be fetched by the browser only when all hold: CORS open, no key, terms
  allow display without storage, and its licence is recorded like any source (`SourceRegistry`'s `SourceInfo` with its `Licence`). Every other
  live source waits for a proxy (M2, ADR-0053 proposal). USGS earthquakes are the first and, today, the only one.
- **A live layer is not a published value.** It never colours places, never enters ranks, files, CSVs or the place
  page; it is not redistributed. It is a kind of its own in God's Eye ("D Live"): shape and ink, not rating colours;
  a chip "Live · not checked by Locatrix" with the source, its licence link and "updated HH:MM (n s ago)"; states
  live → stale → failed, each announced once.
- **Catalog.** The country pack (ADR-0032) lists live layers in `catalog.live[]` (`id`, `title`, `sourceIds`, `url` template,
  `bbox`, `refreshSeconds`, `kind`), validated by the schema; the web app reads only URLs listed there (no URL from a
  query string).
- **Polling and battery.** Poll at the source's cadence (USGS 60 s), never faster; stop when the tab is hidden, after
  10 minutes without interaction ("Live paused, resume"), and when `saveData` is set (button, no auto-start). Every
  live layer is off by default; a scene never switches one on without the chip showing.
- **Time.** God's Eye gets a "History | Now" switch: Now sets the fill to its latest period, labelled "latest
  published: <period>", and starts the live layers; History or the period player pauses them, with a note.
- **Accessibility.** Live features are rows in the table view; a "Live summary" button (map key `L`) reads one
  summary on request; the polite live region never reads each update; a new event grows one ring once (≤ 1 s, none
  under reduced motion); age is carried by opacity and text.
- **URL.** The URL keeps which live layers are on and the window (1 h / 24 h / 7 d), never fetched data.

## Consequences
- The first live layer needs no backend and no new source (USGS is already registered for the yearly overlay).
- e2e tests stub the feed (no network in tests); a performance case measures the live layer's bytes and requests.
- Aircraft, ANM warnings, webcams and transit stay out until a proxy exists and the owner decides on their terms.

## Implementation (2026-12-05, wave 16 agent N)
- `RomaniaPack` lists the USGS feed `all_{window}.geojson` (hour, day, week; 60 s; credited to `usgs-comcat`); box =
  the country's box + 1°. `utils/live-*`, `services/live-layer.service.ts`, `components/gods-eye-live/*`.
- States: stale after 3 × refresh without success; failed when the first attempt fails or after 10 × refresh with the
  last attempt failed (this ADR names the states, not the rule).
- e2e `live.spec.ts` with a stubbed feed (no network); performance case `gods-eye-live`.

## Amendment (2026-12-08): EMSC as a second layer and a start-time token
- Owner: "EMSC as a separate layer, skip the rest for now" (Research note 12 §2.2). `ro-emsc-earthquakes` (feed
  `emsc-fdsn-geojson`, drawn as `points`; 60 s; hour, day, week; the USGS box) beside `ro-usgs-earthquakes`, never
  merged: one earthquake can show in both, each with its own chip and credit. Source `emsc-seismicportal` (CC BY 4.0,
  commercial use allowed, terms read 2026-12-08; CORS `*`, no key). Over the 30 days before 2026-12-08 the box held 14
  EMSC events and 1 USGS event.
- A URL may carry `{start}` instead of `{window}`: the browser fills in the window's start (UTC, to the minute) at each
  request; the URL with `{start}` unfilled stays the feed's key. The pipeline keeps it only with windows of a known
  length (hour, day, week, month). Still only the catalog's https template is fetched.
- Open-Meteo, satellite passes, ANM warnings and Copernicus EMS: not now (owner).
