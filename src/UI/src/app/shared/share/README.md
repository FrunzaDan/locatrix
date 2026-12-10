# shared/share: share card and chart embeds

UX wave 7, ADR-0080 idea 8. The place header's "Share" button, the dialog it opens and the code of the framed trend
chart. Nothing here is an invented value: every number on the card is a place file's latest value with its period and
its source.

- `share-place.component.ts` (`lx-share-place`, input `placeId`): the button. It loads the dialog on first use
  (`import()`), so the dialog is not in the page's first download; opens it as a CDK dialog (modal, focus kept inside
  and returned to the button, Escape closes).
- `share-dialog.component.*`: reads the place file through `PlaceStore`, builds the card model, draws it on a
  1200×630 `<canvas>` (preview), "Download PNG" (`toBlob`), "Share…" (`navigator.share({ files })`, shown only when
  `navigator.canShare` accepts a file), `lx-copy-link`, and the `<iframe>` code of `/embed/chart` for one of the
  place's series (a select when there are several). The canvas has an `aria-label` that says the card in words.
- `share-card.ts` (pure): `ellipsize`, `fitText` (largest size that fits, else ellipsis), `clampLines`,
  `layoutShareCard(model, measure, fontFamily)` (the list of rectangles and texts) and `drawShareCard(ctx, pieces)`.
  Light colours from `palette.ts`, the page's own `--lx-font` stack. The card has no outline of the place: its boundary
  is a whole level's file (over the 50 kB limit of the brief), so it is left out.
- `share-card-data.ts` (pure): `pickCardMetrics` (the catalog's headline indicators first, then the most recent other
  values, one per dataset, at most four; no modelled, sensitive or categorical value) and `trendPicks`.
- `share-rows.ts` (pure): joins a place file to the catalog (`shared/` cannot import the place page's `place-file.ts`,
  ADR-0062; if that file moves to `shared/`, this one can go).
- `share-embed.ts` (pure): `chartEmbedQuery`, `chartEmbedUrl`, `chartEmbedSnippet` (like `embedSnippet` of the map),
  `readChartParams`.

`/embed/chart` is `features/embed/embed-chart.component.*`: `place`, `dataset`, `indicator` (and `theme=light|dark`),
the place's series as `lx-line-chart` (breaks and flags as that chart draws them), unit, period range, credits with
licences, the compact disclaimer and an absolute "View on Locatrix" link. A missing or unusable parameter gives one
plain message. No cookies, no tracking, no shell. Only `/<lang>/embed/*` may be framed (host rule, as `/embed/map`).

Tests: the pure files have specs; the dialog and the embed page have component specs (a fake 2D context stands in for
the canvas). e2e: `e2e/share.spec.ts`.
