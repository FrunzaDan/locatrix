import { IndicatorRef, indicatorKey } from '../../../interfaces/catalog';
import { TwinBasisIndicator, TwinsArtifact, TwinsPart } from '../../../interfaces/twins';
import { CATEGORICAL, SEQUENTIAL_NEUTRAL } from '../../../core/theme/palette';

/**
 * The most observations a dataset may hold for the twins' paths to be read from it rather than from the twins' place
 * files. Measured 2026-12-06 (RO): a place file is ~45 kB gzip at municipality level and ~98 kB at county level, so 5 of
 * them are ~225–490 kB; a dataset's observations file is ~5.4–7.1 B gzip per observation (population by domicile:
 * 109,820 observations, 597 kB; density: 51,584, 366 kB; GDP per inhabitant by county: 1,206, 8 kB). 30,000
 * observations ≈ 160–215 kB, under 5 municipality files.
 */
export const PATH_DATASET_LIMIT = 30_000;

/** One row of the twins table: the place itself first, then its twins nearest first. */
export interface TwinRow {
  readonly id: string;
  /** The place's basis values at their periods, in the basis order (empty if the file does not list the twin). */
  readonly values: readonly number[];
  /** The distance to the place; null on the place's own row. */
  readonly distance: number | null;
  readonly self: boolean;
}

/** What the file says about one place: the basis and its rows, or why it has no twins. */
export type PlaceTwins =
  | {
      readonly kind: 'twins';
      readonly basis: readonly TwinBasisIndicator[];
      readonly rows: readonly TwinRow[];
    }
  | { readonly kind: 'missing'; readonly basis: readonly TwinBasisIndicator[] };

/**
 * The part of a level's twins split per parent (wave F2) that holds a place under `parentId`; null for a whole file, a
 * place without a parent, or a parent with no compared place (its places lack a basis value).
 */
export function twinsPartOf(
  artifact: TwinsArtifact,
  parentId: string | undefined,
): TwinsPart | null {
  return (parentId && artifact.parts?.find((p) => p.parentId === parentId)) || null;
}

/**
 * The place's twins with every row's start values (a part gives its twins under other parents in `others`); `missing`
 * when the file does not list the place (a basis value lacks).
 */
export function placeTwins(artifact: TwinsArtifact, placeId: string): PlaceTwins {
  const byId = new Map(artifact.places.map((p) => [p.id, p] as const));
  const self = byId.get(placeId);
  if (!self) {
    return { kind: 'missing', basis: artifact.basis };
  }
  const values = new Map<string, readonly number[]>([
    ...(artifact.others ?? []).map((o) => [o.id, o.values] as const),
    ...artifact.places.map((p) => [p.id, p.values] as const),
  ]);
  return {
    kind: 'twins',
    basis: artifact.basis,
    rows: [
      { id: self.id, values: self.values, distance: null, self: true },
      ...self.twins.map((t) => ({
        id: t.id,
        values: values.get(t.id) ?? [],
        distance: t.distance,
        self: false,
      })),
    ],
  };
}

/** Where the paths of an indicator are read from: its dataset when that is small, else the places' own files. */
export function pathSource(observationCount: number | undefined): 'dataset' | 'places' {
  return observationCount !== undefined && observationCount <= PATH_DATASET_LIMIT
    ? 'dataset'
    : 'places';
}

/**
 * The indicator the paths open on: the first headline indicator (`CatalogStore.featured()`) offered here, else the
 * first basis indicator offered, else the first offered; null when nothing is offered.
 */
export function defaultTwinIndicator(
  offered: readonly string[],
  featured: readonly IndicatorRef[],
  basis: readonly IndicatorRef[],
): string | null {
  const keys = new Set(offered);
  return [...featured, ...basis].map(indicatorKey).find((k) => keys.has(k)) ?? offered[0] ?? null;
}

/**
 * The colours of the lines, the place first: one categorical slot per place (the colour follows the place, never a
 * value); for a sensitive indicator (ADR-0048) only the neutral violet, the place darker than its twins, so no line
 * reads as better or worse. Light-theme colours: the chart draws them in the theme shown.
 */
export function twinColors(count: number, sensitive: boolean): string[] {
  if (sensitive) {
    const ramp = SEQUENTIAL_NEUTRAL;
    return Array.from({ length: count }, (_, i) =>
      i === 0 ? ramp[ramp.length - 1] : ramp[ramp.length - 3],
    );
  }
  return Array.from({ length: count }, (_, i) => CATEGORICAL[Math.min(i, CATEGORICAL.length - 1)]);
}
