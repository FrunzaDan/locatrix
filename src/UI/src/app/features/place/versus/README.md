# Place page: side by side (`?vs=<id>`)

UX wave 4, idea 5 (ADR-0079): the page's place (A) and another place of the same level (B) side by side, in a tab of
the place page right after the Overview. Messages: area `placeVersus` (`src/locale/placeVersus.ro.xlf`).

## The address

- `?vs=<id>` adds the tab (`VERSUS_TAB` = `versus` in `../place-tabs.ts`), named "vs <B>"; a link that sets `vs`
  without a tab opens it at once (`versus-effects.ts` `pageVersus`: the address gains `tab=versus` each time `vs`
  names a new place; choosing the Overview afterwards is left alone). The tab bar keeps `vs`, so the tab stays until
  it is closed: × in the panel drops `vs` and `tab`. The search palette's "On this page" links keep `vs` too.
- `versusTarget()`: a former id opens the current place; the place itself, an unknown id or a place of another level
  (owner question 7, assumed) keep the tab as "Side by side" with a short note and the picker.
- Links in: "Compare" (`versus-link/`, `versusQuery()`: `tab=versus&vs=<id>`, `twins` dropped) next to each neighbour
  (Around tab) and each twin (`../twins/`); the picker; swap (`/places/<B>?tab=versus&vs=<A>`).

## What it shows (`versus-panel.component.*`)

- Two headers: name (a place link with `[lxPlacePreview]`), level, parent; A is a circle in `--lx-accent`, B a square
  in `--lx-text` (shape and letter, never colour alone; no verdict colour).
- Swap, "Compare in Analytics" (`compareLink` with both places on `analyticsIndicator()`: the first key value both
  have and may be ranked), "Pick another place" (`versus-picker/`, the global search's ranking over the level's
  places, `versusChoices()`; results are links).
- `versus-fingerprint/`: both fingerprints (`fingerprint()` of each side) on the same lanes, A above the middle, B
  below; top/bottom tenth counts per place, in words for screen readers.
- `versus-values/`: per category (catalog order) the key values (`versusCategories()`: the Overview's `keyMetrics` of
  each side, those both have first, one per dataset, at most 3; a category without a ranked one shows up to two plain
  categorical values, never a sensitive one), each with both published values and periods, one rank track with the
  A and B marks at their published percentiles, each value's comparison with its reference (tone class only when a
  direction is cited) and the words of `pairFinding()` / `findingText()`; a source chip per category.

## The words (no computed figure)

Only published values and ranks are picked and compared, never subtracted. Same latest period: "B is higher", plus
"ranks better" (rank 1 = best) only when the indicator cites a better side; equal values say so. Different periods:
"The latest periods differ (…), so they are not compared." A coverage gap is not compared; a sensitive or categorical
value is shown as published, "not ranked or compared"; one side missing: "Only A has a value."

## Loading

B's file loads through `PlaceStore` the first time the tab is shown (not while it is hidden); its rows are built with
the page's own helpers (`placeSections`, `datasetView` via `versus-sections.ts`), its own values only (no ancestor's).
