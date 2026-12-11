# Category page (`/categories/<id>`, ADR-0079)

One page per catalog category, sub-categories included (`CatalogStore.categoryScope`). Everything shown is read,
picked or counted from the published files; nothing is computed into a new figure. Messages: area `categoryPage`.

- `resolveCategoryPage`: an alias (ADR-0047) navigates to the category that replaced it (`replaceUrl`); an unknown id
  shows "Category not found" with links to every top-level category.
- Key maps (`key-maps/`):
  - Level (`mapLevel`): of the levels whose boundaries are one GeoJSON file (not `boundaryTiles`), the one with the
    most places. Romania today: counties (385 kB); municipalities are 7.3 MB and tiled, so never used here.
  - Indicators (`keyValues`, the place Overview's rule, ADR-0078): never sensitive, categorical, modelled, a band
    bound, or without values at the level. Score: population +8, a direction +4, a rate or share +2, ≥ 5 periods +1,
    newest period within 3 years of the catalog's newest +1, published at the level by the source (not in
    `derivedLevels`) +1. One per dataset, one population, at most 6. The page states the rule under the maps.
  - Colours: `indicatorScale` as Explore (red only for worse with a cited direction; gaps grey).
- Links (`links/`, `category-links.ts`, from `links.json`, ADR-0058): pairs with one side in the scope and one outside,
  |ρ| first, ≤ 2 per other category, ≤ 6 in all. A forbidden pair (`isForbiddenPair`) is never shown. Each opens
  Analytics → Correlation with this category's side as X. Words only ("where one is higher the other tends to be
  higher"), with ρ, the place count and a caveat; no colour, no rank.
- Linked from: dashboard category tiles, the place Overview's category card headings, each category tab of a place.
