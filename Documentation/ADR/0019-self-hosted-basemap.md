# ADR-0019: Self-hosted basemap, configurable host

**Status:** Accepted (owner, 2026-12-02: self-host, host movable by configuration; production host: next to the app)

## Decision
- `Locatrix.Cli basemap` extracts the country (region from the country pack) from the latest Protomaps planet build in
  .NET (HTTP Range), into `data/basemap/` (git-ignored) with a `manifest.json`. Fonts and sprites from
  `protomaps/basemaps-assets` at a pinned commit.
- Web: `AppConfig.basemaps[]` lists sources in order; the first that answers is used, else boundaries only. Credits:
  "Protomaps · © OpenStreetMap contributors".

## Hosting (any host)
- Answer `Range: bytes=a-b` with 206 and `Content-Range`; serve `.pmtiles`/`.pbf` without re-compression; send an
  `ETag` that changes when the file is replaced. Another origin also needs CORS (`Allow-Headers: Range`,
  `Expose-Headers: Content-Range, Content-Length, ETag`); then set `baseUrl` in the environment.
- Content types: `application/vnd.pmtiles`, `application/x-protobuf`, `application/json`, `image/png`.
- Production: copy `data/basemap/` to `<app root>/basemap/` (same origin, no CORS). Check with
  `curl -r 0-6 <host>/basemap/basemap.pmtiles` (expect 206 and `PMTiles`). Refresh weekly: rerun the command, copy
  under a temporary name and rename into place.
