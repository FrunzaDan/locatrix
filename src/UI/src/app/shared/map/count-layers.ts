import { IndicatorRef, OverlayFeature, OverlayInfo } from '../../interfaces/catalog';
import { WrittenFigure, WrittenView } from '../../core/stores/country-content';
import { AppLink, featureLink, mapLayersLink } from '../url/app-links';
import { formatHiddenKinds, kindOf } from './overlay-kinds';
import { formatOverlayTimes, overlayYears } from './overlay-time';

/**
 * The view that pairs counts with the map layers of what they count (ADR-0120): "12 pharmacies" → those pharmacies, and
 * a pharmacy on the map → the count it is part of. The build publishes a pair only when the counted records are the
 * layer's points, in the same places.
 */
export const COUNT_LAYERS_VIEW = 'count-layers';

/** The property every point layer names its place with (ADR-0013). */
const PLACE_PROPERTY = 'uat';

/** The layers that show what a count counted. */
export interface CountLayers {
  readonly layers: readonly OverlayInfo[];
  /** The one kind of the layer's legend that is counted; null: all of them. */
  readonly kind: string | null;
  /** Why some of what is counted is not on the map; '' when all of it is. */
  readonly partial: string;
}

const counts = (figure: WrittenFigure, ref: IndicatorRef) =>
  figure.refs.some((r) => r.datasetId === ref.datasetId && r.indicatorId === ref.indicatorId);

/** The layers of what `ref` counts; null when the country pairs it with none, or the catalog lacks one of them. */
export function countLayers(
  view: WrittenView | undefined,
  ref: IndicatorRef,
  overlays: readonly OverlayInfo[],
): CountLayers | null {
  const figure = view?.figures.find((f) => counts(f, ref));
  const ids = figure?.layers ?? [];
  const layers = ids.flatMap((id) => overlays.find((o) => o.id === id) ?? []);
  return figure && layers.length > 0 && layers.length === ids.length
    ? { layers, kind: figure.group ?? null, partial: figure.text('partial') }
    : null;
}

/**
 * What a map link needs to show just the things counted: the other kinds of the layer off, and a layer shown by year at
 * the count's own; null when the layer does not have that year (it would show another without a word).
 */
function shownAs(count: CountLayers, period: string) {
  const hidden = new Map<string, readonly string[]>();
  const years = new Map<string, string>();
  for (const layer of count.layers) {
    if (count.kind !== null) {
      hidden.set(
        layer.id,
        (layer.style.categories ?? []).map((c) => c.value).filter((v) => v !== count.kind),
      );
    }
    if (layer.time) {
      if (!overlayYears(layer).includes(period)) {
        return null;
      }
      years.set(layer.id, period);
    }
  }
  return { ohide: formatHiddenKinds(hidden), otime: formatOverlayTimes(years) };
}

/** God's Eye with the things a count counted in `period`, framed on the place when the map draws it. */
export function countMapLink(
  count: CountLayers,
  period: string,
  placeId: string | null,
): AppLink | null {
  const shown = shownAs(count, period);
  return shown
    ? mapLayersLink(
        count.layers.map((l) => l.id),
        placeId,
        shown,
      )
    : null;
}

/**
 * God's Eye with one counted record selected, by the source's id. Only where every record is on one layer: elsewhere
 * nothing here knows which layer has it, or whether any does.
 */
export function recordMapLink(
  count: CountLayers,
  period: string,
  recordId: string,
  placeId: string | null,
): AppLink | null {
  const shown = count.layers.length === 1 && !count.partial ? shownAs(count, period) : null;
  return shown ? featureLink(count.layers[0].id, recordId, placeId, shown) : null;
}

/**
 * The count a feature is part of and the place it is counted in; null for a feature outside every place, of a layer no
 * count is paired with, or of a year the count does not cover (`periods`: a dataset's).
 */
export function countOfFeature(
  view: WrittenView | undefined,
  overlay: OverlayInfo,
  feature: Pick<OverlayFeature, 'properties'>,
  periods: (datasetId: string) => readonly string[],
): { readonly ref: IndicatorRef; readonly place: string } | null {
  const place = feature.properties[PLACE_PROPERTY];
  const { colorBy } = overlay.style;
  const ref = view?.figures.find(
    (f) =>
      f.layers?.includes(overlay.id) &&
      (f.group === undefined || (colorBy && kindOf(feature, colorBy) === f.group)),
  )?.refs[0];
  if (!ref || typeof place !== 'string' || !place) {
    return null;
  }
  const date = overlay.time ? feature.properties[overlay.time.property] : null;
  return overlay.time && !periods(ref.datasetId).includes(String(date).slice(0, 4))
    ? null
    : { ref, place };
}
