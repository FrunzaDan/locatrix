# ADR-0043: God's Eye scenes as country content

**Status:** Accepted (owner, 2026-12-04, "accept the ADRs as proposed"; wave 13 (`Documentation/Roadmap/history.md`); Research 07 ADR 10, scenes part; the
webcam discovery part waits for wave 16).

## Context
- Research 07 `gods-eye-design.md` §2: a **scene** is a stored God's Eye view (fill, compare, overlays, period, value
  view, camera) plus a question, what to look for and the caveats. It asks and points, never states a result. Scenes
  1 (Water's edge), 2 (How far to care), 3 (The register and the map) and 10 (Air we breathe), and 4 with the fill
  only, need no new data.
- No hard-coded country in the web app: scene ids name Romanian datasets, so they cannot live in app code. The
  correlation templates live in `environments/correlation-templates.ts` with `$localize`, checked only by e2e.

## Options
1. A list of URL strings in `environments/`. Rejected: ties content to the URL syntax and is only checked by e2e.
2. **A `scenes.json` per country pack, validated by the pipeline and published in the catalog.** Chosen.
3. Scenes in a separate artifact. Rejected for now: a dozen scenes are a few KB.

## Decision
- `Countries/<CC>/scenes.json` (JSON Schema, strict): per scene an id, title, question, look-for text and caveats
  (English and Romanian inline, as in spec files), and a **structured view**: level, fill
  `{datasetId, indicatorId, period?}`, optional compare indicator, overlays and how they are coloured (`measures`:
  `{overlayId, property}`, one per overlay; owner, 2026-12-04), value view (`values`, `from`), camera
  (a place id or a bbox), and an optional `scatter` (x, y, periods, level) for "Open as a scatter" in Analytics.
- The pipeline checks every id against the catalog being written (dataset, indicator, overlay, place, period). A
  scene with a bad id is left out of the catalog and reported as an `error` issue naming it; never published broken.
- Published as `catalog.scenes[]` (`SceneInfo`), texts through the catalog's translation table (ADR-0029).
- **App:** a "Scenes" section at the top of God's Eye's layer panel (cards), opening one sets the URL from the
  structured view; a banner "Scene: <title> · question · Leave scene" stays until the reader changes a layer; the
  caveats and both periods are shown; "Open as a scatter" opens Analytics → Correlation. The URL stores `scene=<id>`
  only while unchanged. Scenes never switch on a live layer (ADR for live layers, wave 16).

## Consequences
- Adding a scene is a content edit checked by every build. Webcams and live scenes come with their own ADR.

## Amendment (2026-12-05, UX wave; owner: "the leave scenes do indeed not work")
- "Leave scene" no longer keeps the scene's layers (that read as a button that does nothing): it goes back to the map
  as it was before the first scene opened from the page (layers through the link, camera flown back). A scene that came
  with the link leaves to the page's defaults and the whole country. Changing a layer still leaves the scene and keeps
  the reader's map.
