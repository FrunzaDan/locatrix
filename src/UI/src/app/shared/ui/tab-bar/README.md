# Tab bar and swipe between tabs

`lx-tab-bar` (UX wave 4, `phone`; ADR-0078 and ADR-0079): the one tab bar of the pages with tabs named in the
address, the place page and the dataset page (it replaced `features/place/tab-bar/` and its copy in
`features/datasets/dataset-detail/tab-bar/`). Generic: it knows no page, tab id or category. Messages: area `uiPhone`.

## API

- `tab-bar.ts`: `TabBarTab` (`id`, `label`, `icon?`), `tabParams(tabs, id, param, clear)` (the first tab is the
  default and named by no parameter; `clear` parameters set to null), `stepTab` (previous or next tab), `keyTarget`.
- `lx-tab-bar` inputs: `tabs`, `active` (id), `label` (accessible name), `panelId` (`aria-controls`), `param`
  (default `tab`), `clear` (the place page drops `twins`), `testId` (`data-testid` of the list: `place-tabs`,
  `dataset-tabs`; unit and e2e tests find the links as `[data-testid="place-tabs"] a[data-tab="<id>"]`).
- `tab-swipe.ts`: `swipeBetweenTabs({ panels, tabs, active, param?, clear? })`, called in an injection context (the
  pages' `followTabChanges`, `place-tab-effects.ts` and `dataset-tab-effects.ts`); `swipeStep` and `swipeBlocked` are
  pure.

## How it works

- Links, not buttons: each tab is a link to `?tab=<id>` (`queryParamsHandling: 'merge'`), so a tab can be bookmarked,
  shared, opened in a new tab and reached with Back. The current one has `aria-current="page"`; a marker (an
  `aria-hidden` list item) slides under it with a spring; the row scrolls sideways and keeps the current tab in the
  middle (at once on the first draw, smoothly after, at once under reduced motion). ← → (round the ends), Home, End
  move the focus among the links.
- Phone (≤ 600 px): a compact sticky strip from edge to edge, fading at both edges, snapping a flicked tab to the
  middle, with an arrow link to the previous and next tab at its ends ("Previous tab: Economy"; none past an end).
  Chosen over a bottom bar (prev · current · next): every tab stays one tap away and visible, the strip is the same
  links as on a wide screen (no second control to keep in step), and nothing covers the page's foot or the browser's
  own bottom bar. Touch screens (`pointer: coarse`): every link at least 44 px tall. The select below 720 px is gone.
- Swipe: a touch pointer (`pointerType` touch, primary) moving at least 56 px sideways, within about 27° of horizontal
  (|dy| ≤ |dx| / 2) and in at most 800 ms opens the next tab (finger to the left) or the previous one; nothing past
  the ends. The page's `followTabChanges` then sets `--lx-tab-dir`, so the panel slides in from that side (no slide
  under reduced motion). The panels get `touch-action: pan-y pinch-zoom` (vertical scrolling and zoom stay the
  browser's). Never taken: a gesture starting on a map (`.maplibregl-map`, `canvas`), a field, a slider, anything in
  `[data-no-swipe]` or in a box that scrolls sideways (wide tables, the phone rows of tiles and cards); a swipe from
  within 24 px of a screen edge (the browser's Back and Forward); a swipe while text is selected; a mouse or pen.
- Print: hidden.
