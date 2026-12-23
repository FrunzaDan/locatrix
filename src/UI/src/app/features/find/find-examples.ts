import { WrittenView } from '../../core/stores/country-content';
import { IndicatorRef } from '../../interfaces/catalog';
import { FindCondition, isOp, MAX_CONDITIONS, needsValue, writeCondition } from './find-query';

/**
 * The searches the Find places page offers before any condition, never from ids in the code: the country's ready-made
 * questions (its view `find-questions`, ADR-0104) at the finest level, else searches built from its featured indicators
 * (`CatalogStore.featured()`: KPIs, then rankings; UX wave 7, ADR-0080). Pure and tested.
 */

/** A search the page offers. A question has a title and may have a note; a featured one is named by its conditions. */
export interface ReadySearch {
  readonly title: string;
  readonly note: string;
  readonly conditions: readonly FindCondition[];
}

/**
 * The country's questions, in the file's order: the figures with the same `group` are one question's conditions (`refs`
 * its indicator, `op` the test, `number` what it is compared with), its title the view's text of that name and its note
 * the text `<group>-note`. A question with a condition that cannot be used here is left out whole: half of it would ask
 * something else.
 */
export function readyQuestions(
  view: WrittenView | undefined,
  usable: (condition: FindCondition) => boolean,
): ReadySearch[] {
  const groups = new Map<string, (FindCondition | null)[]>();
  for (const { group, refs, op, number } of view?.figures ?? []) {
    if (!group) {
      continue;
    }
    const ref = refs[0];
    const condition =
      ref && op && isOp(op) && (!needsValue(op) || number !== undefined)
        ? {
            datasetId: ref.datasetId,
            indicatorId: ref.indicatorId,
            op,
            ...(needsValue(op) ? { value: number } : {}),
          }
        : null;
    groups.set(group, [...(groups.get(group) ?? []), condition]);
  }
  return [...groups].flatMap(([group, all]) => {
    const conditions = all.filter((c) => c !== null && usable(c)) as FindCondition[];
    const title = view?.text(group) ?? '';
    return title && conditions.length === all.length && all.length <= MAX_CONDITIONS
      ? [{ title, note: view?.text(`${group}-note`) ?? '', conditions }]
      : [];
  });
}

/** The question a search is, whatever else it was given (a place to be near); undefined for a search of the reader's. */
export function questionOf(
  questions: readonly ReadySearch[],
  conditions: readonly FindCondition[],
): ReadySearch | undefined {
  const written = (list: readonly FindCondition[]) => list.map(writeCondition).join();
  return conditions.length === 0
    ? undefined
    : questions.find((q) => written(q.conditions) === written(conditions));
}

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
  const cond = (ref: IndicatorRef, op: FindCondition['op']): FindCondition => ({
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
