# shared/share: share card and chart embeds (ADR-0080 idea 8)

The place header's "Share" button, its dialog and the code of the framed trend chart. Every number on the card is a
place file's latest value with its period and source.

- `share-place.component.ts` loads the dialog with `import()` on first use, so it is not in the page's first download.
- `share-dialog.component.*`: a 1200×630 `<canvas>` card (with an `aria-label` in words), PNG download, "Share…"
  (`navigator.share({ files })`, shown only when `navigator.canShare` accepts a file), copy link, and the `<iframe>`
  code of `/embed/chart` for one of the place's series.
- `share-card-data.ts`: `pickCardMetrics` takes the catalog's headline indicators first, then the newest other values,
  one per dataset, at most four; never a modelled, sensitive or categorical value.
- The card has no outline of the place: its boundary is a whole level's file, over the 50 kB budget.
- `share-rows.ts` joins a place file to the catalog because `shared/` cannot import the place page's `place-file.ts`
  (ADR-0062). If that file moves to `shared/`, this one can go.

`/embed/chart` is `features/embed/embed-chart.component.*` (`place`, `dataset`, `indicator`, `theme=light|dark`): no
cookies, no tracking, no shell; a bad parameter gives one plain message. Only `/<lang>/embed/*` may be framed (host
rule, as `/embed/map`). Tests: specs for the pure files and both components (a fake 2D context); e2e `e2e/share.spec.ts`.
