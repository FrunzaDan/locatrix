# Tab bar and swipe between tabs (ADR-0078, ADR-0079)

`lx-tab-bar`: the one tab bar of pages whose tab is named in the address (place page, dataset page). Generic: it
knows no page, tab id or category. Messages: area `uiPhone`.

## API

- `tab-bar.ts`: `TabBarTab` (`id`, `label`, `icon?`); `tabParams(tabs, id, param, clear)` (the first tab is the
  default and has no parameter; `clear` params are set to null), `stepTab`, `keyTarget`.
- Inputs: `tabs`, `active`, `label`, `panelId` (`aria-controls`), `param` (default `tab`), `clear` (the place page
  drops `twins`), `testId` (`place-tabs`, `dataset-tabs`; tests find links as
  `[data-testid="place-tabs"] a[data-tab="<id>"]`).
- `tab-swipe.ts`: `swipeBetweenTabs({ panels, tabs, active, param?, clear? })`, called in an injection context
  (`place-tab-effects.ts`, `dataset-tab-effects.ts`); `swipeStep` and `swipeBlocked` are pure.

## Rules

- Tabs are links, not buttons (`?tab=<id>`, `queryParamsHandling: 'merge'`), so a tab can be bookmarked, shared and
  reached with Back. The current one has `aria-current="page"`.
- Phone (≤ 600 px): a sticky edge-to-edge strip with previous/next arrow links. Chosen over a bottom bar: every tab
  stays one tap away, it is the same links as on a wide screen, and nothing covers the browser's bottom bar.
  Touch screens: every link at least 44 px tall.
- Swipe: a primary touch pointer moving ≥ 56 px sideways, |dy| ≤ |dx| / 2, within 800 ms. Never taken: a gesture
  starting on a map or canvas, a field, a slider, `[data-no-swipe]`, a box that scrolls sideways; within 24 px of a
  screen edge (the browser's Back/Forward); while text is selected; a mouse or pen. Panels get
  `touch-action: pan-y pinch-zoom`.
- Print: hidden.
