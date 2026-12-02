# Handoff (2026-12-02, second session)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/handoff.md and ai_docs/status.md. Nothing since commit 62b8043
> ("restructure") is committed; git is mine. Run `./build-test.sh` to confirm the tree is green, then continue
> with the next task in status.md.

## State

- All work is in the working tree, uncommitted. `./build-test.sh` passed: .NET 147, web 76, e2e 31 (1 skipped:
  needs the public basemap). Under heavy system load (Spotlight indexing, load average over 40) one e2e test
  timed out waiting for the map canvas and passed on rerun; it was not caused by the change.
- Done this session: God's Eye phase D groundwork, **ADR-0016** (vector tiles as PMTiles written in .NET).
  - `Locatrix.BusinessLogic/Tiles/` (`TileMath`, `MvtEncoder`, `VectorTiler`, `PmTilesWriter`), `Overlays/OverlayTiling`;
    `OverlayDraft.Tiles`, `OverlayFeature.DetailGeometry`, optional `OverlayInfo.tiles` (TS mirror in `interfaces/catalog.ts`).
  - Protected areas drawn from `overlays/ro-protected-areas/tiles.pmtiles` (zoom 0–11, 5.9 MB, ~90 s to build,
    byte-identical on rebuild); its GeoJSON is still published but not fetched by God's Eye.
  - Web: `pmtiles` npm (BSD-3; `fflate` MIT) as a MapLibre protocol; `featureLayerFailed` shows tile errors in the panel.
  - e2e static server answers Range requests (206); `ng serve` does too (checked with curl).
- Task 1 (INS reply) still waits on INS.

## Owner decisions needed (phase D)

- POIs: OpenStreetMap via Geofabrik (ODbL share-alike, own artifact) or Overture Places (CDLA-Permissive-2.0).
- Self-hosted basemap: needs the `pmtiles extract` CLI (Go, BSD-3) once, and a host for a file of hundreds of MB.
- Tile archives in git: fine at 5.9 MB; a layer over 10 MB is a build warning (git LFS or object storage later).
- The production host must answer Range requests with 206; check it when it is chosen.

## Owner decisions and preferences (keep)

- Never commit, push or add CI files; the owner does git and CI.
- Colours say better or worse against a cited reference (national value, EU limit), with icon + words.
- INS data is used unaltered with "Source: INS (www.insse.ro), TEMPO-Online"; commercial use allowed.
- A rule that exists only from 2030 is rated amber when exceeded, never red; one-year ozone counts are an
  indication, not the legal three-year check.

## Worth knowing

- Check an archive independently: scripts in the session scratchpad used the `pmtiles` JS reader and
  `@mapbox/vector-tile` (npm, BSD-3) to decode every tile. Running a downloaded `pmtiles` Go binary was refused
  by the permission classifier; the JS readers replace it.
- Playwright hover polls: `locator.textContent()` waits for the element; use `count()` first, and move the
  pointer between tries (no mousemove fires for an unchanged position).
- Next tiling candidate with no owner decision: UAT boundaries (1.9 MB gzipped GeoJSON); feature-state recolouring
  works on vector sources with `promoteId` and `sourceLayer`.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>`; EUR-Lex returns an empty 202 to fetchers.
- e2e fixtures read `src/UI/dist`: run `npm run build` before `npm run e2e`.
- `cat`/`ls` are aliased (bat/eza): use `command cat`. In zsh quote globs such as `--include='*.ts'`.
- Rebuild one artifact: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only <id>`.
