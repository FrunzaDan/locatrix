import { GroupsTemplate } from '../../../core/config/country-content.constants';
import { DatasetInfo, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ShownExample, shownExample } from '../example-gallery/example-cards';
import { GroupsQuery, GroupsUrlState } from '../groups-url-state';

/**
 * The Groups tab's examples (wave 19, agent G): which ones the catalog can show, the link of each and the one the
 * current view is. Pure functions over `ContentStore.groupsTemplates`.
 */

/** The grouping value of the URL (`gby`) for a template's grouping. */
export function templateBy(template: GroupsTemplate): string {
  return typeof template.by === 'string' ? template.by : indicatorKey(template.by.ref);
}

/** The grouping's period (`gbyperiod`), for a categorical grouping only. */
export function templateByPeriod(template: GroupsTemplate): string | null {
  return typeof template.by === 'string' ? null : template.by.period;
}

/** The query parameters an example sets: all of the tab's keys (absent ones cleared). */
export function groupsTemplateParams(
  template: GroupsTemplate,
): Record<keyof GroupsQuery, string | null> {
  return {
    gind: indicatorKey(template.indicator.ref),
    gperiod: template.indicator.period,
    glevel: template.level,
    gby: templateBy(template),
    gbyperiod: templateByPeriod(template),
    gvalues: template.perInhabitant ? 'capita' : null,
    gwithin: template.within ? '1' : null,
    gmatch: null,
  };
}

/**
 * The examples whose indicator (and grouping indicator) are in the catalog with their periods and level, and whose
 * level is one the tab offers.
 */
export function availableGroupsTemplates(
  templates: readonly GroupsTemplate[],
  datasets: readonly DatasetInfo[],
  levels: readonly GeoLevel[],
): GroupsTemplate[] {
  const has = (
    ref: { datasetId: string; indicatorId: string },
    period: string,
    level: GeoLevel,
  ) => {
    const dataset = datasets.find((d) => d.id === ref.datasetId);
    return (
      !!dataset &&
      dataset.geoLevels.includes(level) &&
      dataset.indicators.some((i) => i.id === ref.indicatorId) &&
      dataset.periods.includes(period)
    );
  };
  return templates.filter(
    (t) =>
      levels.includes(t.level) &&
      has(t.indicator.ref, t.indicator.period, t.level) &&
      (typeof t.by === 'string' || has(t.by.ref, t.by.period, t.level)),
  );
}

/** The example the view is exactly (indicator, period, level, grouping and its period, values, within); else undefined. */
export function matchingGroupsTemplate(
  templates: readonly GroupsTemplate[],
  state: GroupsUrlState,
): GroupsTemplate | undefined {
  return templates.find(
    (t) =>
      indicatorKey(t.indicator.ref) === state.indicator &&
      t.indicator.period === state.period &&
      t.level === state.level &&
      templateBy(t) === state.by &&
      templateByPeriod(t) === (typeof t.by === 'string' ? null : state.byPeriod) &&
      !!t.perInhabitant === (state.values === 'capita') &&
      !!t.within === state.within,
  );
}

/** The example whose notes the view keeps: the same indicator split by the same grouping, whatever the periods, level,
 * values and comparisons. */
export function shownGroupsExample(
  templates: readonly GroupsTemplate[],
  state: GroupsUrlState,
): ShownExample<GroupsTemplate> | null {
  return shownExample(
    templates,
    matchingGroupsTemplate(templates, state),
    (t) => indicatorKey(t.indicator.ref) === state.indicator && templateBy(t) === state.by,
    state.level,
    groupsTemplateParams,
  );
}
