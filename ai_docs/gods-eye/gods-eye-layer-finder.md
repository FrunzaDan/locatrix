# God's Eye: the layer finder (ADR-0117)

Read when: you change searching and switching layers.
Last verified: 2026-12-25, 1c49b69d

## What it is

At the top of "Overlays" (`features/gods-eye/finder/`): a search over every switchable layer, the layers switched on lately,
and ready-made sets. It has no layer state of its own: it uses `GodsEyeOverlays`, `GodsEyeLiveLayers`, `TimetableClock` and
`GodsEyeTransit`.

## Keys and pieces

- A layer's key: an overlay id, `live:<id>`, `scheduled:trains`, `scheduled:transit`.
- `layer-search.ts`: `matchRank` of `command/command-match.ts` over title, legend kinds, words (`map-gaps` view's
  `<id>/words`, the command box's words for trains and live), category, description. A typo never in a description.
- `layer-sets.ts`: what pressing a set switches. `recent-layers.ts`: `locatrix.recentLayers`, 12 kept, 5 shown.
- `layer-shortcuts.service.ts` (root): the recent list and what each set switched on (memory only).
- A recent row switched there stays in place until the panel is opened again. The timetable layers' "Scheduled, not live"
  is a note, not a searched category.
- While a search is typed the page hides the overlay, train, transit and live switches (`finder.searching()`).

## Rule for a new switch

A switch the reader turns calls `LayerShortcuts.switched(key, on)` next to the service call. Code that switches a layer for a
link, scene, story or card does not.

## Sets (content)

`Countries/<CC>/Content/views/layer-sets.json`: figures with `label`, `icon`, `texts.about`, and `layers`, `scheduled`,
`live`. The build checks the ids (`Products/Content`). RO: Getting there, Health care, Going to school, Water and floods,
On the road, Earthquakes.
