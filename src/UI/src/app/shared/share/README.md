# shared/share: share card and chart embeds

The place header's "Share" button, its dialog and the code of the framed trend chart. Every number on the card is a
place file's latest value with its period and source; never a modelled, sensitive or categorical value
(`share-card-data.ts`).

`/embed/chart` is `features/embed/embed-chart.component.*`: no cookies, no tracking, no shell. Only `/<lang>/embed/*`
may be framed (host rule). e2e: `e2e/share.spec.ts`.
