/**
 * Stand-outs, `standouts/<CC>/<level>.json` (ADR-0087): for every place of a level, the indicators on which its percentile
 * rank sits far from what its controls' ranks predict (size and wealth). Findings about places, never a verdict. The
 * types are the generated contract (ADR-0033).
 */
export type {
  Standout,
  StandoutIndicator,
  StandoutPlace,
  StandoutsArtifact,
} from './generated/artifacts';
