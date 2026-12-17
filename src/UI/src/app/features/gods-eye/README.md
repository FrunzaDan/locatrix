# God's Eye (`lx-gods-eye-page`)

The full-screen map page and its dossier (`ai_docs/gods-eye.md`). Each concern is a feature-local service
(`gods-eye-<name>.service.ts`) in the page's `providers`; children inject them.

## Rules

- A service depends only on services listed before it in `providers` (no cycles). The page binds its inputs
  (`GodsEyeLink.bind`) and map (`GodsEyeCamera.bind`) first thing in its constructor.
- The page's effects are created in its constructor and call one service method each, so their order is the page's.
- Specs: one per concern; shared setup in `testing/gods-eye-page.ts` and `testing/gods-eye-overlay-data.ts`.
