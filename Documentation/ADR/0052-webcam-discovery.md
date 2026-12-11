# ADR-0052: Webcam discovery and health check (design only)

**Status:** Proposed (2026-12-05, wave 16); design only, nothing published. Research 07 ADR 5.

## Context
- Webcams would show a place now, but most feeds need a key (Windy), forbid storage or lack CORS, and cams break or
  move often. Locatrix is non-commercial for now (O12) and has no proxy (O15).

## Decision
- No webcam layer until the owner decides the terms questions and a proxy exists (ADR-0053).
- Design to test then: build-time discovery and health check (answers, recent, is an image), a browser re-check
  before showing, only working cams published, thumbnails only after a click, operator credited and linked; a failing
  cam is hidden but counted in the layer's state text.

## Consequences
- Discovery report: `Documentation/Research/09-webcams.md` (wave 16). No candidate passes the ADR-0050 allow-list:
  Windy needs a key, its URLs expire in minutes and its terms forbid redistributing API content; no road, city,
  resort or Salvamont operator publishes a usable feed; aggregators state no terms. The report lists six owner
  questions.
