/** A round step near `value` (1, 2, 3 or 5 times a power of ten), as ECharts picks its axis ticks. */
function roundStep(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const f = value / power;
  return (f < 1.5 ? 1 : f < 2.5 ? 2 : f < 4 ? 3 : f < 7 ? 5 : 10) * power;
}

/**
 * Whether a value axis fitted to `values` (ECharts `scale: true`, five steps) leaves out 0: a line's fall then looks
 * steeper than it is, and the chart says so.
 */
export function axisLeavesOutZero(values: readonly number[]): boolean {
  if (values.length === 0) {
    return false;
  }
  const min = values.reduce((a, b) => Math.min(a, b));
  const max = values.reduce((a, b) => Math.max(a, b));
  if (min <= 0 && max >= 0) {
    return false;
  }
  // The axis starts at the last round step before the values: at 0 when they come within one step of it.
  return min === max || Math.min(Math.abs(min), Math.abs(max)) >= roundStep((max - min) / 5);
}

/** Where an axis fitted to `values` starts: 0, or the last round step before the lowest when it leaves 0 out. */
export function axisFloor(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const min = values.reduce((a, b) => Math.min(a, b));
  const max = values.reduce((a, b) => Math.max(a, b));
  if (min === max || (min >= 0 && !axisLeavesOutZero(values))) {
    return min < 0 ? min : 0;
  }
  const step = roundStep((max - min) / 5);
  return Math.floor(min / step) * step;
}
