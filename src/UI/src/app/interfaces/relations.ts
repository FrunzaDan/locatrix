/**
 * Relations, `relations/<CC>/<level>.json` (ADR-0090): the latest values of every indicator the links step tests, one
 * list per indicator over one list of places, with parents, population, register-to-census ratio and the controls
 * (size, wealth, age). Read by the Analytics "Relations" tab. The evidence of one chosen pair (ADR-0091) reads the small
 * files taken from it: `relations/<CC>/<level>.context.json` (everything but the indicators' values) and one file per
 * indicator with an earlier period, for the pair's two sides. The types are the generated contract (ADR-0033).
 */
export type {
  RelationIndicator,
  RelationsArtifact,
  RelationsContextArtifact,
  RelationsContextIndicator,
  RelationsEarlierArtifact,
  RelationsEarlierFile,
} from './generated/artifacts';
