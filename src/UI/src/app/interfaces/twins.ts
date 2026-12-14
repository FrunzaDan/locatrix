/**
 * Twins, `twins/<CC>/<level>.json` (ADR-0066): for every place of a level with every basis value, the places of the same
 * level that started most alike at the start year (percentile ranks of the basis, Euclidean distance), found by the
 * build. A large level's file is an index of parts, one per parent (`twins/<CC>/<level>/<parentId>.json`, wave F2). A
 * finding about places, never a verdict. The types are the generated contract (ADR-0033).
 */
export type {
  TwinBasisIndicator,
  TwinMatch,
  TwinPlace,
  TwinsArtifact,
  TwinsPart,
  TwinStart,
} from './generated/artifacts';
