# Tab bar and swipe between tabs (ADR-0078, ADR-0079)

`lx-tab-bar`: the one tab bar of pages whose tab is named in the address (place page, dataset page). Generic: it
knows no page, tab id or category. Messages: area `uiPhone`.

- Tabs are links, not buttons (`?tab=<id>`), so a tab can be bookmarked, shared and reached with Back. The first tab
  is the default and has no parameter.
- Tests find links as `[data-testid="place-tabs"] a[data-tab="<id>"]`.
- `tab-swipe.ts`: `swipeBetweenTabs`. Never taken: a gesture starting on a map or canvas, a field, a slider,
  `[data-no-swipe]`, a box that scrolls sideways, a screen edge, a mouse or pen.
