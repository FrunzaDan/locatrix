# Place files (pipeline and contract)

## What it is

`places/<CC>/<level>/<id>.json` (ADR-0037): one file per place, built by the `places` step; read by the place page,
the God's Eye dossier and compare ([place-page-search](place-page-search.md)).

## Key files / paths

- `Products/Places/`: `PlaceFilesBuilder` (step `places`, a dependent of every dataset and boundary level),
  `PublishedValues`, `RankTable`/`PopulationBands`, `PlaceNeighbours`, `PlaceCredits`, `PlaceFileJson`; records in
  `PlaceFilesModels.cs`. Population indicators: `ICountryPack.PopulationIndicators`.
- `PlaceRankPolicy.IsRanked`: sensitive or categorical indicators (and band bounds) get no rank, percentile or band rank.

## How it works

- File: credits, peers (+ population quintile band at levels ≥ 50 places), neighbours, per dataset `periods` and per
  indicator `values`/`flags?`/`latest` (rank 1 = best or highest, gaps left out, ties share the rank, `tied` = other peers with the value,
  percentile = share strictly worse (ADR-0037 amendment 2026-12-15), band rank,
  country value, peers' mean), `missing`. A modelled indicator's `latest` is the period holding the build year.
- Incremental (ADR-0037 amendment): `places/<CC>/.state.json` records what files were written from; only datasets
  rebuilt or whose key (version, direction, decimals, gap flags) changed are recomputed, the rest copied as bytes.
- Full rebuild: `--only places` (~40–75 s; incremental ~3 s), no/unreadable state, a changed format, geography or
  population input. Bump `PlaceFilesState.FormatVersion` when a computation changes without changing the records.
- Report `places.mode`: incremental or full and why, datasets recomputed/copied/dropped.
- Web specs: `testing/place-fixture.ts`, `testing/place-file-builder.ts`.
