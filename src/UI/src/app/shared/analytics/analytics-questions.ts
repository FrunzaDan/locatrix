import { isModelled } from '../../core/data/indicator-kind';
import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import type { LinkControl } from '../../interfaces/links';
import { isDenominator } from '../indicators/indicator-concepts';
import { isAxisCandidate, isRanked, offeredInPickers } from '../indicators/indicator-traits';
import { MIN_INEQUALITY_PLACES } from './inequality';
import { isControlDataset, MIN_STANDOUT_PLACES } from './standouts';

/**
 * Which Analytics tabs can answer something about a figure (ADR-0125). The tabs offer their indicators with the same
 * rules, so a link from another page never opens a tab that refuses its figure.
 */
export type AnalyticsQuestion = 'relations' | 'groups' | 'gaps' | 'clusters' | 'standouts';

/** Fewest places a level needs for the Groups tab. */
export const MIN_GROUP_PLACES = 3;
/** Fewest places a level needs for the build to publish its neighbours (ADR-0086). */
export const MIN_CLUSTER_PLACES = 30;
/** Fewest places with both values for a pair of the Relations tab (the build's `RelationsStep.MinPlaces`). */
export const MIN_PAIR_PLACES = 30;

/** An indicator with the dataset it is in, as the catalog lists it. */
export interface Figure {
  readonly dataset: Pick<DatasetInfo, 'id' | 'indicators'>;
  readonly indicator: IndicatorDefinition;
}

/**
 * Whether the build tests the figure against every other one: the twin of `IndicatorPairs.NotTested` (a total follows
 * the population; a model, a code and a bound of a band are no measurement of their own).
 */
export function inRelations(f: Figure): boolean {
  return (
    f.indicator.aggregation !== 'sum' &&
    !isModelled(f.indicator) &&
    isAxisCandidate(f.indicator) &&
    offeredInPickers(f)
  );
}

/** Groups: any numeric indicator (a categorical one's codes are not quantities). */
export function inGroups(f: Pick<Figure, 'indicator'>): boolean {
  return isAxisCandidate(f.indicator);
}

/** Gaps: ranked indicators only (ADR-0048). */
export function inGaps(f: Pick<Figure, 'indicator'>): boolean {
  return isRanked(f.indicator);
}

/** Distance (ADR-0146): ranked indicators, as Gaps; the bounds of a band not on their own. No page links to it yet. */
export function inDistance(f: Figure): boolean {
  return isRanked(f.indicator) && offeredInPickers(f);
}

/** Clusters: numeric indicators, the bounds of a band not on their own. */
export function inClusters(f: Figure): boolean {
  return isAxisCandidate(f.indicator) && offeredInPickers(f);
}

/** Stand-outs: ranked, observed indicators (ADR-0087); {@link isControlDataset} leaves out the level's controls. */
export function inStandouts(f: Pick<Figure, 'indicator'>): boolean {
  return isRanked(f.indicator) && !isModelled(f.indicator);
}

/** The level on screen, as far as the tabs' rules need it. */
export interface QuestionLevel {
  /** How many of its places have a value of the figure. */
  readonly values: number;
  /** Whether the maps draw it (`CatalogStore.boundaryLevels`). */
  readonly drawn: boolean;
  /** Its stand-outs' controls (`standouts/<CC>/<level>.json`); empty: none, or not read. */
  readonly controls: readonly LinkControl[];
}

/**
 * The tabs worth a link from the figure at the level, in the order shown: those that offer it and have enough places.
 * The bounds of a band get none, nor does a population or an area in Groups and Gaps, where it says little.
 */
export function questionsFor(f: Figure, level: QuestionLevel): readonly AnalyticsQuestion[] {
  if (!offeredInPickers(f)) {
    return [];
  }
  const says = !isDenominator(f.indicator);
  const asked: readonly (readonly [AnalyticsQuestion, boolean])[] = [
    ['relations', inRelations(f) && level.drawn && level.values >= MIN_PAIR_PLACES],
    ['groups', inGroups(f) && says && level.values >= MIN_GROUP_PLACES],
    ['gaps', inGaps(f) && says && level.values >= MIN_INEQUALITY_PLACES],
    ['clusters', inClusters(f) && level.drawn && level.values >= MIN_CLUSTER_PLACES],
    [
      'standouts',
      inStandouts(f) &&
        level.values >= MIN_STANDOUT_PLACES &&
        level.controls.length > 0 &&
        !isControlDataset(f.dataset.id, level.controls),
    ],
  ];
  return asked.filter(([, can]) => can).map(([question]) => question);
}
