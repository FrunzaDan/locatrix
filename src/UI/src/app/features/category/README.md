# Category page

`/categories/<id>` (UX wave 3, ADR-0079; `categoryLink(id)` in `shared/url/app-links.ts`). One page per catalog
category, sub-categories included. Everything shown is read, picked or counted from the published files; nothing is
computed into a new figure. Messages: area `categoryPage` (`src/locale/categoryPage.ro.xlf`).

## category-page

`lx-category-page` (`category-page.component.*`, pure helpers in `category-page.ts`):

- Which category: `resolveCategoryPage` — an id the catalog names; an alias (ADR-0047) navigates to the category that
  took its place (`replaceUrl`); an unknown id shows "Category not found" with a link per top-level category and to the
  dashboard. The tab title is `<name> · <app>`.
- Breadcrumb (Dashboard › parent › category) and the hero: icon (`categoryIcon`), name, "Part of <parent>" for a
  sub-category, the levels with boundaries the datasets cover and the newest observed period, a chip per
  sub-category (its own page), the sources' chip, and the counts (`categoryCounts`): datasets (scrolls to the list),
  indicators (the dataset list filtered on the category), levels, sources, map layers (God's Eye with those overlays).
- The scope is the category and its children (`CatalogStore.categoryScope`).

## Small maps (`key-maps/`)

- Level (`mapLevel`): of the levels whose boundaries come as one GeoJSON file (not `boundaryTiles`: the pipeline tiles
  the big ones), the one with the most places (counted from the geography; the finer one while it loads). Romania
  today: counties (`boundaries-nuts3.geojson`, 385 kB; regions 164 kB; municipalities 7.3 MB and tiled). Loaded once.
- Key values (`keyValues`, the place Overview's rule copied, ADR-0078): never sensitive, categorical, modelled, a band
  bound, or without values at the level; population +8, a direction +4, a rate or share +2, ≥ 5 periods +1, newest
  period within 3 years of the catalog's newest +1, published at the level by the source (not in `derivedLevels`) +1;
  one per dataset, one population, at most 6. The page says the rule under the maps.
- `lx-category-key-map` (`key-map-card.component.*`): the indicator's latest period at the level (outline → years →
  `publishedValues`), coloured with `indicatorScale` as Explore (red only for worse with a cited direction; coverage
  gaps grey); title links to Explore at that indicator, level and period; the dataset to its page; a one-line legend
  (`key-map-legend.ts`); the source chip. The drawing is `lx-small-map` (`shared/map/small-multiples/`); a click on a
  place opens its page.

## Datasets (`datasets/`) and links (`links/`)

- `lx-category-datasets`: the category's own datasets, then each sub-category's under a heading linking to its page
  (`datasetGroups`); a card per dataset (title to its page, description, periods, levels, indicators, publishers).
- `lx-category-links` (`category-links.ts`): from `links.json` (ADR-0058), links with one side in the scope and the
  other outside, |ρ| first, ≤ 2 per other category, ≤ 6 in all; a forbidden pair (`isForbiddenPair`) is never shown.
  Each opens Analytics → Correlation (`tab=correlation&x&xperiod&y&yperiod&level`, this category's side as X); the
  other category's chip opens its page; a link to the Links tab filtered on the scope (`tab=links&lcat=`). Words:
  "where one is higher the other tends to be higher (lower)", with ρ and the count of places; a caveat (not causes,
  nothing about individuals). No colour, no rank.

## Linked from

Dashboard category tiles (heading; the counts still open the filtered dataset list), the place Overview's category
card headings (the card foot still opens the tab), and each category tab of a place page ("All of <category> across
the country").
