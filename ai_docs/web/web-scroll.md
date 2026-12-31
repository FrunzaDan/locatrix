# Web: where the page is scrolled to (ADR-0099)

Read when: a click moves the page, or Back returns to the wrong place.
Last verified: 2026-12-25, 1c49b69d

## What it is

Every view keeps its state in the address, so most clicks are navigations. Only going to another page moves the reader:
a link to its top. Back and Forward, also inside one page, return to where they were.

## Key files / paths (`src/UI/src/app/`)

- `shell/page-scroll.service.ts`: `PageScrollService`, `OPENS_PAGE`. `shell/fragment-scroll.service.ts`: reveals a
  `#fragment` after it (the shell injects the two in that order).
- `shared/ui/tab-bar/tab-start.ts`: `stickyBottom(panels)`, `bringStartIntoView(element, top)`, `SCROLL_TOP`.
- `features/place/hold-in-view.ts`: the same hold for `?twins`. `shared/ui/lost-focus.ts`: `focusIfLost` after a change
  that removes the pressed button (Compare, Find); it never moves the page.

## How it works

- A link to another path → the top. The same path with another query or fragment → the page stays.
- `info: OPENS_PAGE` (sidebar links, search palette, "g" keys) → the top, even for the page already shown.
- Back or Forward, to another path or inside one (a tab, a jump to a section) → where the reader left it (kept per history entry, in memory: after a reload Back
  opens the top; the 100 left last, `LEFT_KEPT`, and a replaced entry's is dropped at once). It scrolls once the page is tall enough and again while its height changes, for `RESTORE_WAIT_MS`
  (5 s), until the reader's first wheel, touch, key, press or scroll; a page that stays shorter stays at its top. An
  address's `#fragment` is then not revealed (`returnedBy`); it is after a link, a reload or a direct visit.
- `shell/page-title-strategy.ts` goes by the same rule: a change of query keeps the name a page gave its browser tab.
- A tab changed below its start: place and dataset pages bring the panels to just under the top bar and the tab bar
  (measured: the tabs wrap); Analytics brings its tab group into view (`showViewFromItsStart`).
- A choice whose result stands above the reader goes up to it with `bringStartIntoView`, and only up: a closed list of Analytics
  examples to its summary, a row of Clusters' list to the controls, a place's "show on the map" to the map.
- Scroll targets stop under the bars: `lx-tab-bar` publishes its measured bottom plus 16 px as `--lx-scroll-top` on the
  element around it (its page); targets use `scroll-margin-top: var(--lx-scroll-top, 72px)`. Never a fixed 120 px.
- A `#fragment` target is held until the page has not grown for 10 s, or the reader scrolls, taps or types.

## "On this page" (ADR-0119)

- `shared/ui/on-this-page/`: `lx-on-this-page` lists every `h2[id]` and `[data-page-section][id]` shown inside `within` (else the
  element around it), read again 200 ms after the page changes; nothing for under 3. A heading's `.count` badge is left out.
- On place, dataset, category pages, the dashboard and About. A heading's id there is a public address: keep it.

## Gotchas

- Jump to an exact place only with `jump()` (`shared/ui/jump.ts`): a smooth scroll still running adds its next step after a plain
  `behavior: 'instant'`, hundreds of px on a slow device. It checks the next 4 frames. Code that then starts a smooth scroll of its
  own calls `endJump()` first, or it is undone. The site's first page goes to its top without the check: nothing glides yet.
- `scrollPositionRestoration` must stay `'disabled'`: `'top'` scrolls on every query change, `'enabled'` once, before the
  page has loaded what makes it tall.
- The router emits `Scroll` only in a bootstrapped app, not in `RouterTestingHarness`: a unit test must emit it itself,
  or "the page stays" passes without testing anything. Real clicks: `e2e/scroll-position.spec.ts`.
- Test where an element stands in the window, not `scrollY`: Explore opens a chart above its table when a place is
  chosen, and the browser scrolls by its height to hold the row still.
