import { ExpressionSpecification } from 'maplibre-gl';
import { ColorScale } from '../../colour/color-scale';
import { DIMMED_SHARE } from '../map-highlight';
import { ColorTheme, mapInk } from '../../../core/theme/palette';
import { sameBoundaries } from './map-sources';
import { MapBoundaries } from './map-types';

/**
 * How the places are painted: fill opacity, outlines, the coverage-gap hatching, and when their colours (feature-state)
 * must be set again or fade in. Pure functions; {@link PlaceLayers} puts them on the map.
 */

/**
 * Fill opacity, a little stronger on the place under the pointer (feature-state `hover`); none without a fill. With a
 * highlighted legend entry (`highlighted`, a paint condition), its places a little stronger and the others faint.
 */
export function fillOpacityPaint(
  opacity: number,
  highlighted: ExpressionSpecification | null,
): ExpressionSpecification | number {
  if (opacity <= 0) {
    return 0;
  }
  if (highlighted) {
    // The entry's places a little stronger, the others faint; the place under the pointer keeps its own strength.
    return [
      'case',
      highlighted,
      Math.min(opacity + 0.3, 1),
      ['boolean', ['feature-state', 'hover'], false],
      opacity,
      opacity * DIMMED_SHARE,
    ] as ExpressionSpecification;
  }
  return [
    'case',
    ['boolean', ['feature-state', 'hover'], false],
    Math.min(opacity + 0.2, 1),
    opacity,
  ] as ExpressionSpecification;
}

/**
 * A paint value for the place under the pointer only (feature-state `hover`), 0 for all others. Never a filter instead:
 * `setFilter` makes MapLibre parse every tile of the source again, and the pointer crosses many places a second.
 */
export function onlyHovered(value: number): ExpressionSpecification {
  return ['case', ['boolean', ['feature-state', 'hover'], false], value, 0];
}

/** More places than this and their outlines are a net over the whole map when the country is in view. */
const MANY_OUTLINES = 200;

/**
 * How strongly the areas' own marks show: as usual, or behind circles (ADR-0134) as a backdrop to find one's way by. The
 * hatching stays, fainter: a circle cannot say that its value is a coverage gap. The outlines of thousands of places would
 * hide the circles far out, so they come in with the zoom (the larger level's outlines stay).
 */
export function backdropPaint(circles: number) {
  if (circles === 0) {
    return { line: 1, gap: 1, dot: 0.9 };
  }
  const line =
    circles > MANY_OUTLINES
      ? (['interpolate', ['linear'], ['zoom'], 7.5, 0, 9.5, 0.45] as ExpressionSpecification)
      : 0.45;
  return { line, gap: 0.5, dot: 0 };
}

/**
 * Paint of the places' outlines in `color` (already drawn in the theme). Tinted: the place's colour (feature-state),
 * offset inward by half the width; ring winding is normalised by the tilers (exterior rings clockwise on screen), so a
 * positive offset lies inside.
 */
export function outlinePaint(color: string, width: number, tint: boolean) {
  if (!tint) {
    return { 'line-color': color, 'line-width': width, 'line-offset': 0 };
  }
  return {
    'line-color': ['coalesce', ['feature-state', 'color'], color] as ExpressionSpecification,
    'line-width': width,
    'line-offset': width / 2,
  };
}

/**
 * The hatching of coverage-gap places (ADR-0027): grey 45° lines on transparent, 8 × 8 px, tiling seamlessly, so the
 * no-data fill shows between them (dark grey in light, light grey in dark: {@link mapInk}). Texture, not a colour: it
 * stays apart from every class colour.
 */
export function hatchImage(theme: ColorTheme = 'light'): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  const ink = mapInk(theme).hatch;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // One-pixel-wide anti-diagonal, wrapping around the tile edges.
      if ((x + y) % size === 0 || (x + y + 1) % size === 0) {
        const i = (y * size + x) * 4;
        data.set([r, g, b, (x + y) % size === 0 ? 0xff : 0x80], i);
      }
    }
  }
  return { width: size, height: size, data };
}

/** What the places' colours and values (feature-state) are computed from. */
export interface PlaceStates {
  readonly boundaries: MapBoundaries;
  readonly values: ReadonlyMap<string, number>;
  readonly scale: ColorScale;
  readonly theme: ColorTheme;
}

/**
 * Whether new colours should fade in from the old ones: the same places already coloured (not the first draw, not a new
 * level or theme), a fill that shows, and new values or a new scale.
 */
export function fadeWanted(
  before: PlaceStates | null,
  now: PlaceStates,
  fillOpacity: number,
): boolean {
  return (
    before !== null &&
    fillOpacity > 0 &&
    sameBoundaries(before.boundaries, now.boundaries) &&
    before.theme === now.theme &&
    (before.values !== now.values || before.scale !== now.scale)
  );
}

/** Whether the places' feature-state set from `before` still holds for `now` (same inputs, by identity). */
export function sameStates(before: PlaceStates | null, now: PlaceStates): boolean {
  return (
    before !== null &&
    sameBoundaries(before.boundaries, now.boundaries) &&
    before.values === now.values &&
    before.scale === now.scale &&
    before.theme === now.theme
  );
}
