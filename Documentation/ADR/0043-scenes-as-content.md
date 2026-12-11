# ADR-0043: God's Eye scenes as country content

**Status:** Accepted (owner, 2026-12-04; wave 13; Research 07 ADR 10, scenes part; webcams are ADR-0052).

## Context
- A **scene** (Research 07, note removed 2026-12-11) is a stored God's Eye view plus a question, what to look for and
  caveats. It asks and points, never states a result.
- Scene ids name Romanian datasets, so they cannot live in app code (no hard-coded country). URL strings in
  `environments/` were rejected: tied to URL syntax and checked only by e2e.

## Decision
- `Countries/<CC>/scenes.json` (strict schema): per scene an id, title, question, look-for text and caveats (en/ro),
  and a structured view: level, fill `{datasetId, indicatorId, period?}`, optional compare indicator, overlays with
  `measures` (`{overlayId, property}`), value view, camera (place id or bbox), optional `scatter` for Analytics.
- The pipeline checks every id against the catalog being written; a scene with a bad id is left out and reported as
  an `error` issue, never published broken.
- Published as `catalog.scenes[]` (`SceneInfo`), texts through the catalog's translation table (ADR-0029).
- **App:** a "Scenes" section at the top of God's Eye's layer panel; opening one sets the URL from the view; a banner
  with the question and "Leave scene" stays until the reader changes a layer; caveats and periods shown; the URL
  keeps `scene=<id>` only while unchanged. A scene never switches on a live layer.

## Consequences
- Adding a scene is a content edit checked by every build.

## Amendment (2026-12-05, UX wave; owner)
- "Leave scene" restores the map as it was before the first scene opened (layers and camera); a scene that came with
  the link leaves to the page defaults and the whole country. Changing a layer still leaves the scene and keeps the
  reader's map.
