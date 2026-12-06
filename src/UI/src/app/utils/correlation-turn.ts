/**
 * The 3D correlation chart's first-draw turn (UX wave 2): one slow quarter turn around the vertical axis when the chart
 * is first drawn and motion is allowed, stopped by any input on the chart. echarts-gl has no public handle on its
 * camera, so the turn uses the grid's orbit control found on the chart (see {@link orbitControlOf}); without it there is
 * no turn and nothing else changes.
 */

/** What the turn needs of echarts-gl's orbit control (`OrbitControl` of `grid3D`). */
export interface OrbitControlLike {
  autoRotate: boolean;
  autoRotateSpeed: number;
  autoRotateAfterStill: number;
  getBeta(): number;
}

/** Degrees per second of the turn: a quarter in about 4.5 s. */
export const TURN_DEGREES_PER_SECOND = 20;
/** The turn gives up after this long, whatever happened (a redraw that reset the camera, a hidden tab). */
export const TURN_MAX_MS = 8_000;

/** Whether the camera has turned a quarter (90°) from where it started, either way. `beta` in degrees. */
export function quarterTurned(startBeta: number, beta: number): boolean {
  return Math.abs(beta - startBeta) >= 90;
}

function isOrbitControl(value: unknown): value is OrbitControlLike {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    typeof Reflect.get(value, 'getBeta') === 'function' &&
    typeof Reflect.get(value, 'autoRotateSpeed') === 'number' &&
    'autoRotate' in value
  );
}

/**
 * The orbit control of the chart's 3D grid: on an ECharts instance, its component views (`_componentsViews`), the
 * `grid3D` view's `_control`. Null when the chart has none (not drawn yet, or another ECharts or echarts-gl version).
 */
export function orbitControlOf(chart: object): OrbitControlLike | null {
  const views: unknown = Reflect.get(chart, '_componentsViews');
  if (!Array.isArray(views)) {
    return null;
  }
  for (const view of views as unknown[]) {
    const control: unknown =
      typeof view === 'object' && view !== null ? Reflect.get(view, '_control') : undefined;
    if (isOrbitControl(control)) {
      return control;
    }
  }
  return null;
}
