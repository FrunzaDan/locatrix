# Search: the command palette (`shell/global-search/`)

The top bar's search (roadmap D1), a command palette since UX wave 3 (ADR-0079).

- `global-search.component` — the button in the top bar, drawn like a field (`#lx-search-trigger`, `@defer (on idle)`
  in the shell). `/` outside a text field and `Ctrl+K` / `⌘K` anywhere open the palette; both listen on `window`, so a
  page that takes them on `document` first keeps them (God's Eye's command box). Before the button has loaded the shell
  takes the keys and loads it (`searchWanted`). `Ctrl+/` is left alone. The keys are in `shortcuts-sheet/shortcuts.ts`
  (`opensSearch`, `searchCombo`) and listed in the shortcuts sheet.
- `palette/open-palette.ts` — loaded with `import()` on first use (hover or focus warms it up): a CDK dialog, modal,
  focus kept inside, the field focused, Escape or a click outside closes it and the focus goes back.
- `palette/command-palette.component` — combobox + listbox (`aria-activedescendant`); ↑ ↓ (wrap), Page Up / Page Down
  between groups, Enter opens, Shift+Enter opens an indicator in Explore; a polite region says the count.
  Groups (`palette-search.ts`, each capped, ordered by their best match): On this page (`PageTabsService.tabs()`),
  Places, Indicators (open the dataset at `#indicator-<id>`), Datasets, Categories (`/categories/<id>`), Pages
  (navigation items with their `g` keys). Empty query: Recent (`recent-items.ts`: places, datasets, indicators,
  categories, ids only, at most 8, `lx-recent`), On this page, Pages. Matching is `shared/indicators/search.ts`
  (folded: case and diacritics ignored); matched words are marked (`markMatches`).
- `palette/palette-preview.component` — wide screens (≥ 840 px) only: a place's level, parent and population (picked
  from its place file by `populationsAt` order, `place-facts.ts`); an indicator's dataset, unit, levels, period range;
  a dataset's category, description, levels, periods, licence, sources; a category's datasets. Every value is a
  catalog or place-file value with its source chip. No sparkline (the country's place file is ~0.8 MB). Narrow
  screens: only an indicator's "Open in Explore" link.
- `palette/idle-loader.ts` — the place file loads only for the result the reader rests on for 250 ms, one at a time,
  each once per palette (through `PlaceStore`, which keeps it for the place page).
