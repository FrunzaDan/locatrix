import type { PlaceResidual, ResidualClass, ResidualSense } from './correlation-residuals';
import { formatNumber } from '../../../core/i18n/format';

/**
 * Texts of "Above or below the trend" (wave 19, agent R, area `residuals`): class labels, tooltip lines and the map's
 * accessible name. With a direction on Y the words are better/worse than the trend predicts; without one only above or
 * below the trend, never better or worse.
 */

/**
 * "+1.4", "−1.4", and "0.0" for a value that rounds to zero at `decimals` (the sign of `formatDelta`); `format` writes the
 * size, with its unit.
 */
export function signed(
  value: number,
  decimals: number,
  format: (size: number) => string = (v) => formatNumber(v, decimals),
): string {
  const rounded = Number(value.toFixed(decimals));
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${format(Math.abs(rounded))}`;
}

/** What a side of the line means in words. */
export function residualSideText(sense: ResidualSense): string {
  switch (sense) {
    case 'better':
      return $localize`:Legend and tooltip of the residual map; Y has a direction and the place does better than the trend line predicts@@residuals.text.better:Better than the trend predicts`;
    case 'worse':
      return $localize`:Legend and tooltip of the residual map; Y has a direction and the place does worse than the trend line predicts@@residuals.text.worse:Worse than the trend predicts`;
    case 'above':
      return $localize`:Legend and tooltip of the residual map; the place's Y is above the trend line (no better or worse)@@residuals.text.above:Above the trend`;
    case 'below':
      return $localize`:Legend and tooltip of the residual map; the place's Y is below the trend line (no better or worse)@@residuals.text.below:Below the trend`;
    default:
      return $localize`:Legend and tooltip of the residual map; the place is near the trend line@@residuals.text.close:Close to the trend`;
  }
}

/** "0.5 to 1 SD", "2 SD or more", "within 0.5 SD". */
function rangeText(c: ResidualClass): string {
  const from = formatNumber(c.from, c.from % 1 === 0 ? 0 : 1);
  if (c.side === 'close') {
    const to = formatNumber(c.to, 1);
    return $localize`:Range of the class nearest the trend line in standard deviations (SD)@@residuals.text.within:within ${to}:sd: SD`;
  }
  if (c.to === Infinity) {
    return $localize`:Range of the farthest class from the trend line in standard deviations (SD)@@residuals.text.orMore:${from}:sd: SD or more`;
  }
  const to = formatNumber(c.to, c.to % 1 === 0 ? 0 : 1);
  return $localize`:Range of a class of distances from the trend line in standard deviations (SD)@@residuals.text.range:${from}:from: to ${to}:to: SD`;
}

/** The legend label of a class: "Better than the trend predicts: 1 to 2 SD", "Not named on the chart". */
export function residualClassLabel(c: ResidualClass): string {
  if (c.side === 'unnamed') {
    return $localize`:Legend of the residual map for sensitive data; the places the chart does not name as far from the trend@@residuals.text.unnamed:Not named on the chart as far from the trend`;
  }
  if (c.named) {
    const range = rangeText(c);
    return c.side === 'above'
      ? $localize`:Legend of the residual map for sensitive data; range such as 2 SD or more@@residuals.text.namedAbove:Named on the chart, above the trend (${range}:range:)`
      : $localize`:Legend of the residual map for sensitive data; range such as 2 SD or more@@residuals.text.namedBelow:Named on the chart, below the trend (${range}:range:)`;
  }
  return $localize`:Legend entry of the residual map; side such as Above the trend, range such as 1 to 2 SD@@residuals.text.classLabel:${residualSideText(c.sense)}:side:: ${rangeText(c)}:range:`;
}

/**
 * The tooltip lines of a place on the residual map: its side in words, with its distance in SD (none for sensitive
 * data, whose places are only named or not), then its Y and the Y the trend predicts.
 */
export function residualPlaceLines(
  shown: { readonly place: PlaceResidual; readonly cls: ResidualClass } | null,
  format: { readonly y: (v: number) => string; readonly sd: (v: number) => string },
  sensitive = false,
): string[] {
  if (!shown) {
    return [
      $localize`:Tooltip of a place without both values on the residual map@@residuals.text.noValue:At least one of the two values is missing`,
    ];
  }
  const { place, cls } = shown;
  const values = $localize`:Tooltip line of the residual map; the place's Y and the Y the trend line predicts at its X@@residuals.text.values:Y ${format.y(place.y)}:y:; the trend predicts ${format.y(place.expected)}:expected:`;
  const side = sensitive
    ? residualClassLabel(cls)
    : $localize`:Tooltip line of the residual map; side such as Above the trend, sd the distance from the trend in standard deviations@@residuals.text.sideSd:${residualSideText(cls.sense)}:side: (${format.sd(place.sd)}:sd: SD)`;
  return [side, values];
}

/** The accessible name of the residual map. */
export function residualMapLabel(yName: string, xName: string, level: string): string {
  return $localize`:Accessible name of the residual map; Y and X are indicator names, level such as county@@residuals.text.mapLabel:Map of how far each place (by ${level}:level:) is above or below the trend of ${yName}:y: against ${xName}:x:`;
}
