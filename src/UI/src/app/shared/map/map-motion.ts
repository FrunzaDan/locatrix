import { IconName } from '../../core/config/icons.constants';
import { OverlayGeometry, SceneInfo } from '../../interfaces/catalog';
import { ColorScale } from '../colour/color-scale';
import { indicatorIcon } from '../indicators/topic-icons';
import { pointRadius } from './overlay-format';
import { oldestFirst } from '../analytics/period-range';

/**
 * Small decisions behind the maps' motion and pictures (UX wave 2, agent E). Motion here never carries meaning: what
 * it shows is also there without it, and every caller skips it under `prefers-reduced-motion: reduce`.
 */

/** How long the old fill colours fade into the new ones after an indicator, period or values change (ms). */
export const FILL_FADE_MS = 280;

/** Whether the user asked the system for less motion (false where there is no window, e.g. in a server render). */
export function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

/** The icon of an overlay's geometry (points, lines or areas), shown next to its name with the category's icon. */
export function geometryIcon(geometry: OverlayGeometry): IconName {
  switch (geometry) {
    case 'point':
      return 'location_on';
    case 'line':
      return 'polyline';
    default:
      return 'pentagon';
  }
}

/**
 * Where `period` sits among `periods` (latest first, as the period select lists them), from 0 (the oldest) to 1
 * (the newest), for the marker on the period player's track; null when there is no track to draw (fewer than two
 * periods) or the period is not among them.
 */
export function periodPosition(
  periods: readonly string[],
  period: string | null | undefined,
): number | null {
  if (periods.length < 2 || period == null) {
    return null;
  }
  const at = oldestFirst(periods).indexOf(period);
  return at < 0 ? null : at / (periods.length - 1);
}

/**
 * The diameter (px) a new live event's ring starts from: the drawn point's own size (its magnitude over `domain`, as
 * the map sizes it), so a bigger event's ring starts bigger. An event without a magnitude starts from the smallest.
 */
export function pulseDiameter(
  magnitude: number | null | undefined,
  domain: readonly [number, number],
): number {
  const value = magnitude != null && Number.isFinite(magnitude) ? magnitude : domain[0];
  return Math.round(2 * pointRadius(value, domain));
}

/**
 * The pictures of a scene's card: its fill indicator's icon and, when it compares two, the second's (one icon when both
 * have the same). `categories` maps dataset ids to catalog categories.
 */
export function sceneIcons(
  scene: SceneInfo,
  categories: ReadonlyMap<string, string>,
): readonly IconName[] {
  const { fill, compare } = scene.view;
  return [
    ...new Set(
      (compare ? [fill, compare] : [fill]).map((v) =>
        indicatorIcon(v.indicatorId, categories.get(v.datasetId), v.datasetId),
      ),
    ),
  ];
}

/** A legend entry: a class by its index in the scale, the places without data, or the coverage gaps. */
export type LegendEntry = `c${number}` | 'noData' | 'gap';

/**
 * The legend entry of the place under the pointer, so the legend can mark where that place falls: a coverage gap,
 * no data, or the class whose colour the map draws for its value (the same match the legend's own highlight uses). Two
 * categories may share a colour (those past the palette's slots), so a category is found by its code.
 */
export function legendEntryOf(
  scale: ColorScale,
  value: number | undefined,
  gap: boolean,
): LegendEntry {
  if (gap) {
    return 'gap';
  }
  if (value === undefined || !Number.isFinite(value)) {
    return 'noData';
  }
  const color = scale.colorFor(value);
  const at = scale.classes.findIndex((c) =>
    scale.categorical ? c.from === value : c.color === color,
  );
  return at < 0 ? 'noData' : `c${at}`;
}
