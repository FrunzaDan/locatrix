/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Build/Links.cs: `links.json` (ADR-0058), the strongest
 * associations between published indicators across the places of each level, found by the build. Findings about places,
 * never causes: not ranked, not coloured better or worse. Checked against the artifact JSON Schemas in `contract.ts`
 * (ADR-0033).
 */
import type { ArtifactCredits } from './catalog';

export interface LinksArtifact {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  /** One entry per country and level scanned, in the country's level order. */
  readonly levels: readonly LinkLevel[];
  readonly credits?: ArtifactCredits;
}

/** The scan of one level and the links it kept, strongest first (by |ρ|). */
export interface LinkLevel {
  readonly countryCode: string;
  readonly level: string;
  readonly indicatorsTested: number;
  readonly pairsTested: number;
  /** Pairs at or above the thresholds before the cap. */
  readonly pairsStrong: number;
  readonly controls: readonly LinkControl[];
  /** The parent level of the within-group sign check; absent when none was usable. */
  readonly groupLevel?: string;
  readonly links: readonly IndicatorLink[];
}

/** An indicator a link is also tested against ("size", "wealth"). */
export interface LinkControl {
  readonly id: string;
  readonly indicator: LinkSide;
}

export interface LinkSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
}

export interface IndicatorLink {
  readonly x: LinkSide;
  readonly y: LinkSide;
  /** Places with a value on both sides. */
  readonly n: number;
  readonly pearsonR: number;
  readonly spearmanRho: number;
  readonly controls: readonly LinkControlResult[];
  /** The sign of r inside each parent place; absent when the level has no usable parent level. */
  readonly within?: LinkWithin;
  /** The link tested on changes over the same span (ADR-0088); absent when no span qualified. */
  readonly change?: LinkChange;
  /** The middle fifth of each side's values over the places counted (ADR-0101); absent in an older file. */
  readonly middleX?: LinkMiddle;
  readonly middleY?: LinkMiddle;
}

/** The 40th and 60th percentile of a side's values: a place between them is near the middle. */
export interface LinkMiddle {
  readonly low: number;
  readonly high: number;
}

/** Each side's change from an earlier period to the link's period, correlated over the places with all four values. */
export interface LinkChange {
  readonly fromX: string;
  readonly fromY: string;
  /** `difference` or `percent`, as the Correlation tab's change axes compute it. */
  readonly kind: string;
  readonly n: number;
  readonly spearmanRho: number;
}

export interface LinkControlResult {
  readonly controlId: string;
  readonly n: number;
  readonly partialRho: number;
  /** The control's period for this link, the closest to the link's years; absent when it is the level's own. */
  readonly period?: string;
}

export interface LinkWithin {
  readonly parentLevel: string;
  readonly groups: number;
  readonly sameSign: number;
  readonly oppositeSign: number;
}
