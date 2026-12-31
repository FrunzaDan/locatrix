import { ClustersTemplate } from '../../../core/config/country-content.constants';
import { indicatorKey, IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ClustersQuery, ClustersUrlState } from '../clusters-url-state';
import { ShownExample, shownExample } from '../example-gallery/example-cards';

/**
 * The Neighbours tab's examples (ADR-0145): which ones the tab can open, the link of each and the one the current view
 * is. Pure functions over `ContentStore.clustersTemplates`.
 */

/** The query parameters an example sets: all of the tab's keys (a key it leaves out is cleared: the tab's default). */
export function clustersTemplateParams(
  template: ClustersTemplate,
): Record<keyof ClustersQuery, string | null> {
  return {
    clind: indicatorKey(template.indicator),
    cllevel: template.level,
    clperiod: template.period ?? null,
    clp: null,
  };
}

/**
 * The examples the tab can open as they are: the indicator is one it offers (`options`), published at the example's
 * level, which is one the tab compares (`levels`), and at its period. Any other is hidden.
 */
export function availableClustersTemplates(
  templates: readonly ClustersTemplate[],
  options: readonly IndicatorOption[],
  levels: readonly GeoLevel[],
): ClustersTemplate[] {
  const byKey = new Map(options.map((o) => [o.key, o]));
  return templates.filter((t) => {
    const dataset = byKey.get(indicatorKey(t.indicator))?.dataset;
    return (
      !!dataset &&
      levels.includes(t.level) &&
      dataset.geoLevels.includes(t.level) &&
      (!t.period || dataset.periods.includes(t.period))
    );
  });
}

/**
 * The example the view is: the same indicator and level, and the example's period where it names one. The significance,
 * and a period it leaves out, may be anything: the reader moves them without leaving the example.
 */
export function matchingClustersTemplate(
  templates: readonly ClustersTemplate[],
  state: ClustersUrlState,
): ClustersTemplate | undefined {
  return templates.find(
    (t) =>
      indicatorKey(t.indicator) === state.indicator &&
      t.level === state.level &&
      (!t.period || t.period === state.period),
  );
}

/** The example whose notes the view keeps: about the same indicator, whatever the level, period and significance. */
export function shownClustersExample(
  templates: readonly ClustersTemplate[],
  state: ClustersUrlState,
): ShownExample<ClustersTemplate> | null {
  return shownExample(
    templates,
    matchingClustersTemplate(templates, state),
    (t) => indicatorKey(t.indicator) === state.indicator,
    state.level,
    clustersTemplateParams,
  );
}
