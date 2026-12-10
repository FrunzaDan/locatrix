# ADR-0079: UX waves 3–5 — joined-up pages (dataset Overview, category pages, previews, palette, motion)

- Status: Proposed (owner asked for ideas 1–10 on 2026-12-09: "do 1-10, split them in waves as you think is best")
- Date: 2026-12-09
- Builds on: ADR-0056 (UX wave), ADR-0078 (place page tabs and Overview)

## Context

ADR-0078 gave the place page tabs and an Overview of published values. The rest of the app does not yet join up
that way: a dataset page is one long scroll, a category has no page of its own, a place name in a table says nothing
until it is opened, search finds places and datasets but not indicators or tabs, and pages change without carrying
anything across. The owner picked ten ideas; this ADR records how they are built.

## Decision

Three waves, each split by owned folders (the plan is summarised in `Documentation/Roadmap/history.md`, open choices in the roadmap as O22):

- **UX wave 3** (new pages and shared parts):
  1. Dataset page with tabs (`?tab=`, as ADR-0078) and an Overview first: a map of the latest period, how the values
     spread, the top and bottom places, coverage by level and period. An old `#indicator-<id>` link opens the tab
     that holds it.
  2. Category pages, `/categories/<id>` (`categoryLink`): small maps of the category's key values on one scale each
     (`shared/map/small-multiples/`, drawn as SVG from a level's GeoJSON boundaries, no MapLibre per map), its
     datasets, and the links found between it and other categories. Dashboard categories and Overview cards link here.
  4. Place previews: hovering or focusing a place link shows a small card (name, level, parent, a locator, then key
     values and the fingerprint from the place file, loaded after a short delay and cached). Pointer devices only.
  10. Search as a command palette (⌘K / Ctrl+K and the search box): places, datasets, indicators, categories, pages
      and the current page's tabs, with previews and recent items.
- **UX wave 4** (the place page and dashboard): 3. a county's municipalities as small maps (Around tab);
  5. compare two places side by side (`?vs=<id>`); 7. time on the Overview map (play through periods);
  8. phone polish (swipe between tabs, bottom tab bar, stacked cards); 9. "My places" on the dashboard (pins kept in
  the browser only, a dot when a pinned place's data changed since the last visit, from `changelog.json`).
- **UX wave 5**: 6. shared-element page transitions (the View Transitions API through Angular's
  `withViewTransitions`, named elements: titles, maps, cards), once every page above exists. Reduced motion: none.

Rules carried from earlier ADRs: values are published values, picked or counted, never computed into new figures;
colours say better or worse only where a direction is cited; sensitive and categorical values get no rank or colour
of judgement; no hard-coded country, level or dataset id; every new UI text is translated; keyboard use and axe pass.

## Alternatives

- One wave with ten agents: the place page and dashboard would have five agents in the same files.
- MapLibre for each small map: one WebGL context per map; browsers cap them (about 16) and memory is 8 GB here.
- Previews from a new per-place summary artifact: a contract change for something the place files already hold.

## Consequences

- New route and page (`features/category/`), new shared parts (`shared/map/small-multiples/`, `shared/place-preview/`).
- The global search grows into a palette; its recent items stay in the browser.
- Waves are gated with `./build-test.sh --skip-e2e` (owner's standing choice); the e2e specs of changed pages are
  updated by the agents but run by the owner before a release.
