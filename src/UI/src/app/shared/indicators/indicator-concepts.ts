import {
  DatasetInfo,
  IndicatorConcept,
  IndicatorDefinition,
  IndicatorRef,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { yearOf } from '../../core/data/observation-parts';

/**
 * Indicator concepts (ADR-0057): the catalog says which indicator is a population or an area (`concept`), so the web app
 * finds what "per inhabitant", "per km²" and the correlation dot size divide or size by without naming a dataset.
 * Every lookup is for one country (a level id may exist in several) and one level: only a dataset published at the
 * level offers its indicator there, so a level never borrows another level's population.
 */

/** The population concepts, preferred first: the usually resident population before the population by domicile. */
export const POPULATION_CONCEPTS: readonly IndicatorConcept[] = [
  'population.resident',
  'population.domicile',
];

/** An indicator carrying a concept, with its dataset. */
export interface ConceptIndicator {
  readonly ref: IndicatorRef;
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
}

/** Whether an indicator is itself a population or an area (it is never divided by one). */
export function isDenominator(indicator: IndicatorDefinition): boolean {
  return indicator.concept !== undefined;
}

/** The indicators of `concepts` published for the country at the level, in catalog order. */
export function conceptIndicatorsAt(
  datasets: readonly DatasetInfo[],
  concepts: readonly IndicatorConcept[],
  countryCode: string,
  level: GeoLevel,
): ConceptIndicator[] {
  return datasets.flatMap((dataset) =>
    dataset.countryCode === countryCode && dataset.geoLevels.includes(level)
      ? dataset.indicators
          .filter((i) => i.concept !== undefined && concepts.includes(i.concept))
          .map((indicator) => ({
            ref: { datasetId: dataset.id, indicatorId: indicator.id },
            dataset,
            indicator,
          }))
      : [],
  );
}

/** The year of the latest of `periods` in or before `year`; null when none is. */
function latestYearUpTo(periods: readonly string[], year: string): string | null {
  return (
    periods
      .map(yearOf)
      .filter((y) => y <= year)
      .sort()
      .at(-1) ?? null
  );
}

/**
 * The populations published for the country at the level, best first for a value of `period`: the one holding that
 * year (else the latest earlier year) first, a population with nothing in or before it last; then the resident
 * population before the one by domicile; then a published dataset before a partial or stale one (its build reported
 * problems); then catalog order. Without a period: by concept, status, then catalog order.
 */
export function populationsAt(
  datasets: readonly DatasetInfo[],
  countryCode: string,
  level: GeoLevel,
  period?: string | null,
): ConceptIndicator[] {
  const year = period ? yearOf(period) : null;
  return conceptIndicatorsAt(datasets, POPULATION_CONCEPTS, countryCode, level)
    .map((c, order) => ({
      c,
      order,
      held: year === null ? '' : (latestYearUpTo(c.dataset.periods, year) ?? ''),
      concept: POPULATION_CONCEPTS.indexOf(c.indicator.concept as IndicatorConcept),
      clean: c.dataset.status === 'published' ? 0 : 1,
    }))
    .sort(
      (a, b) =>
        (a.held === b.held ? 0 : a.held < b.held ? 1 : -1) ||
        a.concept - b.concept ||
        a.clean - b.clean ||
        a.order - b.order,
    )
    .map((r) => r.c);
}

/** The area in km² published for the country at the level (the first in catalog order); null when none is. */
export function areaAt(
  datasets: readonly DatasetInfo[],
  countryCode: string,
  level: GeoLevel,
): ConceptIndicator | null {
  return conceptIndicatorsAt(datasets, ['area.km2'], countryCode, level)[0] ?? null;
}
