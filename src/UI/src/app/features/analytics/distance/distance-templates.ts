import { DistancesTemplate } from '../../../core/config/country-content.constants';
import { indicatorKey, IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CHANGE, DistanceQuery, DistanceUrlState } from '../distance-url-state';
import { ShownExample, shownExample } from '../example-gallery/example-cards';

/**
 * The Distance tab's examples (ADR-0146): which ones the tab can open, the link of each and the one the current view is.
 * Pure functions over `ContentStore.distancesTemplates`.
 */

/** An example at the level of the distances, which the published one leaves out. */
export type DistanceExample = DistancesTemplate & { readonly level: GeoLevel };

/** The query parameters an example sets: all of the tab's keys (a key it leaves out is cleared: the tab's default). */
export function distanceTemplateParams(
  template: DistancesTemplate,
): Record<keyof DistanceQuery, string | null> {
  return {
    diind: indicatorKey(template.indicator),
    diperiod: template.period ?? null,
    difrom: template.from ?? null,
    dishow: template.show === 'change' ? CHANGE : null,
    dicity: null,
    ditowns: null,
  };
}

/** The examples the tab can open as they are: an indicator it offers (`options`), at periods its dataset has. */
export function availableDistanceExamples(
  templates: readonly DistancesTemplate[],
  options: readonly IndicatorOption[],
  level: GeoLevel | null,
): DistanceExample[] {
  const byKey = new Map(options.map((o) => [o.key, o]));
  return level === null
    ? []
    : templates.flatMap((t) => {
        const periods = byKey.get(indicatorKey(t.indicator))?.dataset.periods;
        const has = (p: string | undefined) => !p || !!periods?.includes(p);
        return periods && has(t.period) && has(t.from) ? [{ ...t, level }] : [];
      });
}

/** The example the view is exactly, whatever period is shown where it names none; else undefined. */
export function matchingDistanceExample(
  examples: readonly DistanceExample[],
  state: DistanceUrlState,
): DistanceExample | undefined {
  return examples.find(
    (t) =>
      indicatorKey(t.indicator) === state.indicator &&
      (!t.period || t.period === state.period) &&
      (t.from ?? null) === state.from &&
      (t.show === 'change') === (state.show === CHANGE) &&
      state.city === null &&
      !state.towns,
  );
}

/** The example whose notes the view keeps: about the same indicator, whatever else the reader has changed. */
export function shownDistanceExample(
  examples: readonly DistanceExample[],
  state: DistanceUrlState,
): ShownExample<DistanceExample> | null {
  return shownExample(
    examples,
    matchingDistanceExample(examples, state),
    (t) => indicatorKey(t.indicator) === state.indicator,
    null,
    distanceTemplateParams,
  );
}
