/**
 * One place's file, `places/<CC>/<level>/<id>.json` (ADR-0037): every indicator's series for the place and its latest
 * rank, percentile and population-band rank, worked out by the pipeline from the published values. The types are the
 * generated contract (ADR-0033); the catalog says where the files are (`CountryInfo.places`).
 */
export type {
  PlaceArtifact,
  PlaceDataset,
  PlaceFiles,
  PlaceIndicator,
  PlaceLatest,
  PlacePeers,
  PopulationBand,
} from './generated/artifacts';
