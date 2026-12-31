# Place files (pipeline and contract)

Read when: you change what a place's file holds.
Last verified: 2026-12-25, 1c49b69d

## What it is

`places/<CC>/<level>/<id>.json` (ADR-0037): one file per place, built by the `places` step; read by the place page,
the God's Eye dossier and compare ([place-page-search](../web/place-page-search.md)).

## Key files / paths

- `Products/Places/`: `PlaceFilesBuilder` (step `places`, a dependent of every dataset and boundary level),
  `PublishedValues`, `RankTable`/`PopulationBands`, `PlaceNeighbours`, `PlaceCredits`, `PlaceFileJson`,
  `PlaceSharedFiles`, `PlaceEntrySpool`; records in `Domain/Places/PlaceModels.cs`. Population indicators:
  `ICountryPack.PopulationIndicators`. Web: `core/data/place-parts.ts`.
- `PlaceRankPolicy.IsRanked`: sensitive or categorical indicators (and band bounds) get no rank, percentile or band rank.
  Nor does a small group (flag `smallGroup`, `Core/Publishing/SmallGroups.cs`, ADR-0103); it is not counted in `of` or the mean.

## How it works

- File: credits, peers (+ population quintile band at levels ≥ 50 places), neighbours, per dataset `periods` and per
  indicator `values`/`flags?`/`latest` (rank 1 = best or highest, gaps and small groups left out, ties share the rank, `tied` = other
  peers with the value, percentile = share strictly worse (ADR-0037 amendment), band rank, country value,
  peers' mean), `contentsPath`, `missing`. A modelled indicator's `latest` is the period holding the build year.
- Shared contents (contract 5): `places/<CC>/contents.json` has every dataset's credits entry once (computed notes with
  their indicator and level); a place file names it in `contentsPath`. Sources, attribution, licence, disclaimer and all
  figures stay in every place file.
- The link is per dataset, not per file: an entry goes with the contents entry of its `version`, so one changed dataset
  rewrites only the files that hold it.
- Write order: contents with new and old entries, place files, contents with only the new, state. A build that stops
  half-way leaves every place file with its entries.
- Web: opening a place reads only its file; the type of a place as read has no `contents`. The JSON button
  (`place-json-export`) calls `wholePlace()`: contents once per session, past the caches once when the version is not
  there, then an error the user sees; the download has the shape of a contract 4 file.
- Incremental (ADR-0037 amendment): `places/<CC>/.state.json` records what files were written from; only datasets
  rebuilt or whose key (version, direction, decimals, gap and small-group flags) changed are recomputed, the rest copied as bytes.
- The entries are never all in memory (1.2 GB): recomputed ones wait in an unnamed file in the temp folder, which needs that much free
  disk; copied ones are read again from the old file when its chunk of 256 places is composed, before the new file replaces it.
- Full rebuild: `--only places` (15–40 s, by load; incremental ~3 s), no/unreadable state, a changed format, geography or
  population input. Bump `PlaceFilesState.FormatVersion` when a computation changes without changing the records.
- Report `places.mode`: incremental or full and why, datasets recomputed/copied/dropped.
- Web specs: `testing/place-fixture.ts`, `testing/place-file-builder.ts`.
