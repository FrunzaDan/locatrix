import { Map as MapLibreMap } from 'maplibre-gl';
import { opensCard } from '../line-layer';
import { placeSummary } from '../map-places';
import { groupTooltip } from './feature-groups';
import { FeatureHit, FeatureLayers } from './feature-layers';
import { appendTrend, HoverTrend, renderHoverCard } from '../../hover-card/hover-card';
import { PREVIEW_DELAY_MS } from '../../place-preview/place-preview';
import { MapFeaturePick, MapFeatureRef, nameIn } from './map-types';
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
  /** The one point or line there; null for an area, a place, and points drawn as one. */
  readonly feature: MapFeatureRef | null;
}

/** A place's trend for its hover card (idea 1): the page's, from the place's file; null when it has none. */
export type HoverTrendOf = (id: string) => Promise<HoverTrend | null> | null;

/** A place's card, and whether its trend was asked for. */
interface PlaceCard {
  readonly id: string;
  readonly values: unknown;
  readonly spot: MapSpot;
  asked: boolean;
}

/** Looks up what is at a screen point of one map. */
export class MapSpots {
  /** The last place's card, kept while the pointer stays on it so the card (and the trend it waits for) stays. */
  private last: PlaceCard | null = null;
  /** The place pointed at, whose card is {@link last}; null when none is. */
  private restingOn: string | null = null;
  /** Runs until the pointer has rested on {@link restingOn}; undefined once it has. */
  private restTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly places: PlaceLayers,
    private readonly features: FeatureLayers,
    private readonly text: PlaceText,
    private readonly trendOf: () => HoverTrendOf | null = () => null,
    private readonly values: () => unknown = () => null,
  ) {}

  /**
   * The tooltip at a screen point: the top-most feature-layer feature and/or the place under it. A place's trend is asked
   * for once the pointer has rested on it, or at once when the point was `chosen` (a tap, the keyboard).
   */
  at(map: MapLibreMap, point: { x: number; y: number }, chosen = false): MapSpot | null {
    const hit = this.features.featureAt(map, point);
    const place = this.places.featureAt(map, point);
    if (!hit && place) {
      const id = String(place.properties?.['id'] ?? place.id);
      const spot = this.placeCard(id, place.properties?.['name'] as string | undefined);
      this.restOn(id, chosen);
      return spot;
    }
    this.leave();
    if (!hit && !place) {
      this.last = null;
      return null;
    }
    const element = document.createElement('div');
    const said: string[] = [];
    let key = '';
    if (hit) {
      const { title, lines } = hit.group
        ? groupTooltip(hit.layer, hit.group.count)
        : {
            title: nameIn(hit.layer, hit.properties),
            lines: hit.layer.describe(hit.properties),
          };
      appendLines(element, title, lines);
      said.push(placeSummary(title, lines, null));
      key = `${hit.layer.id}/${hit.group ? `group ${hit.group.id}` : String(hit.properties['id'])}`;
    }
    if (place && (!hit || hit.layer.kind === 'polygon')) {
      const placeId = String(place.properties?.['id'] ?? place.id);
      const name = this.text.spokenName(placeId, place.properties?.['name'] as string | undefined);
      const lines = this.text.lines(placeId);
      appendLines(element, name, lines, !!hit);
      said.push(placeSummary(name, lines, this.text.rankOf(placeId)));
      key += `|${placeId}`;
    }
    const feature =
      hit && !hit.group && opensCard(hit.layer.kind)
        ? { layerId: hit.layer.id, featureId: String(hit.properties['id']) }
        : null;
    return { element, text: said.join(' '), key, feature };
  }

  /** A place alone under the point: its hover card, kept while the pointer stays and the values do not change. */
  private placeCard(id: string, featureName: string | undefined): MapSpot {
    const values = this.values();
    if (this.last?.id === id && this.last.values === values) {
      return this.last.spot;
    }
    const card = this.text.card(id, featureName);
    const element = renderHoverCard(card);
    const spot = {
      element,
      text: placeSummary(this.text.spokenName(id, featureName), card.lines, this.text.rankOf(id)),
      key: `|${id}`,
      feature: null,
    };
    this.last = { id, values, spot, asked: false };
    return spot;
  }

  /** No place is pointed at any more, or its card is gone: a trend not asked for yet is not asked for. */
  leave(): void {
    clearTimeout(this.restTimer);
    this.restTimer = undefined;
    this.restingOn = null;
  }

  /**
   * Asks for the trend of the place's card after {@link PREVIEW_DELAY_MS} on the place: it can be the place's whole file, too
   * much to download for each place the pointer crosses. A card made anew meanwhile (a play's next period) does not start
   * the wait again.
   */
  private restOn(id: string, chosen: boolean): void {
    if (this.restingOn !== id) {
      this.leave();
      this.restingOn = id;
      this.restTimer = setTimeout(() => {
        this.restTimer = undefined;
        this.askTrend();
      }, PREVIEW_DELAY_MS);
    }
    if (chosen) {
      clearTimeout(this.restTimer);
      this.restTimer = undefined;
    }
    if (this.restTimer === undefined) {
      this.askTrend();
    }
  }

  /** Asks for the trend of the card shown, once per card, and adds it to that card when it comes. */
  private askTrend(): void {
    const card = this.last;
    if (!card || card.asked) {
      return;
    }
    card.asked = true;
    void this.trendOf()?.(card.id)?.then((trend) => {
      if (trend) {
        appendTrend(card.spot.element, trend);
      }
    });
  }

  /**
   * The top-most feature at a screen point when it opens a card (points and lines, unless `noCard`), or the group of points
   * there, which opens; else null.
   */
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
