import { ColorScale } from '../colour/color-scale';

/**
 * A legend entry the reader points at (UX wave, legend hover highlight): a class of the scale (`index` into
 * `scale.classes`), the places without a value, or the coverage gaps (ADR-0027). The map then dims every other place.
 * The legend's `classHover` output has this shape (plus the class bounds, which the map does not need).
 */
export type MapHighlight =
  | { readonly kind: 'class'; readonly index: number }
  | { readonly kind: 'noData' }
  | { readonly kind: 'gap' }
  /** Places whose mapped value is exactly this one (a bivariate map's cell index, `y * 3 + x`). */
  | { readonly kind: 'value'; readonly value: number }
  | null;

/** A cell of the bivariate legend (`lx-bivariate-legend`'s `classHover`, thirds 0–2) as a highlight of its places. */
export function bivariateHighlight(
  cell: { readonly x: number; readonly y: number } | null,
): MapHighlight {
  return cell ? { kind: 'value', value: cell.y * 3 + cell.x } : null;
}

/** A MapLibre expression, kept free of the library's types (utils depend on interfaces only). */
export type MapExpression = readonly unknown[];

const COLOR: MapExpression = ['feature-state', 'color'];
const HAS_VALUE: MapExpression = ['==', ['typeof', ['feature-state', 'value']], 'number'];

/**
 * Whether a place belongs to the highlighted legend entry, as an expression over the feature-state the map sets on
 * every place (`color` as drawn, `value`): the class by its drawn colour (so a value on a class bound goes where its
 * colour went), a category by its code (categories may share a colour), no data and coverage gaps by the no-data colour
 * without or with a value. Null: nothing highlighted,
 * or an entry the scale does not have.
 */
export function highlightCondition(
  highlight: MapHighlight,
  scale: ColorScale,
  ink: (color: string) => string,
): MapExpression | null {
  if (!highlight) {
    return null;
  }
  if (highlight.kind === 'value') {
    return ['==', ['feature-state', 'value'], highlight.value];
  }
  if (highlight.kind === 'class') {
    const found = scale.classes[highlight.index];
    if (!found) {
      return null;
    }
    return scale.categorical
      ? ['==', ['feature-state', 'value'], found.from]
      : ['==', COLOR, ink(found.color)];
  }
  const noData: MapExpression = ['==', COLOR, ink(scale.noDataColor)];
  if (highlight.kind === 'noData') {
    return ['all', noData, ['!', HAS_VALUE]];
  }
  return scale.gap ? ['all', noData, HAS_VALUE] : null;
}

/** Fill opacity of the places outside a highlighted legend entry: faint, so the entry's places stand out. */
export const DIMMED_SHARE = 0.25;
/** Outline opacity of the places outside a highlighted legend entry. */
export const DIMMED_OUTLINE = 0.2;
