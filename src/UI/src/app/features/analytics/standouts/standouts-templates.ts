import { StandoutsTemplate } from '../../../core/config/country-content.constants';
import { indicatorKey, IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ShownExample, shownExample } from '../example-gallery/example-cards';
import { StandoutsQuery, StandoutsUrlState } from '../standouts-url-state';

/**
 * The Stand-outs tab's examples (ADR-0145): which ones the tab can open, the link of each and the one the current view
 * is. Pure functions over `ContentStore.standoutsTemplates`.
 */

/** The query parameters an example sets: all of the tab's keys. Always the latest period, no place picked out. */
export function standoutsTemplateParams(
  template: StandoutsTemplate,
): Record<keyof StandoutsQuery, string | null> {
  return {
    soind: indicatorKey(template.indicator),
    solevel: template.level,
    soperiod: null,
    sodir: template.direction ?? null,
    soplace: null,
  };
}

/**
 * The examples the tab can open as they are: the indicator is one it offers (`options`) and its dataset can be fitted
 * at the example's level (`fittableLevels`: a level with controls, none of them from that dataset). Any other is hidden.
 */
export function availableStandoutsTemplates(
  templates: readonly StandoutsTemplate[],
  options: readonly IndicatorOption[],
  fittableLevels: (dataset: IndicatorOption['dataset']) => readonly GeoLevel[],
): StandoutsTemplate[] {
  const byKey = new Map(options.map((o) => [o.key, o]));
  return templates.filter((t) => {
    const dataset = byKey.get(indicatorKey(t.indicator))?.dataset;
    return !!dataset && fittableLevels(dataset).includes(t.level);
  });
}

/**
 * The example the view is: the same indicator and level, and the example's list where it names one. The period and the
 * place, which an example never names, may be anything: the reader moves them without leaving the example.
 */
export function matchingStandoutsTemplate(
  templates: readonly StandoutsTemplate[],
  state: StandoutsUrlState,
): StandoutsTemplate | undefined {
  return templates.find(
    (t) =>
      indicatorKey(t.indicator) === state.indicator &&
      t.level === state.level &&
      (!t.direction || t.direction === state.direction),
  );
}

/** The example whose notes the view keeps: about the same indicator, whatever the level, period, list and place. */
export function shownStandoutsExample(
  templates: readonly StandoutsTemplate[],
  state: StandoutsUrlState,
): ShownExample<StandoutsTemplate> | null {
  return shownExample(
    templates,
    matchingStandoutsTemplate(templates, state),
    (t) => indicatorKey(t.indicator) === state.indicator,
    state.level,
    standoutsTemplateParams,
  );
}
