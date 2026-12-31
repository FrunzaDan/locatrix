# Web: place page, search, position words

Read when: you change the place page, the search palette or category pages.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

The place page `/places/:id`, place files in the web app, the search palette, place link previews, category pages,
old place ids and position words. Pipeline side: [place-files](../pipeline/place-files.md).

## How it works

- Place files (`PlaceStore.place()`, ADR-0037): read by the place page, the God's Eye dossier
  (`shared/analytics/place-file-profile.ts`), Compare and Explore's trend; a dataset loads only where the file can't say.
  Downloads → JSON reads the datasets' credits entries when pressed and saves the whole place.
- Place page (`features/place`): tabs in `?tab=`, on a wide window by theme (`place-tabs.ts` `THEMES`; a category no theme names stands alone; ADR-0139) (ADR-0078: Overview, Stands out, Similar places (municipalities, [similar](web-similar.md)), each category, Around, Data and
  sources), shared `lx-tab-bar`; a panel is built on first open and
  waits for the catalog and content (`loading`). "What is here" comes before the map if the page opens at 600 px or less. Breadcrumbs from `GeographyStore` parents.
- What stands out here (`overview/known-for/`): up to three facts open the Overview, picked from the stand-outs: recent rates on the high side,
  one per category, never totals, flagged values or anything where lower is better. The Stands out tab has them all.
- To the trains and city buses (`transport/`): links to God's Eye with `trains=1` or `transit=1` in What is here and on the tab with the railway
  figures, only where `timetable-stops/<CC>.json` counts a stop in the place. Each destination of "By train to work" opens its trip.
- Overview (`features/place/overview/README.md`): map, "Understand this place" (themes, [knowledge](../pipeline/knowledge.md)), key values, where it ranks, among all places, what changed
  (the only computed figure, said so), time under the map. The map, neighbours, distribution and trend show one figure, `?figure=`
  (ADR-0121), picked in the neighbours card. Each population is there once, with whom it counts (`lx-population-who`, ADR-0127).
  The content view `key-values` names figures always on their category's card, here and side by side (births, people aged 65+).
- Sections (`place-sections.ts`): values by top-level category (ADR-0047) with verdict, rank, percentile, band rank,
  sparkline; parts of a whole as one composition bar; unranked rows get no rank or comparison; an ancestor's value
  shown as "<County>’s value", never compared. "Two sources" lists the place's `checks.json` findings.
- Stands out (`stand-out-groups/`, ADR-0126): best and worst lists by category (`standOutGroups`), 3 of each and "Show all"; ties: rates before
  totals, then one value per dataset. What was opened is kept in memory (`OpenedStandOuts`) for Back.
- Counts behind a share (ADR-0103, `shared/analytics/small-groups.ts`): "3 of 11 candidates" from the indicator's `counts`,
  three years together for a small group. A count under 20 is never a low stand-out (`standOutEnd`).
- Around: neighbours, small maps of the places inside, points nearby (nothing loads until a layer is ticked; a ticked layer says what it lacks, view `map-gaps`).
- Side by side (`?vs=<id>`, `features/place/versus/README.md`): same level only; nothing computed; "Add a third place"
  opens [web-compare](web-compare.md).
- Similar places (`similar/`, `?tab=similar`): [similar](web-similar.md). Ways in: Compare's start, the link under "Among all places".
- Twins: [twins](../pipeline/twins.md), under Similar places, on Around where the level has none; `twinsTab()` sends old links there. Sources: `lx-source-chip` under every value block; links onward via `shared/url/app-links.ts`.
- Print: the Overview, or the header's "Print a summary" from any tab, prints `lx-place-sheet`, built on `beforeprint` from the
  place's file with no request; another tab prints itself, with its sources (`printedSources`) and a `.print-only` colophon. Everything about a place is in its downloads.
- Search palette (ADR-0079, `shell/global-search/README.md`): `/`, Ctrl+K / ⌘K; groups On this page, places,
  indicators, datasets, categories, pages, Recent; ranking `shared/indicators/search.ts` (`fold()`).
- Places in the palette, `lx-place-picker` and "Side by side" are matched by `PlaceSearch` (`shared/geography/place-search.ts`): the name, the name
  without its kind, `APP_CONFIG.placeAliases`, kind or parent words beside it. The palette closes when the path changes or its own link is
  followed, never when a page rewrites its query (play, first load).
- Place link previews (`shared/place-preview/`, `[lxPlacePreview]`): hover/focus card after 350 ms; pointer only.
- Category pages `/categories/<id>` (`features/category/README.md`).
- Old ids from a link go through `GeographyStore.currentId()` (`formerIds`, ADR-0023): the URL is rewritten.
- Position words (`shared/analytics/distribution.ts`: `positionOf`, `percentileWords`, `bandRankWords`) rank like the
  place files; `lx-distribution-strip` ends the map legend and Explore's entity panel.
- The Overview's top/bottom 10 % tiles count what the Stands out lists hold and are left out where fewer than 20 places are ranked; the
  datasets tile counts the place's own, not its county's.
- In short (`sheet/place-in-short.component`): the printed summary's sentences on the Overview under What is here, with notes, sources and
  links to the figure's row or the written view each sums up;
  both read `sheet/place-words.ts`.
- What is here (`overview/here/README.md`, view `what-is-here`): a locality's doctors, pharmacies, pupils, networks and trains, under the map
  card, on a phone before it; 0, missing and old values each in words. A figure's `layers` give its row "Show on the map" (the schools).
