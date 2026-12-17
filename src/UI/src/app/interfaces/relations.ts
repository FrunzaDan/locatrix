/**
 * Relations, `relations/<CC>/<level>.json` (ADR-0090): the latest values of every indicator the links step tests, one
 * list per indicator over one list of places, with parents, population, register-to-census ratio and the controls
 * (size, wealth, age). Read by the Analytics "Relations" tab and the evidence checks (ADR-0091). The types are the
 * generated contract (ADR-0033).
 */
export type { RelationIndicator, RelationsArtifact } from './generated/artifacts';
