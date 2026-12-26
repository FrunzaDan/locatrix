# ADR-0099: The page moves only when another page opens

**Status:** Proposed (2026-12-22, from the UI bug hunt); amended 2026-12-23 at the owner's word and 2026-12-26 (see the end). Amends nothing; ADR-0008 (state in the address) made it needed.

## Context
Every view keeps its state in the address, so a filter, a tab, a selected row or a period is a router navigation. The
router's `scrollPositionRestoration: 'top'` scrolls to the top on each of them: choosing a row in Explore's table, a chip
in Datasets or a tab of a place threw the reader back to the top of the page.

## Decision
- `shell/page-scroll.service.ts` scrolls to the top when the **path** changes, never for a change of query or fragment.
- A link that opens a page afresh, even the one shown (sidebar, search palette, the "g" keys), passes
  `info: OPENS_PAGE` and starts at the top.
- Back and Forward to another page return to where the reader was on it, once the page is tall enough (up to 5 s), until
  the reader moves it themselves. ~~An address with a `#fragment` goes to that element.~~ (amended below)
- The browser tab's title follows the same rule: a change of query or fragment keeps the name the page gave it
  (`shell/page-title-strategy.ts`).
- The router's own restoration is `'disabled'`; the feature stays only for its `Scroll` events.
- A tab read far down is brought to its own start, just under the bars, not to the top of the page
  (`shared/ui/tab-bar/tab-start.ts`; the bars are measured, as the tabs wrap to several rows).

## Consequences
- A new in-page link needs nothing. A new link in the shell that opens a page needs `OPENS_PAGE`.
- Positions are kept in memory: after a reload, Back opens the page at its top.
- When content opens above the reader's place, the browser's scroll anchoring holds the place still; a browser without
  it lets the page shift by that content's height.

## Amendment (2026-12-23): Back undoes a jump inside a page
- Back and Forward inside one path (a tab, a jump to a section) also return to where the reader was. Before, Back after a
  jump changed the address and left the reader where the jump had taken them.
- A remembered place wins over the address's `#fragment`: the element is revealed only when there is nothing to return to (a
  link, a reload, an address opened directly).
- A filter still never moves the page. Where one adds a step to the history, Back also returns to where it was changed.

## Amendment (2026-12-26): a choice whose result stands above the reader
- Choosing an example in Analytics closes its list, and a row of Clusters' list changes the charts above it. The page then goes
  up to the list's summary, or to the tab's controls, when that is above the window; it never goes down.
- Every other change of query still leaves the page where it is.
