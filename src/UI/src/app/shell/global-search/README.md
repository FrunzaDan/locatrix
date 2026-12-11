# Search: the command palette (`shell/global-search/`)

The top bar's search as a command palette (ADR-0079).

- Keys: `/` outside a text field and `Ctrl+K` / `⌘K` anywhere. Both listen on `window`, so a page that takes them on
  `document` first keeps them (God's Eye's command box). Before the button loads (`@defer (on idle)`) the shell takes
  the keys and loads it (`searchWanted`). `Ctrl+/` is left alone. Key definitions: `shortcuts-sheet/shortcuts.ts`.
- `palette/` loads with `import()` on first use (hover or focus warms it up); a modal CDK dialog.
- Groups (`palette-search.ts`, each capped, ordered by best match): On this page (`PageTabsService.tabs()`), Places,
  Indicators, Datasets, Categories, Pages. Empty query: Recent (`recent-items.ts`, ids only, at most 8, storage key
  `lx-recent`), On this page, Pages. Matching ignores case and diacritics (`shared/indicators/search.ts`).
- Preview (≥ 840 px only): catalog or place-file values, each with its source chip. No sparkline: the country's place
  file is ~0.8 MB. A place file loads only for the result the reader rests on for 250 ms (`idle-loader.ts`), one at a
  time, through `PlaceStore` (which keeps it for the place page).
