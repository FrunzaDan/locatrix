# ADR-0019: Self-hosted basemap, configurable host

**Status:** Accepted (owner decision 2026-12-02: self-host, served from localhost for now, host movable by configuration).
Production host decided 2026-12-02: **next to the app** (option (a) below); labels in English until the app's Romanian
localisation lands, then they follow the app's language.
Fixes risk R-06 (OpenFreeMap has no SLA); supersedes the basemap line of ADR-0006.

## Context
The maps drew OpenFreeMap's public styles. They have no SLA and the docs of every free tile service warn that apps may
be cut off. Protomaps publishes a daily OpenStreetMap planet build as one PMTiles archive (140 GB, zoom 0–15; tiles are
an ODbL Produced Work; hotlinking is discouraged, copy to your own storage). Research/05 §9.2 measured a Romania box at
1,264 MB to zoom 15, the zoom the Detailed view needs for 3D buildings. The owner may later move the files to object
storage + CDN or a server of their own, and that must not need a code change.

## Options
1. `pmtiles extract` (Go CLI, BSD-3). The reference tool, but a native binary outside .NET (ADR-0002), and running a
   downloaded binary was refused on this machine.
2. **Our own extract in .NET**, reusing `Tiles/` (Hilbert ids, the v3 writer): read the planet's header and only the
   directories that hold the wanted tiles with HTTP Range requests, copy the compressed tiles unchanged in a few large
   requests.
3. Keep OpenFreeMap. No cost, no SLA (R-06 stays open).

## Decision
Option 2, with OpenFreeMap kept as the fallback.
- `Locatrix.Cli basemap` (BusinessLogic `Basemap/`, `Tiles/PmTilesReader`, `PmTilesWriter.WriteHead`; DataAccess
  `Remote/HttpRemoteFiles`): latest build from `build-metadata.protomaps.dev/builds.json` (tiles 4.x, matching
  `@protomaps/basemaps` 5.x), the region from a pipeline-side setting (`BasemapRegions`: Romania box 20.2,43.6,29.8,48.3),
  zoom 0–15. From zoom 10 only tiles within 25 km of the country's published outline are kept: 896 MB instead of
  1,265 MB (−29 %), neighbours still visible around the border. Tiles keep the source's bytes and metadata;
  contents are deduplicated and stored in first-use order (clustered). The run is resumable (`.part` + state file,
  same plan only), the result is read back (every directory entry, every tile decompresses to MVT) before it replaces
  the old archive, and `manifest.json` records source build, ETag, box, clip, zooms, tile counts, size and SHA-256.
  Measured 2026-12-02: 46 s for the archive, 22 s for the assets.
- Fonts (Noto Sans PBF glyphs, SIL OFL, kept with `OFL.txt`) and the v4 sprites (MIT, from tangrams/icons, licence
  kept) from `protomaps/basemaps-assets` at a pinned commit, in the same folder (13 MB).
- Output `data/basemap/` (git-ignored), never under `src/UI/public`, so no build copies it.
- Web app: `AppConfig.basemaps[]` lists, per option, sources in order: `{kind:'pmtiles', baseUrl, archive?, flavor,
  buildings3d?, labelLanguage?}` then `{kind:'style', url}`. `BasemapService` checks each source once per session
  (archive header by Range, then sprite and one glyph range; a style URL by loading it) and uses the first that
  answers; none → boundaries only. A missing archive costs one failed request. The style is built from
  `@protomaps/basemaps` 5.7.2 (BSD-3 code, CC0 design): Light = `white` flavor, Detailed = `light` flavor with POIs and
  `fill-extrusion` buildings from zoom 14 (`height`/`min_height`; buildings without a height stay flat, none invented).
  Credits on the map: "Protomaps · © OpenStreetMap contributors", plus "landcover ESA WorldCover (CC BY 4.0)" when
  the flavor draws landcover. Our styled map is not called Protomaps.
- Localhost: `run.sh` starts `src/UI/scripts/basemap-server.mjs` (port 4211) on `data/basemap`; `ng serve` proxies
  `/basemap` to it (`proxy.conf.mjs`). Production config uses the relative `basemap/`, i.e. next to the app.

## Hosting the basemap (any host)
- **Must**: answer single `Range: bytes=a-b` requests with **206** and `Content-Range`; serve `.pmtiles` and `.pbf`
  **without re-compression** (no gzip/brotli on the fly: tiles are already gzip); an `ETag` that changes when the file
  is replaced (the reader checks it between requests).
- **Another origin** (CDN, bucket): CORS `Access-Control-Allow-Origin` for the app's origin, `Access-Control-Allow-Headers:
  Range` (preflight), `Access-Control-Expose-Headers: Content-Range, Content-Length, ETag`. Then set `baseUrl` to the
  absolute folder URL in `environment.ts`; nothing else changes.
- **Caching**: the archive is replaced in place when rebuilt, so either revalidate (`max-age=0, must-revalidate`, as the
  local server does) or publish under a dated name (`archive: 'ro-20261202.pmtiles'`) with a long `max-age, immutable`.
- **Content types**: `application/vnd.pmtiles`, `application/x-protobuf` (glyphs), `application/json`, `image/png`.
- Options: (a) the same static host as the app (simplest; must allow a ~0.9 GB file and Range); (b) object storage +
  CDN (S3/R2/GCS/Azure Blob: Range native; CORS on the bucket; egress is the cost: a street-level session reads a few MB,
  the country view < 1 MB; R2 has no egress fee); (c) a VPS with nginx/Caddy (Range native; disable gzip for these types).
- Trade-offs: file size ~0.9 GB per refresh; update cadence is a choice (OSM changes daily, monthly is plenty here;
  the build list keeps only a week of daily builds plus one per version, so a run pins the build it used in the
  manifest); egress grows with users and with zoom 15 traffic.

## Production: next to the app (owner, 2026-12-02)
- The app's configuration already points at the relative `basemap/`, so no code or config change: the deployment
  copies `data/basemap/` (archive, `fonts/`, `sprites/`, `manifest.json`) to `<app root>/basemap/` on the same host,
  outside the Angular build (it is never in `dist`). Same origin, so no CORS.
- The web server must meet the "Must" list above for `/basemap/`: 206 for Range, no on-the-fly compression of
  `.pmtiles`/`.pbf`, an ETag, and a file-size limit above ~0.9 GB. Check it once after the first deployment with
  `curl -r 0-6 <host>/basemap/basemap.pmtiles` (expect `206` and `PMTiles`).
- Refresh **weekly** (owner, 2026-12-02): rerun `Locatrix.Cli basemap` and copy the folder again. Protomaps keeps a
  week of daily builds, so a weekly run always finds a current one; `manifest.json` records which build was used.
  Copy the new archive under a temporary name and rename it into place, so readers never see a half-written file.

## Label language
- English (`labelLanguage` unset → `'en'`) for now. When the app gets its Romanian localisation (i18n), the label
  language should follow the active locale (`ro` → `labelLanguage: 'ro'`) instead of a fixed config value; the
  archive already carries the names in both languages, so no new extract is needed.
- Done 2026-12-03 (ADR-0026): `BasemapService` labels in the build's language (`LOCALE_ID`); `labelLanguage` only pins
  one. The app reads the folder as `../basemap/`: `<app root>/basemap/`, shared by `/en/` and `/ro/`.

## Consequences
+ No dependency on a free service at run time; OpenFreeMap remains only a fallback, and boundaries-only last.
+ Host change = one config value; CI and e2e (no archive) take the fallback path without errors.
− A ~0.9 GB artifact to produce and host outside git; the manifest makes each copy traceable.
− `@protomaps/basemaps` adds ~41 kB (raw) to the lazy map chunk. The v4 sprite lacks a few icons the 5.7.2 style asks
  for (`townhall`): MapLibre logs a warning, the POI is drawn without an icon.
