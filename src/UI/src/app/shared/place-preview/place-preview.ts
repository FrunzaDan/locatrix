import { DatasetInfo } from '../../interfaces/catalog';
import { Bounds } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { isModelled } from '../../core/data/indicator-kind';
import { isRanked } from '../indicators/indicator-traits';

/** How long the pointer rests on a link before its preview opens (no fetch on a fast pass). */
export const PREVIEW_DELAY_MS = 350;

/** The share of peers (percent) a value must beat or trail to sit in the top or bottom tenth, as the fingerprint. */
const TENTH_PERCENT = 10;

/** The place's population as the catalog's `concept` names it, with where it comes from. */
export interface PreviewPopulation {
  readonly value: number;
  readonly period: string;
  readonly unit: string;
  readonly decimals: number;
  readonly sourceIds: readonly string[];
  readonly datasetId: string;
}

/** What the card shows from the place file: nothing is computed but counts of published percentiles. */
export interface PreviewFacts {
  readonly population: PreviewPopulation | null;
  /** Ranked values (observed, not sensitive, not categorical) with a published percentile. */
  readonly ranked: number;
  readonly top: number;
  readonly bottom: number;
  /** Every ranked value's published percentile, 0–100, for the mini fingerprint. */
  readonly percentiles: readonly number[];
}

/**
 * The card's facts from a place file (ADR-0037) and the catalog's datasets. A population is the catalog's
 * `population.domicile` concept first, else any `population*` concept; sensitive, categorical and modelled indicators
 * are never counted (ADR-0048, ADR-0041).
 */
export function previewFacts(
  place: PlaceArtifact,
  dataset: (id: string) => DatasetInfo | undefined,
): PreviewFacts {
  let population: PreviewPopulation | null = null;
  let domicile = false;
  const percentiles: number[] = [];
  for (const entry of place.datasets) {
    const info = dataset(entry.id);
    for (const value of entry.indicators) {
      const indicator = info?.indicators.find((i) => i.id === value.id);
      const latest = value.latest;
      if (!info || !indicator || !latest) {
        continue;
      }
      const concept = indicator.concept ?? '';
      if (
        concept.startsWith('population') &&
        (!population || (!domicile && concept === 'population.domicile'))
      ) {
        domicile = concept === 'population.domicile';
        population = {
          value: latest.value,
          period: latest.period,
          unit: indicator.unit,
          decimals: indicator.decimals,
          sourceIds: info.sourceIds,
          datasetId: info.id,
        };
      }
      if (isRanked(indicator) && !isModelled(indicator) && latest.percentile != null) {
        percentiles.push(latest.percentile);
      }
    }
  }
  return {
    population,
    ranked: percentiles.length,
    top: percentiles.filter((p) => p >= 100 - TENTH_PERCENT).length,
    bottom: percentiles.filter((p) => p <= TENTH_PERCENT).length,
    percentiles,
  };
}

/** The place's box inside the country's, in pixels of a `width` × `height` drawing. */
export interface Locator {
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The smallest side of the place's rectangle, so a small place is still seen. */
const MIN_SIDE = 4;

/** The union of boxes; null when there are none. */
export function unionBounds(boxes: readonly Bounds[]): Bounds | null {
  if (boxes.length === 0) {
    return null;
  }
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

/**
 * Draws `place` inside `country` in a drawing at most `maxWidth` × `maxHeight` pixels: longitude scaled by the cosine
 * of the country's middle latitude, so the shapes look as on a map. Null when the country box has no extent.
 */
export function locator(
  place: Bounds,
  country: Bounds,
  maxWidth: number,
  maxHeight: number,
): Locator | null {
  const kx = Math.cos((((country[1] + country[3]) / 2) * Math.PI) / 180);
  const spanX = (country[2] - country[0]) * kx;
  const spanY = country[3] - country[1];
  if (!(spanX > 0) || !(spanY > 0)) {
    return null;
  }
  const scale = Math.min(maxWidth / spanX, maxHeight / spanY);
  const width = spanX * scale;
  const height = spanY * scale;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const w = Math.max(MIN_SIDE, (place[2] - place[0]) * kx * scale);
  const h = Math.max(MIN_SIDE, (place[3] - place[1]) * scale);
  return {
    width,
    height,
    x: clamp((place[0] - country[0]) * kx * scale, Math.max(0, width - w)),
    y: clamp((country[3] - place[3]) * scale, Math.max(0, height - h)),
    w,
    h,
  };
}
