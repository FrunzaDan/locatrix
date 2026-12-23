import { BoundaryCollection, BoundaryFeature } from '../../../interfaces/geography';
import { LiveEvent } from '../../../shared/live/live-feed';
import { featureBounds } from '../../../shared/map/geometry';
import { boxesMeet } from '../../../shared/map/in-view';
import { MapBounds, MapFeatureLayer } from '../../../shared/map/choropleth-map/map-types';
import { layerTest } from '../../../shared/map/choropleth-map/feature-kinds';
import { isCategorical, isSensitive, TraitsOf } from '../../../shared/indicators/indicator-traits';

/**
 * The view summary of God's Eye (wave A, ADR-0073): what the camera shows while nothing is selected, worked out in the
 * browser from files already loaded. A place counts when its box meets the view ("in or crossing the view"), like the
 * lines and areas of `shared/map/in-view.ts`; a place without a known box is not counted and is said so.
 */

/** A place of the level filled and its [west, south, east, north]; null while its box is not known. */
export interface PlaceBox {
  readonly id: string;
  readonly box: MapBounds | null;
}

/** Boxes of a boundary file's places, cached per feature object (the files stay loaded while the page is open). */
const boxCache = new WeakMap<BoundaryFeature, MapBounds | null>();

export function boundaryBoxes(collection: BoundaryCollection): PlaceBox[] {
  return collection.features.map((feature) => {
    let box = boxCache.get(feature);
    if (box === undefined) {
      box = featureBounds(feature);
      boxCache.set(feature, box);
    }
    return { id: feature.id, box };
  });
}

/** The places in view, in the order given, and how many could not be counted (no box known). */
export interface PlacesInView {
  readonly inView: readonly string[];
  readonly total: number;
  readonly unboxed: number;
}

export function placesInView(places: readonly PlaceBox[], view: MapBounds): PlacesInView {
  const inView: string[] = [];
  let unboxed = 0;
  for (const place of places) {
    if (!place.box) {
      unboxed++;
    } else if (boxesMeet(place.box, view)) {
      inView.push(place.id);
    }
  }
  return { inView, total: places.length, unboxed };
}

/** A place of the top or bottom list and its value. */
export interface Extreme {
  readonly id: string;
  readonly value: number;
}

export interface Extremes {
  /** Highest first. */
  readonly highest: readonly Extreme[];
  /** Lowest first; never a place of `highest`. */
  readonly lowest: readonly Extreme[];
  /** Places in view with a value. */
  readonly valued: number;
}

/**
 * The `n` highest and lowest values among the places in view (ties by id, so the lists do not jump). With fewer than
 * 2n places the two lists share them out without repeating one: the upper half (rounded up) is "highest".
 */
export function extremesInView(
  values: ReadonlyMap<string, number>,
  inView: readonly string[],
  n = 3,
): Extremes {
  const valued: Extreme[] = [];
  for (const id of inView) {
    const value = values.get(id);
    if (value !== undefined && Number.isFinite(value)) {
      valued.push({ id, value });
    }
  }
  valued.sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const top = Math.min(n, Math.ceil(valued.length / 2));
  const bottom = Math.min(n, valued.length - top);
  return {
    highest: valued.slice(0, top),
    lowest: valued.slice(valued.length - bottom).reverse(),
    valued: valued.length,
  };
}

/** Why an indicator gets no highest and lowest lists (ADR-0048); null when it may have them. */
export type NotRanked = 'sensitive' | 'categorical';

export function whyNotRanked(indicator: TraitsOf | null | undefined): NotRanked | null {
  if (isSensitive(indicator)) {
    return 'sensitive';
  }
  return isCategorical(indicator) ? 'categorical' : null;
}

/** How many of the places in view hold a coverage gap (ADR-0027), which the lists leave out. */
export function gapsInView(gaps: ReadonlySet<string>, inView: readonly string[]): number {
  return gaps.size === 0 ? 0 : inView.filter((id) => gaps.has(id)).length;
}

/** What the summary knows about a drawn layer besides its map data. */
export interface LayerLabel {
  readonly title: string;
  /** Said after the title (the year shown of an overlay by year, "scheduled, not live"). */
  readonly detail?: string | null;
}

/** One row of "Layers on the map": the layer's label (and whatever the caller attached to it) with its counts. */
export type LayerRow<L extends LayerLabel = LayerLabel> = L & {
  readonly id: string;
  /** Features in view: null for a layer drawn from tiles, which the browser cannot count. */
  readonly inView: number | null;
  /** Features drawn (the year shown, without the kinds switched off): null for a tiled layer. */
  readonly drawn: number | null;
};

/**
 * The rows of the drawn layers the summary knows (a layer without a label, like the trains' dashed segments or the
 * live layers, said apart, is left out), in drawing order, with their counts in view.
 */
export function layerRows<L extends LayerLabel>(
  layers: readonly MapFeatureLayer[],
  labels: ReadonlyMap<string, L>,
  counts: ReadonlyMap<string, number | null>,
): LayerRow<L>[] {
  return layers.flatMap((layer) => {
    const label = labels.get(layer.id);
    return label
      ? [{ ...label, id: layer.id, inView: counts.get(layer.id) ?? null, drawn: drawnCount(layer) }]
      : [];
  });
}

/** A layer's features drawn (the year shown, without the kinds switched off); null for a layer drawn from tiles. */
const drawnCache = new WeakMap<MapFeatureLayer, number | null>();

export function drawnCount(layer: MapFeatureLayer): number | null {
  let drawn = drawnCache.get(layer);
  if (drawn === undefined) {
    const data = layer.data;
    drawn = 'url' in data ? null : data.features.filter(layerTest(layer) ?? (() => true)).length;
    drawnCache.set(layer, drawn);
  }
  return drawn;
}

/** A live layer's events in view: how many, and when the newest happened (null when none). */
export interface LiveInView {
  readonly count: number;
  readonly newest: number | null;
}

export function liveInView(events: readonly LiveEvent[], view: MapBounds): LiveInView {
  let count = 0;
  let newest: number | null = null;
  for (const e of events) {
    if (e.lng >= view[0] && e.lng <= view[2] && e.lat >= view[1] && e.lat <= view[3]) {
      count++;
      newest = newest === null ? e.time : Math.max(newest, e.time);
    }
  }
  return { count, newest };
}

/** The summary folded to its button by the reader, for this tab's session (sessionStorage; nothing else). */
export const SUMMARY_STORAGE_KEY = 'lx-gods-eye-summary';

export function storedFolded(): boolean {
  try {
    return (
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(SUMMARY_STORAGE_KEY) === 'folded'
    );
  } catch {
    return false;
  }
}

export function storeFolded(folded: boolean): void {
  try {
    if (folded) {
      sessionStorage.setItem(SUMMARY_STORAGE_KEY, 'folded');
    } else {
      sessionStorage.removeItem(SUMMARY_STORAGE_KEY);
    }
  } catch {
    // Storage refused (private mode): the summary still folds, it is only not remembered.
  }
}
