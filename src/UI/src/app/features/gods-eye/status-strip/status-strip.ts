import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';

/** The separator between the strip's parts. */
export const STRIP_SEPARATOR = ' · ';

/** "45.74887° N, 21.22724° E" (ro: "45,74887° N, 21,22724° E"; West is V). Longitude and latitude in degrees. */
export function coordinatesText(lng: number, lat: number): string {
  const y = formatNumber(Math.abs(lat), 5);
  const x = formatNumber(Math.abs(lng), 5);
  const north = lat >= 0;
  const east = lng >= 0;
  const ns = north
    ? $localize`:Compass letter after a latitude north of the equator@@statusStrip.compass.north:N`
    : $localize`:Compass letter after a latitude south of the equator@@statusStrip.compass.south:S`;
  const ew = east
    ? $localize`:Compass letter after a longitude east of Greenwich@@statusStrip.compass.east:E`
    : $localize`:Compass letter after a longitude west of Greenwich@@statusStrip.compass.west:W`;
  return `${y}° ${ns}, ${x}° ${ew}`;
}

/** "Zoom 6.4": the camera's zoom with one decimal. */
export function zoomText(zoom: number): string {
  const n = formatNumber(zoom, 1);
  return $localize`:Zoom level of the map in the status strip@@statusStrip.zoom:Zoom ${n}:zoom:`;
}

/** "3 map layers": layers drawn on the map (overlays, trains, live layers), one message per plural form. */
export function layersText(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Number of map layers drawn, plural form "one"@@statusStrip.layers.one:${n}:count: map layer`;
    case 'few':
      return $localize`:Number of map layers drawn, plural form "few" (Romanian 0, 2–19; unused in English)@@statusStrip.layers.few:${n}:count: map layers`;
    default:
      return $localize`:Number of map layers drawn, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@statusStrip.layers.other:${n}:count: map layers`;
  }
}

/** "128 features in or crossing the view", counted in the browser from the files loaded. */
export function featuresInViewText(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Features counted in the view, plural form "one"@@statusStrip.inView.one:${n}:count: feature in or crossing the view`;
    case 'few':
      return $localize`:Features counted in the view, plural form "few" (Romanian 0, 2–19; unused in English)@@statusStrip.inView.few:${n}:count: features in or crossing the view`;
    default:
      return $localize`:Features counted in the view, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@statusStrip.inView.other:${n}:count: features in or crossing the view`;
  }
}

/** What the readout is built from; every value comes from a loaded file, the catalog or the camera. */
export interface ReadoutInput {
  /** The place selected, if any. */
  readonly place: string | null;
  /** The level filled, in the plural ("counties"), when something is filled. */
  readonly level: string | null;
  /** The period shown (already formatted), when a fill layer is on. */
  readonly period: string | null;
  /** Layer id → features in view (a number), or null for a layer drawn from tiles; absent while no view is known. */
  readonly counts: ReadonlyMap<string, number | null>;
  /** The layers drawn. */
  readonly layerCount: number;
  /** Whether the camera has reported its box yet. */
  readonly hasView: boolean;
}

/**
 * The templated one-line readout (no language model): "Timiș · counties · 2023 · 3 map layers · 128 features in or
 * crossing the view (+ tiled layers not counted)". Counts are only those of layers drawn from GeoJSON; layers from
 * tiles are named as not counted, never as 0.
 */
export function readoutText(input: ReadoutInput): string {
  const parts: string[] = [];
  if (input.place) {
    parts.push(input.place);
  }
  if (input.level) {
    parts.push(input.level);
  }
  if (input.period) {
    parts.push(input.period);
  }
  if (input.layerCount === 0) {
    parts.push(
      $localize`:Status strip when no map layer is drawn@@statusStrip.layers.none:no map layers`,
    );
    return parts.join(STRIP_SEPARATOR);
  }
  parts.push(layersText(input.layerCount));
  if (!input.hasView) {
    return parts.join(STRIP_SEPARATOR);
  }
  let counted = 0;
  let any = false;
  let tiled = false;
  for (const value of input.counts.values()) {
    if (value === null) {
      tiled = true;
    } else {
      any = true;
      counted += value;
    }
  }
  if (any) {
    const text = featuresInViewText(counted);
    parts.push(
      tiled
        ? $localize`:Features in view followed by a note that layers from map tiles are not counted@@statusStrip.inView.withTiled:${text}:features: (+ tiled layers not counted)`
        : text,
    );
  } else if (tiled) {
    parts.push(
      $localize`:Status strip when every layer comes from map tiles@@statusStrip.inView.notCounted:not counted (map tiles)`,
    );
  }
  return parts.join(STRIP_SEPARATOR);
}

/** One live layer's last good answer, or that its feed gave none. */
export interface LiveAnswer {
  readonly title: string;
  /** Epoch milliseconds of the last successful answer; null before the first. */
  readonly lastSuccess: number | null;
  /** The feed could not be read. */
  readonly failed: boolean;
}

/**
 * "Live: Earthquakes 2 min ago", one entry per live layer on; a layer without an answer yet says it waits, or that it
 * could not be loaded. `age` makes the age words from milliseconds (`ageText` of the live layers).
 */
export function liveText(
  answers: readonly LiveAnswer[],
  now: number,
  age: (ms: number) => string,
): string | null {
  if (answers.length === 0) {
    return null;
  }
  const list = answers
    .map((a) =>
      a.lastSuccess !== null
        ? `${a.title} ${age(now - a.lastSuccess)}`
        : a.failed
          ? $localize`:A live layer whose feed could not be read, in the status strip@@statusStrip.live.failed:${a.title}:title: could not be loaded`
          : $localize`:A live layer that has not answered yet in the status strip@@statusStrip.live.waiting:${a.title}:title: waiting`,
    )
    .join(', ');
  return $localize`:Live feeds in the status strip, followed by each layer and when it last answered@@statusStrip.live.prefix:Live: ${list}:layers:`;
}

/** "Data updated 4 Dec 2026": when the catalog on screen was built (its `generatedAt`, formatted by the caller). */
export function builtText(date: string): string {
  return $localize`:Status strip, when the published data was built@@statusStrip.built:Data updated ${date}:date:`;
}
