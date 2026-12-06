# Place files (pipeline and contract)

## What it is

One JSON file per place and level (ADR-0037), built by the `places` step; read by the place page, the dossier and compare ([place-page-search](place-page-search.md)).

## Key files / paths

- `PlaceRankPolicy.IsRanked` (wave 15): sensitive or categorical indicators get no rank, percentile or band rank;
  categorical ones no average; `KeyOf` adds "unranked" for them only.
- `Products/Places/` (ADR-0037): `PlaceFilesBuilder` (step `places`, after the overlays; a `DependentStep` of every dataset and
  boundary level), `PublishedValues` (one dataset's observations in compact columns), `RankTable`/`PopulationBands`,
  `PlaceNeighbours` (STR-tree + shared line), `PlaceCredits`; population indicators per country: `ICountryPack.PopulationIndicators`.
  `PlaceFilesBuilder.Build` only orders the steps; the parts are `PreviousPlaceFiles` (what an incremental run copies),
  `PlaceNeighbourReader`, `PlaceBandReader`/`BandIndex`, `PlaceDatasetEntries` (one dataset's entries) and `PlaceFileJson`
  (member order, version member); the records are in `PlaceFilesModels.cs`.
- `places/<CC>/<level>/<id>.json` (ADR-0037): one per place at every level (catalog `countries[].places`): credits, peers
  (+ population quintile band at levels ≥ 50 places), neighbours, per dataset `periods` + per indicator `values`/`flags?`/
  `latest` (rank 1 = best or highest, gaps left out, ties share, percentile, band rank, country value, peers' mean), `missing`.
  A modelled indicator's `latest` is the period containing the build year ([indicator-kind](indicator-kind.md)).
- `PlaceFilesState` (`places/<CC>/.state.json`, not an artifact, shipped with the files): what the files were
  written from. `PreviousPlaceFile` reads a published file's entries as exact bytes. Runs are incremental (ADR-0037
  amendment): only datasets rebuilt in the run, or whose key (version + indicator direction/decimals + gap flags)
  changed, are recomputed; the others' entries are copied; datasets are written sorted by category, then id.
- Full rebuild: `--only places`, no or unreadable state, a changed format, geography or population-band input
  (a population dataset version change), or files that do not match the state. Changed boundaries recompute only
  neighbours. Bump `PlaceFilesState.FormatVersion` when an entry's computation changes without changing the records.
- Build report `places.mode`: incremental or full (and why), datasets recomputed/copied/dropped, phase times.
- Rebuild: `build --only places` (full, ~40–75 s, reads every published value; incremental runs take ~3 s); `PlaceStore` returns null when the catalog lists none for a level. Specs: `testing/place-fixture.ts`, `testing/place-file-builder.ts`; ranks via `rankMap` / `positionOf`.
