# ADR-0019: Self-hosted basemap, configurable host

**Status:** Accepted (owner, 2026-12-02: self-host, host movable by configuration; production host: next to the app).
Fixes risk R-06 (OpenFreeMap has no SLA); supersedes the basemap line of ADR-0006.

## Context
OpenFreeMap's public styles have no SLA. Protomaps publishes a daily OSM planet build as one PMTiles archive (tiles are
an ODbL Produced Work; copy to your own storage). A Romania box to zoom 15 is ~1.26 GB (Research/05 §9.2). The `pmtiles
extract` Go binary is outside .NET (ADR-0002).

## Decision
- `Locatrix.Cli basemap`: our own extract in .NET (`Tiles/PmTilesReader`, `PmTilesWriter`) reads the latest build
  (`build-metadata.protomaps.dev/builds.json`) by HTTP Range, region from the country pack, zoom 0–15; from zoom 10 only
  tiles within 25 km of the country outline (896 MB instead of 1,265 MB). Resumable; read back before it replaces the
  old archive; `manifest.json` records build, ETag, box, zooms, size and SHA-256. Output `data/basemap/` (git-ignored).
- Fonts (Noto Sans glyphs, SIL OFL) and v4 sprites (MIT) from `protomaps/basemaps-assets` at a pinned commit.
- Web: `AppConfig.basemaps[]` lists sources in order (`pmtiles` then a `style` URL); `BasemapService` uses the first that
  answers, else boundaries only. Style from `@protomaps/basemaps` (BSD-3 code, CC0 design). Credits: "Protomaps ·
  © OpenStreetMap contributors", plus "landcover ESA WorldCover (CC BY 4.0)" when drawn. OpenFreeMap stays a fallback.
- Locally `run.sh` serves it (`basemap-server.mjs`, port 4211), proxied at `/basemap`.

## Hosting (any host)
- Must answer `Range: bytes=a-b` with 206 and `Content-Range`; serve `.pmtiles`/`.pbf` without re-compression; send
  an `ETag` that changes when the file is replaced. Another origin also needs CORS (`Allow-Headers: Range`,
  `Expose-Headers: Content-Range, Content-Length, ETag`); then set `baseUrl` in the environment.
- Content types: `application/vnd.pmtiles`, `application/x-protobuf`, `application/json`, `image/png`.

## Production: next to the app
Copy `data/basemap/` to `<app root>/basemap/` (same origin, no CORS). Check once with
`curl -r 0-6 <host>/basemap/basemap.pmtiles` (expect 206 and `PMTiles`). Refresh weekly (owner): rerun the command,
copy under a temporary name and rename into place. Labels follow the build's language (ADR-0026).

## Consequences
+ No run-time dependency on a free service; a host change is one config value.
− A ~0.9 GB artifact hosted outside git; `@protomaps/basemaps` adds ~41 kB to the lazy map chunk.
