/**
 * The Gaps tab's measures over time (wave F3, plan question 4): `gaps/<CC>/index.json` lists, per dataset published per
 * year and level, a file `gaps/<CC>/<level>/<dataset id>.json` holding each ranked indicator's spread at every period.
 * The types are the generated contract (ADR-0033).
 */
export type {
  GapsFifth,
  GapsPeriod,
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
  GapsSeriesIndicator,
} from './generated/artifacts';
