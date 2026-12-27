# ADR 0139: A place's category tabs stand by theme on a wide window

- Status: Proposed (assumed), 2026-12-27
- Builds on: ADR-0078 (place page tabs with an Overview first)

## Context

Eighteen tabs took two or three lines over every place's page, all of them sticky, and gave no order to look in.

## Decision

1. **Above 960 px the category tabs stand under four themes**: people, economy and money, living here, land and environment. The
   Overview shows one line; inside a theme its tabs are on a second one. A theme's name opens its first tab.
2. **Addresses and panels do not change** (`?tab=health`), nor do the search palette and links. Only the order of the tabs follows the themes.
3. **A narrow window keeps every tab in its one sideways row**, without themes: a second line would cost the page too much.
4. **Nothing can get lost**: a theme with one tab on the page is that tab alone, and a category no theme names stands on its own.

## Consequences

- A category in another theme is two clicks away instead of one; the Overview's cards, the palette and "On this page" still lead there in one.
- The themes are in the app (`place-tabs.ts`), as the categories' icons are: a new category needs a line there to join one.
