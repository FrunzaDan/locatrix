# Web: place page, search, position words

## What it is

The place page `/places/:id`, place files in the web app, the search palette, place link previews, category pages,
old place ids and position words. Pipeline side: [place-files](place-files.md).

## How it works

- Place files (`PlaceStore.place()`, ADR-0037): read by the place page, the God's Eye dossier
  (`shared/analytics/place-file-profile.ts`), Compare and Explore's trend; a dataset loads only where the file can't say.
  Downloads → JSON reads the datasets' credits entries when pressed and saves the whole place.
- Place page (`features/place`): tabs in `?tab=` (ADR-0078: Overview, Stands out, each category, Around, Data and
  sources), shared `lx-tab-bar`; a panel is built on first open or print. Breadcrumbs from `GeographyStore` parents.
- Overview (`features/place/overview/README.md`): map, "Understand this place" (themes, [knowledge](knowledge.md)), key values, where it ranks, among all places, what changed
  (the only computed figure, said so), time under the map.
- Sections (`place-sections.ts`): values by top-level category (ADR-0047) with verdict, rank, percentile, band rank,
  sparkline; parts of a whole as one composition bar; unranked rows get no rank or comparison; an ancestor's value
  shown as "<County>’s value", never compared. "Two sources" lists the place's `checks.json` findings.
- Around: neighbours, small maps of the places inside, points nearby (nothing loads until a layer is ticked).
- Side by side (`?vs=<id>`, `features/place/versus/README.md`): same level only; nothing computed; "Add a third place"
  opens [web-compare](web-compare.md).
- Twins: [twins](twins.md). Sources: `lx-source-chip` under every value block; links onward via `shared/url/app-links.ts`.
- Print: `@media print` + a `.print-only` colophon; `checks.json` loads on `beforeprint` and Ctrl/Cmd+P.
- Search palette (ADR-0079, `shell/global-search/README.md`): `/`, Ctrl+K / ⌘K; groups On this page, places,
  indicators, datasets, categories, pages, Recent; ranking `shared/indicators/search.ts` (`fold()`).
- Place link previews (`shared/place-preview/`, `[lxPlacePreview]`): hover/focus card after 350 ms; pointer only.
- Category pages `/categories/<id>` (`features/category/README.md`).
- Old ids from a link go through `GeographyStore.currentId()` (`formerIds`, ADR-0023): the URL is rewritten.
- Position words (`shared/analytics/distribution.ts`: `positionOf`, `percentileWords`, `bandRankWords`) rank like the
  place files; `lx-distribution-strip` ends the map legend and Explore's entity panel.

## Gotchas

- File > Print before `checks.json` loads may print without "Two sources".
