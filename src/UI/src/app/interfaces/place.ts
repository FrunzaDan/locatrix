/**
 * One place's file, `places/<CC>/<level>/<id>.json` (ADR-0037): every indicator's series for the place and its latest
 * rank, percentile and population-band rank, worked out by the pipeline from the published values. The published shapes
 * are the generated contract (ADR-0033); the catalog says where the files are (`CountryInfo.places`).
 *
 * Since contract 5 the credits entries of the datasets are in one file for all places (`PlaceContents`). A place as read
 * does not have them; only the JSON download puts them back (`LocatrixDataSource.wholePlace`, `core/data/place-parts.ts`).
 */
import type { CreditContent } from './catalog';
import type * as Published from './generated/artifacts';

export type {
  PlaceContents,
  PlaceDataset,
  PlaceFiles,
  PlaceIndicator,
  PlaceLatest,
  PlacePeers,
  PopulationBand,
} from './generated/artifacts';

/** A place as read, without its datasets' credits entries. */
export interface PlaceArtifact extends Omit<Published.PlaceArtifact, 'contentsPath'> {
  /** Where the credits entries are; absent in a file of the contract before, which holds them itself. */
  readonly contentsPath?: string;
}

/** The place with its datasets' credits entries: the shape of a contract 4 place file, which the JSON download keeps. */
export interface WholePlace extends Omit<Published.PlaceArtifact, 'contentsPath'> {
  /** One entry per dataset below, with its own licence and computed-value notes. */
  readonly contents: readonly CreditContent[];
}
