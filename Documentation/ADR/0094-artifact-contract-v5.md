# ADR-0094: Artifact contract v5: smaller files, the same values

**Status:** Accepted (owner, 2026-12-21). Amends ADR-0009, ADR-0025, ADR-0037, ADR-0063 (its version rules stay),
ADR-0074 and ADR-0091.

## Context
Contract 4 repeated a lot: every observation row spelled its indicator, place and period; every place file carried the
same list of dataset credits; every bus trip carried all its stops and times; the 2D correlation page loaded every
indicator's values of a level for the evidence of one pair. A page downloaded far more than it showed.

## Options
- **Keep v4 and rely on gzip:** the repeated text compresses well but is still sent, unpacked and parsed.
- **A binary format (Arrow, Parquet):** smaller still, but a new dependency, and the files stop being readable.
- **JSON with each fact once (chosen):** no dependency, readable, checked by the same schemas.

## Decision
- `ContractVersion.Current = 5`; readers take 4 as well for one release, then the v4 readers go (removed 2026-12-25).
- **Observations:** `indicators`, `places`, `periods` and `flags?` once, then one `series` per indicator and period.
  Over 96 KiB: a manifest with one file per year (`datasets/<id>/years/<yyyy>.json`), checked by hash.
- **Place files:** the datasets' credits list is once per country (`places/<CC>/contents.json`); each place names its
  datasets by id and version. `sources`, `attribution`, `licence?` and `disclaimer` stay in every place file. The app
  reads the list only for the JSON download, which holds everything as before. Figures of a level (`of`,
  `countryValue`, `average`) stay in the place file: sharing them made the first page opened twice as heavy.
- **Relations:** beside the whole file, a small context file per level and one file per indicator with an earlier
  period. The hash an earlier file is asked for with covers its values and the order of the places. A check whose
  values did not load says so, and the pattern is then never called robust.
- **Transit feeds:** stop patterns, running-time profiles and trips that name them.
- **Geography:** place codes in `geo/<CC>/codes.json`, not in `entities.json`.
- **Freshness:** the dates of the last source checks in `build-freshness.json`; the build report keeps them too.
- An overlay's version does not change because of a contract, so "What's new" shows no false updates.

## Consequences
- No value, flag, period, rank or trip changes: a new format is accepted only after every file has been turned back
  into plain rows and compared with the version before, by code other than the writer's.
- A file is smaller but not always complete alone: a raw place file names its credits list, a year file its manifest.
- A reader that skips the decoders (`ObservationDecoder`, `observation-table.ts`, `transit-feed.ts`) breaks at the
  next change of layout; nothing else may read these files.
