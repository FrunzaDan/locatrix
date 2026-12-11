import type { EntityDetail } from './entity-panel.component';

/**
 * The published value behind the panel's number in the period shown, for its "Details" button (ADR-0084): the number
 * itself, or, when the map shows a computed value (a % change, ADR-0030), the place's published value in that period
 * from its series, with its source flag. Undefined when the place has none there.
 */
export function publishedValueAt(
  detail: Pick<EntityDetail, 'value' | 'flag' | 'series' | 'seriesUnit'>,
  period: string | undefined,
): {
  readonly value: number | undefined;
  readonly coverageGap: boolean;
  readonly flag: string | null;
} {
  if (!detail.seriesUnit) {
    return {
      value: detail.value,
      coverageGap: !!detail.flag?.coverageGap,
      flag: detail.flag?.code ?? null,
    };
  }
  const point = detail.series[0]?.points.find((p) => p.period === period);
  return {
    value: point?.value,
    coverageGap: !!point?.flag?.coverageGap,
    flag: point?.flag?.code ?? null,
  };
}
