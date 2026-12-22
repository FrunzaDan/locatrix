# Search: the command palette (`shell/global-search/`)

The top bar's search as a command palette (ADR-0079). Keys: `/` outside a text field and `Ctrl+K` / `⌘K` anywhere
(`shortcuts-sheet/shortcuts.ts`). `palette/` loads with `import()` on first use. Groups: `palette-search.ts` (what is
measured, ADR-0100: each concept once, leading to its versions and sources; read on the first typed character); recent
items: `recent-items.ts` (ids only, storage key `lx-recent`).
