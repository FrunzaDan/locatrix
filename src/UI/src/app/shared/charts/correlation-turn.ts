/**
 * The 3D correlation chart's first-draw turn (UX wave 2): one slow quarter turn around the vertical axis when the chart
 * is first drawn and motion is allowed, stopped by any input on the chart. It uses only echarts-gl's public API: the
 * grid's `viewControl.autoRotate` options (set with `setOption`) to start and stop, and the `grid3dcamerachanged`
 * event, which reports the camera's `beta` and which also keeps the option model in step, so stopping never jumps the
 * camera back.
 */

/** The camera's start angle (degrees around the vertical axis) in the chart's `viewControl`. */
export const START_BETA = 35;
/** Degrees per second of the turn: a quarter in about 4.5 s. */
export const TURN_DEGREES_PER_SECOND = 20;
/** The turn gives up after this long, whatever happened (a redraw that reset the camera, a hidden tab). */
export const TURN_MAX_MS = 8_000;
/** echarts-gl's event for a camera change (public, see `grid3DChangeCamera` in echarts-gl). */
export const CAMERA_EVENT = 'grid3dcamerachanged';

/** Whether the camera has turned a quarter (90°) from where it started, either way. `beta` in degrees. */
export function quarterTurned(startBeta: number, beta: number): boolean {
  return Math.abs(beta - startBeta) >= 90;
}

/** The option update that starts (`on`) or stops the camera's own auto-rotate; never restarts after an input. */
export function turnOption(on: boolean): {
  grid3D: { viewControl: Record<string, number | boolean> };
} {
  return {
    grid3D: {
      viewControl: on
        ? { autoRotate: true, autoRotateSpeed: TURN_DEGREES_PER_SECOND, autoRotateAfterStill: 0 }
        : { autoRotate: false },
    },
  };
}

/** The `beta` of a camera event's payload, or null when it has none. */
export function betaOf(event: unknown): number | null {
  if (typeof event !== 'object' || event === null) {
    return null;
  }
  const beta: unknown = Reflect.get(event, 'beta');
  return typeof beta === 'number' && Number.isFinite(beta) ? beta : null;
}
