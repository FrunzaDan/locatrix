import { distanceKm } from '../../../shared/live/live-near';
import { Centre } from '../../../shared/map/place-centres';
import { FindPlace, findPlaces, FindResult, IndicatorValues } from '../find-conditions';
import { FindCondition, parseNumber } from '../find-query';

/**
 * "Near which place?": the condition of a search that keeps the places close to one place, pure and tested. A
 * distance is a straight line between two centres: where people live in each place, or the middle of a county's area
 * (`levelCentres`, ADR-0105). The place at the centre is not one of the results.
 */

/** The distances a search takes, in kilometres. */
export const MIN_KM = 5;
export const MAX_KM = 100;
export const DEFAULT_KM = 25;
/** A level with fewer places (regions) has no distance condition: its places are far too large to be "near". */
export const LEAST_PLACES = 20;

/** Within `km` of a place of the finest level. */
export interface NearCondition {
  readonly placeId: string;
  readonly km: number;
}

/** A `near` of the address that could not be used, named in a notice. */
export type NearProblem =
  | { readonly kind: 'near'; readonly text: string }
  | { readonly kind: 'near-place'; readonly text: string }
  | { readonly kind: 'near-level'; readonly text: string };

/** The condition as the address writes it: `<place id>:<km>`. */
export function writeNear(near: NearCondition): string {
  return `${near.placeId}:${near.km}`;
}

/** Whether a number of kilometres can be searched. */
export function usableKm(km: number | null): km is number {
  return km !== null && km >= MIN_KM && km <= MAX_KM;
}

/**
 * Reads `near`: a place that can be a centre and a distance. `centre` gives the current id of such a place (a former
 * id too, ADR-0023), or null; `offered` says whether the level has a distance condition.
 */
export function parseNear(
  text: string | null | undefined,
  context: { readonly offered: boolean; readonly centre: (id: string) => string | null },
): { readonly near: NearCondition | null; readonly problems: readonly NearProblem[] } {
  if (!text) {
    return { near: null, problems: [] };
  }
  const drop = (kind: NearProblem['kind']) => ({ near: null, problems: [{ kind, text }] });
  const [id, number, ...rest] = text.split(':');
  const km = parseNumber(number);
  if (!id || rest.length > 0 || !usableKm(km)) {
    return drop('near');
  }
  if (!context.offered) {
    return drop('near-level');
  }
  const placeId = context.centre(id);
  return placeId === null
    ? drop('near-place')
    : { near: { placeId, km: Math.round(km * 10) / 10 }, problems: [] };
}

/** Every place's distance from the centre, in km; a place without a centre has none. */
export type Distances = ReadonlyMap<string, number>;

/** The straight-line distances of the places from a centre, by their own centres. */
export function distancesFrom(
  [lng, lat]: Centre,
  places: readonly FindPlace[],
  centres: ReadonlyMap<string, Centre>,
): Distances {
  return new Map(
    places.flatMap((p) => {
      const centre = centres.get(p.id);
      return centre ? [[p.id, distanceKm(lat, lng, centre[1], centre[0])] as const] : [];
    }),
  );
}

/** The result of a search around a place, with how many places lie within the distance. */
export interface NearResult extends FindResult {
  readonly within: number;
}

/**
 * Tests the places within the distance against the conditions. A place farther away fails; one without a position is
 * unknown unless a condition already fails; the centre itself is left out.
 */
export function findNear(
  places: readonly FindPlace[],
  near: NearCondition,
  distances: Distances,
  conditions: readonly FindCondition[],
  data: readonly IndicatorValues[],
): NearResult {
  const others = places.filter((p) => p.id !== near.placeId);
  const inside = others.filter((p) => (distances.get(p.id) ?? Infinity) <= near.km);
  const unplaced = others.filter((p) => !distances.has(p.id));
  const found = findPlaces(inside, conditions, data);
  const apart = findPlaces(unplaced, conditions, data).outcomes;
  const outcomes = new Map<string, boolean | null>(others.map((p) => [p.id, false]));
  for (const [id, outcome] of found.outcomes) {
    outcomes.set(id, outcome);
  }
  for (const [id, outcome] of apart) {
    outcomes.set(id, outcome === false ? false : null);
  }
  const unknown = others.filter((p) => outcomes.get(p.id) === null).map((p) => p.id);
  return { ...found, outcomes, unknown, within: inside.length };
}
