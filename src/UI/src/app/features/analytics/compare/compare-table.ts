import { ValueFlag } from '../../../shared/analytics/flags';
import { LineSeries } from '../../../shared/charts/line-chart/line-chart.component';

/** Place id → period → value, for the table under the chart. */
export function valueLookup(series: readonly LineSeries[]): Map<string, Map<string, number>> {
  return new Map(
    series.map((s) => [s.id, new Map(s.points.map((p) => [p.period, p.value]))] as const),
  );
}

/** Place id → period → the source's flag on that value (ADR-0009 amendment); only flagged values. */
export function flagLookup(series: readonly LineSeries[]): Map<string, Map<string, ValueFlag>> {
  return new Map(
    series.map(
      (s) =>
        [
          s.id,
          new Map(s.points.flatMap((p) => (p.flag ? [[p.period, p.flag] as const] : []))),
        ] as const,
    ),
  );
}
