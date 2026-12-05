# ADR-0052: Webcam discovery and health check (design only)

**Status:** Proposed (2026-12-05, wave 16 (`Documentation/Roadmap/history.md`)); design only, nothing published this wave.
Research 07 ADR 5 (`live-webcams.md`, `gods-eye-design.md` §3). Owner question 13 of the plan, taken at the
recommendation.

## Context
- Webcams would show what a place looks like now, but most image feeds need a key (Windy), forbid storage, or answer
  without CORS; a broken or moved cam is common. Locatrix is non-commercial for now (O12) and has no proxy (O15).

## Decision
- This wave builds **no webcam layer**. One agent writes a discovery report (`Documentation/Research/09-webcams.md`):
  candidate operators in Romania, for each the terms quoted with the date read, whether an image URL is stable, CORS,
  key, refresh, and whether display without storage is allowed.
- The design it must test: build-time discovery and a health check (the image answers, is recent, is an image), a
  browser re-check before showing, only working cams published, thumbnails only after a click, the operator credited
  and linked; a cam that fails is removed silently from the map but counted in the layer's state text.
- A webcam layer is built only after the owner decides the terms questions the report lists and after ADR-0053.

## Consequences
- No code and no published data this wave; the report lists owner questions with recommendations.

## Implementation
- 2026-12-05, wave 16 agent W: `Documentation/Research/09-webcams.md`. No candidate passes the ADR-0050 allow-list
  (Windy needs a key, its URLs expire in minutes and its terms forbid redistributing API content; no road, city, resort
  or Salvamont operator publishes a usable feed; aggregators state no terms). A layer waits for ADR-0053's proxy and the
  owner's reading of Windy's agreement; the report lists six owner questions.
