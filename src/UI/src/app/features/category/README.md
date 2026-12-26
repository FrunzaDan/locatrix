# Category page (`/categories/<id>`, ADR-0079)

One page per catalog category, sub-categories included (`CatalogStore.categoryScope`). Everything shown is read,
picked or counted from the published files; nothing is computed into a new figure. Messages: area `categoryPage`.

- Key maps (`shared/map/key-map/`): indicators picked by the place Overview's rule (`keyValues`, ADR-0078); colours from
  `indicatorScale`.
- What is measured here (`concepts/`, ADR-0100): the knowledge file's concepts with a figure in the category, most
  figures first, each leading to its best figure's connected data. Nothing where no knowledge is published.
- Links (`links/`, `category-links.ts`, from `links.json`, ADR-0058): pairs with one side in the scope and one outside.
  A forbidden pair (`isForbiddenPair`) is never shown. Words only, with ρ, the place count and a caveat; no colour, no
  rank.
