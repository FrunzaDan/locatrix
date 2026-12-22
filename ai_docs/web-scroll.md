# Web: where the page is scrolled to (ADR-0099)

## What it is

Every view keeps its state in the address, so most clicks are navigations. Only going to another page moves the reader:
a link to its top, Back and Forward to where they were on it.

## Key files / paths (`src/UI/src/app/`)

- `shell/page-scroll.service.ts`: `PageScrollService`, `OPENS_PAGE`. `shell/fragment-scroll.service.ts`: reveals a
  `#fragment` after it (the shell injects the two in that order).
- `shared/ui/tab-bar/tab-start.ts`: `stickyBottom(panels)`, `bringStartIntoView(element, top)`, `SCROLL_TOP`.
- `features/place/hold-in-view.ts`: the same hold for `?twins`. `shared/ui/lost-focus.ts`: `focusIfLost` after a change
  that removes the pressed button (Compare, Find); it never moves the page.

## How it works

- A link to another path → the top. The same path with another query or fragment → the page stays.
- `info: OPENS_PAGE` (sidebar links, search palette, "g" keys) → the top, even for the page already shown.
- Back or Forward to another path → where the reader left it (kept per history entry, in memory: after a reload Back
  opens the top). It scrolls once the page is tall enough and again while its height changes, for `RESTORE_WAIT_MS`
  (5 s), until the reader's first wheel, touch, key, press or scroll; a page that stays shorter stays at its top. An
  address with a `#fragment` goes to that element instead. Back within one path (a tab, a filter) → stays.
- `shell/page-title-strategy.ts` goes by the same rule: a change of query keeps the name a page gave its browser tab.
- A tab changed below its start: place and dataset pages bring the panels to just under the top bar and the tab bar
  (measured: the tabs wrap); Analytics brings its tab group into view (`showViewFromItsStart`).
- Scroll targets stop under the bars: `lx-tab-bar` publishes its measured bottom plus 16 px as `--lx-scroll-top` on the
  element around it (its page); targets use `scroll-margin-top: var(--lx-scroll-top, 72px)`. Never a fixed 120 px.
- A `#fragment` target is held until the page has not grown for 10 s, or the reader scrolls, taps or types.

## Gotchas

- `scrollPositionRestoration` must stay `'disabled'`: `'top'` scrolls on every query change, `'enabled'` once, before the
  page has loaded what makes it tall.
- The router emits `Scroll` only in a bootstrapped app, not in `RouterTestingHarness`: a unit test must emit it itself,
  or "the page stays" passes without testing anything. Real clicks: `e2e/scroll-position.spec.ts`.
- Test where an element stands in the window, not `scrollY`: Explore opens a chart above its table when a place is
  chosen, and the browser scrolls by its height to hold the row still.
