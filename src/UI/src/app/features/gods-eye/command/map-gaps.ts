import type { WrittenView } from '../../../core/stores/country-content';
import type { IndicatorRef, OverlayCollection } from '../../../interfaces/catalog';

/*
 * What the map layers of a country are known to lack (the content view `map-gaps`, ADR-0104): the layers it lists do not
 * hold every place of their kind, so the nearest point on the map need not be the nearest there is, and a count need
 * not be all there are (ADR-0102). Nothing is said of a layer it does not list.
 */

/** The feature property with the id of the locality it lies in, on layers that give one. */
const PLACE_PROPERTY = 'uat';

export interface LayerGaps {
  /** What is missing and why, in the country's words. */
  readonly why: string;
  /** Counts of the same kind of place by another source: over 0 where the map has none, they prove a gap. */
  readonly counts: readonly IndicatorRef[];
  /** That gap in words ("… counts one there, but the map shows none."); '' without counts. */
  readonly missing: string;
}

/** What a layer lacks; null for a layer not known to be incomplete. */
export function layerGaps(view: WrittenView | undefined, layerId: string): LayerGaps | null {
  const why = view?.text(layerId);
  if (!view || !why) {
    return null;
  }
  const figure = view.figures.find((f) => f.id === layerId);
  return { why, counts: figure?.refs ?? [], missing: figure?.text('missing') ?? '' };
}

/** Other words people ask for a layer by, in the country's language; '' without any. */
export function layerWords(view: WrittenView | undefined, layerId: string): string {
  return view?.text(`${layerId}/words`) ?? '';
}

/**
 * Whether a layer that names the locality of its features has none in this place. False when it names none at all, or
 * localities of another level than the place's: nothing is known then.
 */
export function noneAt(
  file: OverlayCollection,
  place: { readonly id: string; readonly level: string },
  levelOf: (placeId: string) => string | undefined,
): boolean {
  const localities = new Set(
    file.features.map((f) => f.properties[PLACE_PROPERTY]).filter((id) => typeof id === 'string'),
  );
  const [first] = localities;
  return first !== undefined && levelOf(first) === place.level && !localities.has(place.id);
}
