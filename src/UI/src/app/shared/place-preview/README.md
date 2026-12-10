# Place previews (UX wave 3, ADR-0079)

A small card on hover or keyboard focus of a link to a place page. Messages: area `placePreview`
(`src/locale/placePreview.ro.xlf`).

- `place-preview.directive.ts` `[lxPlacePreview]="placeId"` on an `<a>`: opens after 350 ms (`PREVIEW_DELAY_MS`) on
  `mouseenter` (only where `(hover: hover)` matches) or keyboard focus (`:focus-visible`, so a click's focus opens
  nothing); closes on leave, blur, click, Escape, scroll and when the link goes. Sets `aria-describedby` while open.
  Never takes focus; no fetch on a fast pass (the card, which reads the place file, only exists after the delay).
- `place-preview.service.ts`: the one card (CDK overlay, `scrollStrategies.close()`); opening for another link replaces it.
- `place-preview-card.component.*` (`role="tooltip"`, `pointer-events: none`, never interactive): name, level
  (`CatalogStore.levelName`), parent, locator at once; after the place file (`PlaceStore`, which caches) the
  population with its source names, counts of ranked values in the top and bottom tenth, a strip of their published
  percentiles (neutral colours), "Open place". Fade-in only under `prefers-reduced-motion: no-preference`.
- `place-preview.ts` (pure, tested): `previewFacts` (population by catalog `concept`; ranked = observed, not
  sensitive, not categorical, with a published percentile; top/bottom tenth = percentile ≥ 90 / ≤ 10), `locator`
  (the place's box inside the country's, longitude scaled by cos(latitude)), `unionBounds`.
- `place-preview-locator.ts`: boxes from the level's bounds file (tiled) or polygons, and the country's box as the union
  of the coarsest boundary level's boxes: files the page's maps already read (cached by the data source).

Used on place links of the place page (children table, neighbours, twins, Overview chips and bars, ancestors' values,
breadcrumbs), Explore's entity panel and table row link, Compare's movers and lists. Add `PlacePreviewDirective` to a
component's `imports` and the attribute to the anchor.
