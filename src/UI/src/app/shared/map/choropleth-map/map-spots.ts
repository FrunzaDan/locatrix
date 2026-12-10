import { Map as MapLibreMap } from 'maplibre-gl';
import { opensCard } from '../line-layer';
import { placeSummary } from '../map-places';
import { FeatureHit, FeatureLayers } from './feature-layers';
import { MapFeaturePick } from './map-types';
import { PlaceLayers } from './place-layers';
import { PlaceText } from './place-text';

/**
 * What is at a screen point (under the pointer or the keyboard's centre mark): the tooltip and its sentence, the
 * feature that opens a card, the place.
 */

/** What the map says about one screen point: the tooltip, the same in one sentence, and what is there. */
export interface MapSpot {
  readonly element: HTMLElement;
  readonly text: string;
  readonly key: string;
}

/** Looks up what is at a screen point of one map. */
export class MapSpots {
  constructor(
    private readonly places: PlaceLayers,
    private readonly features: FeatureLayers,
    private readonly text: PlaceText,
  ) {}

  /** The tooltip at a screen point: the top-most feature-layer feature and/or the place under it. */
  at(map: MapLibreMap, point: { x: number; y: number }): MapSpot | null {
    const hit = this.features.featureAt(map, point);
    const place = this.places.featureAt(map, point);
    if (!hit && !place) {
      return null;
    }
    const element = document.createElement('div');
    const said: string[] = [];
    let key = '';
    if (hit) {
      const name = String(hit.properties['name'] ?? '');
      const lines = hit.layer.describe(hit.properties);
      appendLines(element, name, lines);
      said.push(placeSummary(name, lines, null));
      key = `${hit.layer.id}/${String(hit.properties['id'])}`;
    }
    if (place && (!hit || hit.layer.kind === 'polygon')) {
      const placeId = String(place.properties?.['id'] ?? place.id);
      const name = String(place.properties?.['name'] ?? this.text.nameOf(placeId));
      const lines = this.text.lines(placeId);
      appendLines(element, name, lines, !!hit);
      said.push(placeSummary(name, lines, this.text.rankOf(placeId)));
      key += `|${placeId}`;
    }
    return { element, text: said.join(' '), key };
  }

  /** The top-most feature at a screen point when it opens a card (points and lines, unless `noCard`); else null. */
  cardFeatureAt(map: MapLibreMap, point: { x: number; y: number }): FeatureHit | null {
    const hit = this.features.featureAt(map, point);
    return hit && opensCard(hit.layer.kind) && !hit.layer.noCard ? hit : null;
  }

  /** The id of the place at a screen point; undefined when none. */
  placeAt(map: MapLibreMap, point: { x: number; y: number }): string | undefined {
    return this.places.placeAt(map, point);
  }

  /** The place drawn at a position once the map has settled (after any flight, its tiles loaded). */
  settledPlace(map: MapLibreMap, position: readonly [number, number]): Promise<string | undefined> {
    const read = (): string | undefined =>
      this.placeAt(map, map.project([position[0], position[1]]));
    if (!map.isMoving() && map.loaded() && map.areTilesLoaded()) {
      return Promise.resolve(read());
    }
    return new Promise((resolve) => map.once('idle', () => resolve(read())));
  }
}

/** A feature hit as the `featureSelected` output reports it. */
export function featurePick(hit: FeatureHit): MapFeaturePick {
  return {
    layerId: hit.layer.id,
    featureId: String(hit.properties['id']),
    properties: hit.properties,
    ...(hit.position ? { position: hit.position } : {}),
  };
}

function appendLines(
  el: HTMLElement,
  title: string,
  lines: readonly string[],
  secondary = false,
): void {
  const heading = document.createElement(secondary ? 'div' : 'strong');
  heading.textContent = title;
  if (secondary) {
    heading.className = 'lx-popup-secondary';
  }
  el.append(heading);
  for (const line of lines) {
    const body = document.createElement('div');
    body.textContent = line;
    el.append(body);
  }
}
