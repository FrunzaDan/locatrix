# ADR-0084: Every value opens its details, its source table and, for counts, which ones

**Status:** Proposed (owner, 2026-12-11: "i expect for every such case to have a direct link/list/more info regarding
the units"; "whenever you have a value, also have a link with some details about that value, and further, the
sources"; answers: related list + link for totals-only sources; lists for every count that has a register; a wave).

## Context
- ADR-0083 lists the records behind counts whose own source lists them. INS and Eurostat publish only totals per
  place (INS: 26 accommodation units in Cisnădie), so their counts had nothing to click, though another register
  (SITUR: 49 classified units there, by name) lists the same kind of thing.
- A value's meaning, rank, flags, notes and source were spread over the dataset page and the source chip; nothing
  linked a single value to the table it was read from.

## Decision
- `IndicatorDefinition.Table` (`SourceTable(Code, Url?)`): the source's own table (TEMPO matrix, Eurostat dataset),
  with a link to open it where the source has one.
- `IndicatorDefinition.Listing` (`IndicatorListing(Related?)`): the indicator counts things its source does not list.
  `Related` (`RelatedItems(Dataset, Indicator)`) names another dataset's itemised indicator of the same kind of thing;
  `RelatedItemsCheck` (catalog step) drops a link to records that are not published and reports `items.related-missing`.
- A related list is always shown as the other source's, with both counts and periods side by side ("INS gives only
  the total, 26; SITUR's register lists 49 here"), never as the answer to the first source's number.
- Web: one "Details" control beside every value opens a value details dialog: the value (period, unit, rank, flags,
  published or computed by Locatrix), what it measures, notes, which ones (own records, a related list, or "the source
  gives only totals" with the table link), and the sources (publisher, table, licence, retrieved, version, files).
- Names: as ADR-0083 (legal entities only).

## Consequences
- Every value is one click from its source table and licence; every count says which ones, or why it cannot.
- Spec kinds and builders that count things carry `listing`; TEMPO and Eurostat indicators carry `table`.
