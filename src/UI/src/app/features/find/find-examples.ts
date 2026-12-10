import { IndicatorRef } from '../../interfaces/catalog';
import { FindCondition, FindOp } from './find-query';

/**
 * The example searches of the Find places page's empty state (UX wave 7, ADR-0080), built from the country's featured
 * indicators (`CatalogStore.featured()`: KPIs, then rankings), never from ids in the code. Pure and tested.
 */

/** What the examples need to know of an indicator at the level. */
export interface ExampleIndicator {
  /** Whether the page offers it at the level (ranked, observed, published there). */
  readonly offered: boolean;
  /** Whether the country's value is published (the country's level is among the dataset's). */
  readonly country: boolean;
  /** Whether the parents' values are published (their level is among the dataset's). */
  readonly parent: boolean;
}

/**
 * Up to three searches: the first featured indicator in its highest tenth; the second above the country's value (else
 * in its lowest tenth); the first above its parent's value and the third in its lowest tenth (else the third alone).
 * Only indicators offered at the level; each featured indicator once in the list of candidates.
 */
export function exampleSearches(
  featured: readonly IndicatorRef[],
  facts: (ref: IndicatorRef) => ExampleIndicator,
): FindCondition[][] {
  const seen = new Set<string>();
  const picks = featured.filter((ref) => {
    const key = `${ref.datasetId}/${ref.indicatorId}`;
    if (seen.has(key) || !facts(ref).offered) {
      return false;
    }
    seen.add(key);
    return true;
  });
  const cond = (ref: IndicatorRef, op: FindOp): FindCondition => ({
    datasetId: ref.datasetId,
    indicatorId: ref.indicatorId,
    op,
  });
  const examples: FindCondition[][] = [];
  const [a, b, c] = picks;
  if (a) {
    examples.push([cond(a, 'top-tenth')]);
  }
  if (b) {
    examples.push([cond(b, facts(b).country ? 'gt-country' : 'bottom-tenth')]);
  }
  if (a && c) {
    examples.push(
      facts(a).parent ? [cond(a, 'gt-parent'), cond(c, 'bottom-tenth')] : [cond(c, 'bottom-tenth')],
    );
  } else if (a && b) {
    examples.push([cond(a, 'top-tenth'), cond(b, 'top-tenth')]);
  }
  return examples;
}
