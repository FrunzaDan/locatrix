import {
  CorrelationTemplate,
  CorrelationTemplateAxis,
} from '../../../core/config/country-content.constants';
import { DatasetInfo, IndicatorDefinition, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CorrelationUrlState } from '../analytics-url-state';
import { isAxisCandidate, mayCombine } from '../../../shared/indicators/indicator-traits';

/**
 * The templates the catalog can show: every indicator (two, or three for a 3D template) published, each period among its dataset's periods, and the
 * level one with boundaries that both datasets publish. Order is kept. Whether the period has values at that level is
 * checked against the published data by `correlation-examples.published.spec.ts`. A template with a categorical axis, or pairing justice with
 * civic data (ADR-0048), is never shown. A computed axis (ADR-0092) needs its second indicator published at the level and
 * period too, and counts in the pairing rule; a % change start must be a period of its axis's dataset.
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
  const indicatorOf = (ref: CorrelationTemplateAxis['ref']) =>
    byId.get(ref.datasetId)?.indicators.find((i) => i.id === ref.indicatorId);
  const combineUsable = (axis: CorrelationTemplateAxis, level: GeoLevel) => {
    const c = axis.combine;
    if (!c) {
      return true;
    }
    const a = indicatorOf(axis.ref);
    const b = indicatorOf(c.with);
    return (
      usable({ ref: c.with, period: c.period ?? axis.period }, level) &&
      (c.op !== 'minus' || (!!a && !!b && a.unit === b.unit))
    );
  };
  // ADR-0048: no categorical axis, and never justice data with civic data, in any template (B of a computed axis too).
  const allowed = (t: CorrelationTemplate) => {
    const axes = [t.x, t.y, ...(t.z ? [t.z] : [])];
    const own = axes.map((a) => indicatorOf(a.ref));
    const withs: (IndicatorDefinition | undefined)[] = axes.flatMap((a) =>
      a.combine ? [indicatorOf(a.combine.with)] : [],
    );
    return [...own, ...withs].every((i) => isAxisCandidate(i)) && mayCombine([...own, ...withs]);
  };
  const hasPeriod = (axis: CorrelationTemplateAxis, period: string | undefined) =>
    !period || !!byId.get(axis.ref.datasetId)?.periods.includes(period);
  return templates.filter(
    (t) =>
      levels.includes(t.level) &&
      usable(t.x, t.level) &&
      usable(t.y, t.level) &&
      hasPeriod(t.y, t.yFrom) &&
      hasPeriod(t.x, t.xFrom) &&
      (!t.z || usable(t.z, t.level)) &&
      [t.x, t.y, ...(t.z ? [t.z] : [])].every((a) => combineUsable(a, t.level)) &&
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

/** A computed axis as a view has it (ADR-0092): the operation, B's key and B's period (null: not known, any matches). */
export interface ViewCombine {
  readonly op: string;
  readonly with: string;
  readonly period: string | null;
}

/** What a view computes beyond the published values: % change starts (ADR-0030) and computed axes (ADR-0092). */
export interface ViewComputed {
  readonly xFrom: string | null;
  readonly yFrom: string | null;
  readonly x: ViewCombine | null;
  readonly y: ViewCombine | null;
  readonly z: ViewCombine | null;
}

/** A template's computed axes, B's period said in full (the axis's own when the template gives none). */
export function templateComputed(template: CorrelationTemplate): ViewComputed {
  const combine = (axis: CorrelationTemplateAxis | undefined): ViewCombine | null =>
    axis?.combine
      ? {
          op: axis.combine.op,
          with: indicatorKey(axis.combine.with),
          period: axis.combine.period ?? axis.period,
        }
      : null;
  return {
    xFrom: template.xFrom ?? null,
    yFrom: template.yFrom ?? null,
    x: combine(template.x),
    y: combine(template.y),
    z: combine(template.z),
  };
}

function sameCombine(t: ViewCombine | null, v: ViewCombine | null | undefined): boolean {
  return (
    (!t && !v) ||
    (!!t &&
      !!v &&
      t.op === v.op &&
      t.with === v.with &&
      (v.period === null || v.period === t.period))
  );
}

/**
 * The template the panel shows right now: the first whose axes, periods, level, % change starts and computed axes all
 * equal the resolved state (`computed`; what it leaves out is none), so its notes stay while the view is the template's
 * (also from a shared link) and go as soon as anything changes. The third axis counts only for a 3D template (the 2D
 * tab passes `z` through without using it).
 */
export function matchingTemplate(
  templates: readonly CorrelationTemplate[],
  state: CorrelationUrlState,
  computed: Partial<ViewComputed> = {},
): CorrelationTemplate | null {
  return (
    templates.find((t) => {
      const s = templateState(t);
      const c = templateComputed(t);
      return (
        s.x === state.x &&
        s.xPeriod === state.xPeriod &&
        s.y === state.y &&
        s.yPeriod === state.yPeriod &&
        s.level === state.level &&
        c.yFrom === (computed.yFrom ?? null) &&
        c.xFrom === (computed.xFrom ?? null) &&
        sameCombine(c.x, computed.x) &&
        sameCombine(c.y, computed.y) &&
        (!t.z || (s.z === state.z && s.zPeriod === state.zPeriod && sameCombine(c.z, computed.z)))
      );
    }) ?? null
  );
}

/** The query parameters of one axis's computed value (ADR-0092), B's period said in full. */
function combineParams(key: 'x' | 'y' | 'z', axis: CorrelationTemplateAxis | undefined) {
  const c = axis?.combine;
  return c
    ? {
        [`${key}op`]: c.op,
        [`${key}with`]: indicatorKey(c.with),
        [`${key}withperiod`]: c.period ?? axis.period,
      }
    : {};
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
    ...(template.xFrom ? { xfrom: template.xFrom } : {}),
    ...(template.yFrom ? { yfrom: template.yFrom } : {}),
    ...(template.z ? { z: indicatorKey(template.z.ref), zperiod: template.z.period } : {}),
    ...combineParams('x', template.x),
    ...combineParams('y', template.y),
    ...combineParams('z', template.z),
  };
}
