# ADR-0083: The records behind a count, one click away

**Status:** Proposed (owner, 2026-12-11: "when i see in heritage and cultura something like 3 museums, i want to also
be able to click on it in order to see which ones these are, the source, etc. do the same for other such examples";
answers: everywhere counts show; legal entities only; earthquakes yes, fires no; a wave of parallel agents).

## Context
- Many indicators count records the source lists one by one: museums, places of worship, archaeological sites,
  schools, pharmacies, EU projects, tourist accommodation, rail stations, earthquakes. Only the count reached the page.
- A place file already holds ~961 indicators; putting record lists in it would multiply its size for a list few people
  open.

## Options
1. Records inside each place file. 2. One records file per place and dataset (hundreds of thousands of small files).
3. **One records file per dataset** (`datasets/<id>/items.json`), loaded only when someone asks "which ones?".

## Decision
- Option 3. A builder returns `DatasetBuildOutput(..., Items)`: `ItemEntry(indicator, place, period, items)` with
  `CountedItem(Name?, Fields?, Url?, Ref?, Weight?)` (`Locatrix.Domain/Items`). Field ids are a closed list
  (`ItemFields`), labelled in the web app; values are the source's text, unchanged.
- `ItemsWriter.Check` publishes a list only when it adds up: at every level that has records, each published value is
  the sum of its records' weights (default 1), every record belongs to a published value, fields and weights are
  valid. Otherwise nothing is published and the build report says why (`items.mismatch`); `items.published` gives
  the count and size. The file is part of the dataset's version (content hash) and of the kept-dataset check.
- Records are given at the level they are placed at (usually the commune/town); a county's list is its towns' lists.
- The catalog's `DatasetInfo.items` (`path`, `indicators`, `count`) says which indicators have records; the web app's
  `lx-items-button` shows a "which ones" button only there, and `ItemsDialogComponent` loads the file on click.
- **Names (owner, ADR-0048):** legal entities only: institutions, establishments, companies, projects, monuments.
  Never a beneficiary's or owner's name, never a name that is a person's (sole trader, a practice named after its
  doctor): such a record has no name and shows its type and address. Fire detections keep only their count.

## Consequences
- Each itemised dataset gains one file (museums: 1,100 records, 358 KB), fetched only on click.
- A builder whose records do not add up to its values is caught at build time instead of showing a list that
  disagrees with the number beside it.

## Amendment 2026-12-11 (details wave)
- One file per indicator and part (`datasets/<id>/items/<indicator>.<part>.json`; a part is a town's county, or a
  coarser place with its own records); `DatasetItems.parts` lists them. With every SITUR type listed, the single file
  had reached 38.8 MB; a click now loads one county's part of one indicator.
- `ItemsWriter` checks levels per indicator, so county-only indicators (county-council objectives) have records.
- The "which ones" button is folded into the value details dialog (ADR-0084).
