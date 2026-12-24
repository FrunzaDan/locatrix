# ADR 0119: "On this page": the sections of a long page

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0078 (tabs of the place page), ADR-0099 as amended (Back inside a page), ADR-0118 (links that keep the figure)

## Context

A county's Overview is about 12 screens long on a desktop and 25 on a phone. Its sections had addresses, but nothing showed
them: a reader could neither see what the page holds nor send someone to one part of it.

## Decision

1. **A floating button beside "Back to top"** opens the list (assumed). It takes no room in the page, is within reach at any
   depth and is the same on a phone. A column at the side would narrow the maps and tables; a list at the top is out of
   reach further down.
2. **The list is read from the page**: every `h2` with an id, and any element with an id marked `data-page-section` (its value
   is the name; empty, its own words). So the list never names a section that is not there, follows late data and tabs, and
   needs no texts of its own.
3. **On a page with tabs it lists the tab shown.** A category's tab lists its datasets. The palette's "On this page" group
   still lists the tabs.
4. **Each section is a plain link**, with a button that copies its full address, tab included. The section being read is marked.
5. **Fewer than three sections: no button** (assumed).
   The open list is its own download, asked for when the reader reaches for the button: the message after a copy brings about
   90 kB of dialog code, which put About over its budget.
6. On: place pages, the dashboard, category pages, dataset pages, About. Not on map pages or tools (assumed).

## Consequences

- The id of an `h2` on these pages is a public address: renaming one breaks links people have sent.
- A new page needs `<lx-on-this-page />` after its sections (`[within]` for one part of it), and ids on its headings.
