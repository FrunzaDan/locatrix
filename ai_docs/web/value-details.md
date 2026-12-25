# Value details (every value → its details, which ones, sources)

Read when: you change the details dialog beside a value.
Last verified: 2026-12-25, 1c49b69d

ADR-0084. Beside every value a small `lx-value-details` button (`shared/value-details/`) opens a lazy CDK dialog.

## Data (pipeline)
- `IndicatorDefinition.table` (`SourceTable(code, url?)`): the source's own table. TEMPO: classic interface
  `http://statistici.insse.ro/tempoins/index.jsp?page=tempo3&lang=ro&ind=<code>` (HTTP only; the new TEMPO has no
  per-table link); Eurostat: data browser `…/databrowser/view/<code>/default/table`.
- `IndicatorDefinition.listing` (`IndicatorListing(related?)`): a count with no list of its own (INS units, school
  facilities, INT101*, Eurostat business demography, ONRC firms by choice, health yearbook). Spec member `"listing":
  {}` or `{"related": {"dataset", "indicator"}}` (tempo and eurostat kinds; `SpecFileChecker.ListingOf`: summed counts,
  never money).
- `RelatedItemsCheck` (catalog step) drops a related link whose records are not published: `items.related-missing`.
- Related links: INS accommodation → SITUR (total → `accommodation_units_5_places`, per type, bed places), INS and
  yearbook pharmacies → OSM pharmacies, INS hospitals → OSM hospitals, INS education units → school network legal
  entities.

## Dialog
Title and close button stay; the parts scroll. "Connected data: N" under the title goes down to part 4
(`ConnectedDataComponent.reveal`). `openAt="connected"` on `lx-value-details` is a text button that opens there.

1. The value: place, period, value, rank "of N" (place file `latest` only), flags, modelled, who made it (source or
   Locatrix: formula / sum of smaller areas).
2. What it measures: description (catalog descriptions), direction, trait notes, dataset notes (catalog details).
3. Which ones (`whichOnes`): own records → `lx-items-list`; else `listing.related` → the other source's list, headed as
   that source's with both counts and periods; else `listing` → "Only the total for each place is published here" +
   table link; nothing for non-counts. "Show them on the map" and a link per record where a layer shows them (ADR-0120, [items](items.md)).
4. Connected data (`lx-connected-data`, [knowledge](../pipeline/knowledge.md)): what the value is made from, its other sources, what
   it goes with, each with this place's own figure and period. Links keep the place (ADR-0118): its own row, or the
   correlation with it picked out (`cplace`).
5. Sources: sources, licences, `table` link, first 5 `sourceUrls`, retrieved / updated, version, dataset page, On
   the map (Explore) and In God's Eye (same place and period; levels with boundaries only), Over time (Analytics), CSV.

## Where
Place page rows (`RowView.place`), Compare cells, Explore place panel (published value even under a computed view),
God's Eye dossier, `geo-value-table` (`details` input; published values only). Not in the map hover card (not
interactive). Translation area `valueDetails`.

## Tests
`value-details.spec.ts`, `value-details-dialog.component.spec.ts`; .NET `RelatedItemsCheckTests`,
`DatasetSpecLoaderTests` (tables and listings).
