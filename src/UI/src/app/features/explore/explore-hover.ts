import { formatPeriod } from '../../core/i18n/format';
import type { PlaceArtifact } from '../../interfaces/generated/artifacts';
import type { HoverTrend } from '../../shared/hover-card/hover-card';

/** How many of the latest periods the hover card's trend shows. */
export const TREND_PERIODS = 10;

/**
 * The trend on a place's hover card in Explore (idea 1): the place's own published series of the mapped indicator, from
 * its place file, its last {@link TREND_PERIODS} periods with a value. Null without the file, the indicator or at least
 * two values.
 */
export function placeTrend(
  file: PlaceArtifact | null,
  datasetId: string,
  indicatorId: string,
  periods = TREND_PERIODS,
): HoverTrend | null {
  const dataset = file?.datasets.find((d) => d.id === datasetId);
  const indicator = dataset?.indicators.find((i) => i.id === indicatorId);
  if (!dataset || !indicator) {
    return null;
  }
  const points = dataset.periods
    .map((period, i) => ({ period, value: indicator.values[i] }))
    .filter((p): p is { period: string; value: number } => typeof p.value === 'number')
    .slice(-periods);
  if (points.length < 2) {
    return null;
  }
  return {
    values: points.map((p) => p.value),
    label: `${formatPeriod(points[0].period)}–${formatPeriod(points.at(-1)!.period)}`,
  };
}
