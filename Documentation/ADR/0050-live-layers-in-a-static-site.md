# ADR-0050: Live layers in a static site

**Status:** Accepted (owner, 2026-12-17); proposed (2026-12-05); follows owner decision O15 ("browser-direct only; the rest waits for an M2 proxy;
no key in the browser").

## Decision
- **Allow-list rule:** a live source may be fetched by the browser only when CORS is open, no key is needed, the terms
  allow display without storage, and its licence is recorded like any source. Others wait for a proxy (ADR-0053).
- **A live layer is not a published value:** never colours places, never in ranks, files, CSVs or the place page, not
  redistributed. In God's Eye it is drawn by shape and ink, with a chip "Live · not checked by Locatrix", the source,
  licence link and "updated HH:MM (n s ago)"; states live → stale (3 × refresh without success) → failed, each
  announced once. Two feeds of the same thing (USGS, EMSC) are never merged.
- **Catalog:** `catalog.live[]` (`id`, `title`, `sourceIds`, `url` template, `bbox`, `refreshSeconds`, `kind`); the app
  fetches only URLs listed there. A URL may carry `{window}` or `{start}` (the window's start, UTC, minute; only with
  windows of known length).
- **Polling:** at the source's cadence, never faster; stops when the tab is hidden, after 10 minutes idle, and under
  `saveData`. Off by default; a scene never switches one on. History or the period player pauses live layers.
- **Accessibility:** live features are table rows; "Live summary" (key `L`) reads on request; no per-update
  announcements; a new event grows one ring once (none under reduced motion).
- **URL:** keeps which layers are on and the window (1 h / 24 h / 7 d), never fetched data.
