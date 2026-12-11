# Place page: side by side (`?vs=<id>`, ADR-0079)

The page's place (A) and another place of the same level (B) side by side, in a tab right after the Overview.
Messages: area `placeVersus`.

## The address

- `?vs=<id>` adds the tab (`VERSUS_TAB` in `../place-tabs.ts`). A link that sets `vs` without a tab opens it
  (`versus-effects.ts`: `tab=versus` is added each time `vs` names a new place). The tab bar and the palette's
  "On this page" links keep `vs`; × in the panel drops `vs` and `tab`.
- `versusTarget()`: a former id opens the current place. The place itself, an unknown id or another level (owner
  question 7, assumed) keep the tab as "Side by side" with a note and the picker.
- Links in: "Compare" next to each neighbour and twin (`versusQuery()`, drops `twins`), the picker, swap.

## Rules

- A is a circle in `--lx-accent`, B a square in `--lx-text`: shape and letter, never colour alone; no verdict colour.
- Values (`versusCategories()`): the Overview's `keyMetrics` of each side, shared ones first, one per dataset, at most
  3 per category. A category with no ranked value shows up to two categorical values, never a sensitive one.
- Only published values and ranks are compared, never subtracted. Same latest period: "B is higher", plus "ranks
  better" only when the indicator cites a better side. Different periods: not compared, and said so. A coverage gap
  is not compared; sensitive or categorical values are "not ranked or compared"; one side missing: "Only A has a value."
- B's file loads through `PlaceStore` the first time the tab is shown; its rows use the page's own helpers
  (`versus-sections.ts`), its own values only (no ancestor's).
