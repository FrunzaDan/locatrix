import { percentChanges } from './computed-values';
import { MeasuredValues } from './coverage-gaps';
import { GroupStats, groupStats } from './groups';
import { SpanBreaks } from './series-breaks';
import { brokenPlaces } from './value-view-change';

/**
 * Places sorted by their distance from the nearest large city (ADR-0146): the bands, who is in each, and each band's
 * middle place and middle half. Pure functions of the Analytics "Distance" tab, which words the results.
 */

/** One band of distances, in km: `from` is in it, `to` starts the next one; `to` null: and over. */
export interface DistanceBand {
  readonly from: number;
  readonly to: number | null;
}

/** The bands, nearest first: narrow where most changes, wide where places are few. The one place they are declared. */
export const DISTANCE_BANDS: readonly DistanceBand[] = [
  { from: 0, to: 10 },
  { from: 10, to: 15 },
  { from: 15, to: 20 },
  { from: 20, to: 25 },
  { from: 25, to: 30 },
  { from: 30, to: 40 },
  { from: 40, to: 60 },
  { from: 60, to: null },
];

/** Fewest places with a value for a band to be drawn. */
export const MIN_BAND_PLACES = 5;

/** The index of the band a distance falls in; null for no distance. */
export function bandOf(km: number | undefined): number | null {
  if (km === undefined || !Number.isFinite(km) || km < 0) {
    return null;
  }
  return DISTANCE_BANDS.findIndex((b) => km >= b.from && (b.to === null || km < b.to));
}

/** What the published distances say of the places. */
export interface Distances {
  readonly km: ReadonlyMap<string, number>;
  /** Place id → the code of its nearest large city; a large city has its own. */
  readonly city: ReadonlyMap<string, number>;
}

/** Which places are asked for. */
export interface DistanceChoice {
  /** The code of one city: only the places nearest to it; null: every place. */
  readonly city: number | null;
  /** Whether towns are taken too. */
  readonly towns: boolean;
  /** Whether a place is a town. */
  readonly isTown: (id: string) => boolean;
}

/** The places in their bands, and those in none, each counted once. */
export interface BandedPlaces {
  /** The ids of each band of {@link DISTANCE_BANDS}, in the order given. */
  readonly bands: readonly (readonly string[])[];
  /** The large cities themselves: never in a band. */
  readonly large: readonly string[];
  /** Towns left out by the choice. */
  readonly towns: readonly string[];
  /** Places without a published distance. */
  readonly unplaced: readonly string[];
}

/** Sorts `ids` into the bands. A large city is its own nearest one: at no distance from it (0, or none published). */
export function bandPlaces(
  ids: Iterable<string>,
  distances: Distances,
  choice: DistanceChoice,
): BandedPlaces {
  const bands: string[][] = DISTANCE_BANDS.map(() => []);
  const large: string[] = [];
  const towns: string[] = [];
  const unplaced: string[] = [];
  for (const id of ids) {
    const city = distances.city.get(id);
    if (choice.city !== null && city !== choice.city) {
      continue;
    }
    const km = distances.km.get(id);
    const band = bandOf(km);
    if (city !== undefined && (km === undefined || km === 0)) {
      large.push(id);
    } else if (!choice.towns && choice.isTown(id)) {
      towns.push(id);
    } else if (band === null) {
      unplaced.push(id);
    } else {
      bands[band].push(id);
    }
  }
  return { bands, large, towns, unplaced };
}

/** A band's places and the spread of their values. */
export interface BandSpread {
  /** Places in the band. */
  readonly places: number;
  /** Those with a value. */
  readonly n: number;
  /** Median and quartiles; null under {@link MIN_BAND_PLACES} values: too few to show. */
  readonly stats: GroupStats | null;
}

/** The spread of `values` in each band. */
export function bandSpreads(
  bands: readonly (readonly string[])[],
  values: ReadonlyMap<string, number>,
): BandSpread[] {
  return bands.map((ids) => {
    const own = ids.map((id) => values.get(id)).filter((v): v is number => v !== undefined);
    return {
      places: ids.length,
      n: own.length,
      stats: own.length >= MIN_BAND_PLACES ? groupStats(own) : null,
    };
  });
}

/** Each place's % change between two periods, and how many places have none and why, each counted once. */
export interface PlaceChanges {
  readonly values: ReadonlyMap<string, number>;
  /** With a value in only one of the two periods, or in neither. */
  readonly missing: number;
  /** With an earlier value of 0 or below: no percentage can be taken of it. */
  readonly nonPositiveBase: number;
  /** With a coverage gap at either end (ADR-0027). */
  readonly gaps: number;
  /** Whose change crosses a break in the series (ADR-0106). */
  readonly broken: number;
}

/** The % change of each of `ids`, by the rules of every change here: a base above 0, never across a break. */
export function placeChanges(
  ids: readonly string[],
  from: MeasuredValues,
  to: MeasuredValues,
  crossed: SpanBreaks,
): PlaceChanges {
  const own = (values: ReadonlyMap<string, number>) =>
    new Map(ids.flatMap((id) => (values.has(id) ? [[id, values.get(id)!] as const] : [])));
  const [a, b] = [own(from.measured), own(to.measured)];
  const gaps = new Set(ids.filter((id) => from.gaps.has(id) || to.gaps.has(id)));
  const broken = brokenPlaces(a, b, crossed);
  const { values, nonPositiveBase } = percentChanges(a, b, new Set([...gaps, ...broken]));
  return {
    values,
    missing: ids.length - values.size - nonPositiveBase - gaps.size - broken.size,
    nonPositiveBase,
    gaps: gaps.size,
    broken: broken.size,
  };
}
