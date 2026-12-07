import {
  CorrelationTemplate,
  CorrelationTemplateAxis,
} from '../../../core/config/country-content.constants';
import { DatasetInfo, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CorrelationUrlState } from '../analytics-url-state';
import { isAxisCandidate, mayCombine } from '../../../shared/indicators/indicator-traits';

/**
 * The templates the catalog can show: every indicator (two, or three for a 3D template) published, each period among its dataset's periods, and the
 * level one with boundaries that both datasets publish. Order is kept. Whether the period has values at that level is
 * checked against the published data by `correlation-examples.published.spec.ts`. A template with a categorical axis, or pairing justice with
 * civic data (ADR-0048), is never shown.
 */
export function availableTemplates(
  templates: readonly CorrelationTemplate[],
  datasets: readonly DatasetInfo[],
  levels: readonly GeoLevel[],
): CorrelationTemplate[] {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const usable = (axis: CorrelationTemplateAxis, level: GeoLevel) => {
    const dataset = byId.get(axis.ref.datasetId);
    return (
      !!dataset &&
      dataset.indicators.some((i) => i.id === axis.ref.indicatorId) &&
      dataset.periods.includes(axis.period) &&
      dataset.geoLevels.includes(level)
    );
  };
  const indicatorOf = (axis: CorrelationTemplateAxis) =>
    byId.get(axis.ref.datasetId)?.indicators.find((i) => i.id === axis.ref.indicatorId);
  // ADR-0048: no categorical axis, and never justice data with civic data, in any template.
  const allowed = (t: CorrelationTemplate) => {
    const axes = [t.x, t.y, ...(t.z ? [t.z] : [])].map(indicatorOf);
    return axes.every((i) => isAxisCandidate(i)) && mayCombine(axes);
  };
  return templates.filter(
    (t) =>
      levels.includes(t.level) &&
      usable(t.x, t.level) &&
      usable(t.y, t.level) &&
      (!t.yFrom || !!byId.get(t.y.ref.datasetId)?.periods.includes(t.yFrom)) &&
      (!t.z || usable(t.z, t.level)) &&
      allowed(t),
  );
}

/** The correlation state a template sets. */
export function templateState(template: CorrelationTemplate): CorrelationUrlState {
  return {
    x: indicatorKey(template.x.ref),
    xPeriod: template.x.period,
    y: indicatorKey(template.y.ref),
    yPeriod: template.y.period,
    level: template.level,
    z: template.z ? indicatorKey(template.z.ref) : null,
    zPeriod: template.z?.period ?? null,
  };
}

/** Whether a template is for the 3D tab (it has a third indicator). */
export function isTemplate3d(template: CorrelationTemplate): boolean {
  return !!template.z;
}

/**
 * The template the panel shows right now: the first whose axes, periods, level and start of Y's % change (`yFrom`,
 * null for none) all equal the resolved state, so its notes stay while the view is the template's (also from a shared
 * link) and go as soon as anything changes. The third axis counts only for a 3D template (the 2D tab passes `z`
 * through without using it).
 */
export function matchingTemplate(
  templates: readonly CorrelationTemplate[],
  state: CorrelationUrlState,
  yFrom: string | null = null,
): CorrelationTemplate | null {
  return (
    templates.find((t) => {
      const s = templateState(t);
      return (
        s.x === state.x &&
        s.xPeriod === state.xPeriod &&
        s.y === state.y &&
        s.yPeriod === state.yPeriod &&
        s.level === state.level &&
        (t.yFrom ?? null) === yFrom &&
        (!t.z || (s.z === state.z && s.zPeriod === state.zPeriod))
      );
    }) ?? null
  );
}

/**
 * Query parameters of a link that opens the template on its correlation tab (2D, or 3D with `z`); other parameters
 * are kept.
 */
export function templateQueryParams(template: CorrelationTemplate): Record<string, string> {
  return {
    tab: template.z ? 'correlation3d' : 'correlation',
    x: indicatorKey(template.x.ref),
    xperiod: template.x.period,
    y: indicatorKey(template.y.ref),
    yperiod: template.y.period,
    level: template.level,
    ...(template.yFrom ? { yfrom: template.yFrom } : {}),
    ...(template.z ? { z: indicatorKey(template.z.ref), zperiod: template.z.period } : {}),
  };
}
