import { BELOW_YELLOWS, ratingColor } from '../../../core/theme/palette';
import { Bounds, BoundaryFeature } from '../../../interfaces/geography';
import { ColorScale } from '../../../shared/colour/color-scale';
import { featureBounds } from '../../../shared/map/geometry';
import { SmallMapCircle } from '../../../shared/map/small-multiples/small-map';

/**
 * The colours of the Find places map (UX wave 7, ADR-0080): a place meeting every condition green, one failing a
 * condition pale yellow, one that cannot be told (a value missing) in the no-data grey. Nothing says better or worse,
 * so never red.
 */

/** The value of the place a search is made around: it is not tested. */
export const CENTRE_VALUE = -1;

/** A search around a place, as the map draws it. */
export interface FindCircle extends SmallMapCircle {
  readonly placeId: string;
}

/**
 * The value a place gets on the map: 1 meets all conditions, 0 fails one, {@link CENTRE_VALUE} the place searched
 * around; a place that cannot be told has none.
 */
export function mapValues(
  outcomes: ReadonlyMap<string, boolean | null>,
  centreId?: string,
): Map<string, number> {
  const values = new Map<string, number>();
  if (centreId !== undefined && !outcomes.has(centreId)) {
    values.set(centreId, CENTRE_VALUE);
  }
  for (const [id, outcome] of outcomes) {
    if (outcome !== null) {
      values.set(id, outcome ? 1 : 0);
    }
  }
  return values;
}

/** Light colours of the map: the match fill and the others'. */
export const MATCH_COLOR = ratingColor(0.6);
export const OTHER_COLOR = BELOW_YELLOWS[1];

/** A two-class scale for `lx-small-map` (`themedColor` gives both their dark counterparts). */
export function matchScale(noData: string): ColorScale {
  return {
    classes: [
      { color: OTHER_COLOR, from: 0, to: 0 },
      { color: MATCH_COLOR, from: 1, to: 1 },
    ],
    noDataColor: noData,
    colorFor: (value) => (value === undefined ? noData : value > 0 ? MATCH_COLOR : OTHER_COLOR),
    unranked: true,
  };
}

/** The boundaries that reach into the circle's box, so the map shows the area searched and not the whole country. */
export function featuresNear(
  features: readonly BoundaryFeature[],
  circle: SmallMapCircle,
): readonly BoundaryFeature[] {
  const [lng, lat] = circle.center;
  const dLat = circle.radiusKm / 111.2;
  const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const area: Bounds = [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
  return features.filter((f) => {
    const box = featureBounds(f);
    return (
      !!box && box[0] <= area[2] && box[2] >= area[0] && box[1] <= area[3] && box[3] >= area[1]
    );
  });
}
