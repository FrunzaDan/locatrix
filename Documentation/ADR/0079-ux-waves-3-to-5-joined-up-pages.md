# ADR-0079: UX waves 3–5 — joined-up pages (dataset Overview, category pages, previews, palette, motion)

**Status:** Proposed (2026-12-09; owner: "do 1-10, split them in waves as you think is best"). Builds on ADR-0056 and
ADR-0078.

## Context
After the place page's tabs (ADR-0078), the rest of the app did not join up: a dataset page was one long scroll, a
category had no page, a place name said nothing until opened, search did not find indicators or tabs.

## Decision
Ten ideas in three waves (open choices in the roadmap as O22):
- **UX wave 3:**
  1. Dataset page with tabs (`?tab=`) and an Overview first: a map of the latest period, the spread, top and bottom
     places, coverage. An old `#indicator-<id>` link opens the tab that holds it.
  2. Category pages `/categories/<id>` (`categoryLink`): small maps of key values (`shared/map/small-multiples/`, SVG
     from a level's GeoJSON, not one MapLibre per map: browsers cap WebGL contexts at about 16), datasets, and links
     found with other categories.
  4. Place previews: hovering or focusing a place link shows a card (name, level, parent, locator, key values and the
     fingerprint from the place file, loaded after a short delay, cached). Pointer devices only. No new per-place
     summary artifact.
  10. Search as a command palette (⌘K / Ctrl+K): places, datasets, indicators, categories, pages and the current
      page's tabs, with previews and recent items.
- **UX wave 4:** 3. a county's municipalities as small maps (Around tab); 5. two places side by side (`?vs=<id>`);
  7. time on the Overview map; 8. phone polish (swipe tabs, bottom tab bar, stacked cards); 9. "My places" on the
  dashboard (pins in the browser only, a dot when a pinned place's data changed, from `changelog.json`).
- **UX wave 5:** 6. shared-element page transitions (View Transitions API via Angular's `withViewTransitions`); none
  under reduced motion.

Rules carried over: published values, picked or counted, never new figures; colours say better or worse only where a
direction is cited; sensitive and categorical values get no rank or judgement colour; no hard-coded country, level or
dataset id; every new text translated; keyboard use and axe pass.

## Consequences
- New route `features/category/`, new shared parts (`shared/map/small-multiples/`, `shared/place-preview/`).
- Waves are gated with `./build-test.sh --skip-e2e`; agents update e2e specs, the owner runs them before a release.
