# God's Eye (`lx-gods-eye-page`)

The full-screen map page and its dossier (`ai_docs/gods-eye/gods-eye.md`). Each concern is a feature-local service
(`gods-eye-<name>.service.ts`) in the page's `providers`; children inject them.

## Rules

- A service depends only on services listed before it in `providers` (no cycles). The page binds its inputs
  (`GodsEyeLink.bind`) and map (`GodsEyeCamera.bind`) first thing in its constructor.
- The page's effects are created in its constructor and call one service method each, so their order is the page's.
- Specs: one per concern; shared setup in `testing/gods-eye-page.ts` and `testing/gods-eye-overlay-data.ts`.

## Layers known to be incomplete (content view `map-gaps`)

`Countries/<CC>/Content/views/map-gaps.json` says which map layers lack places (ADR-0102, ADR-0104). Keys it is read by
(`command/map-gaps.ts`, `core/stores/country-content.ts`):

- `texts.<overlay id>`: what is missing and why. With it, "nearest" says "On the map, …; there may be a nearer one", and
  "nearest" and "count" show the text as a note. A layer without a text is answered as before.
- `figures` with `id` = overlay id: `refs` are another source's counts of the same kind of place, `texts.missing` says
  that they count one there. Asked from a locality where they count some and the layer has none (its features carry the
  locality's id in `uat`), "nearest" gives no distance, only the counts.
- `texts.<name in the file>` ("Unnamed pharmacy"): the words shown for features without a name of their own. The
  downloaded file keeps the published name.
