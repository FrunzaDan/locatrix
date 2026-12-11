/**
 * The records behind a dataset's counts, `datasets/<id>/items.json` (ADR-0083): which museums, which schools. Each
 * entry's weights add up to the published value of its indicator, place and period (checked by the pipeline). The
 * types are the generated contract (ADR-0033); the catalog entry's `items` says where the file is and for which
 * indicators.
 */
export type {
  CountedItem,
  DatasetItems,
  ItemEntry,
  ItemField,
  ItemsArtifact,
  IndicatorListing,
  RelatedItems,
  SourceTable,
} from './generated/artifacts';
