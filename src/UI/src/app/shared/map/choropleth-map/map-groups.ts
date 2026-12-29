import { signal } from '@angular/core';
import { GeoJSONSource, Map as MapLibreMap, Popup } from 'maplibre-gl';
import { OverlayValue } from '../../../interfaces/catalog';
import { groupCount } from './feature-groups';
import { sourceId } from './feature-drawing';
import { drawnPosition, FeatureHit } from './feature-layers';
import { MapFeatureLayer, MapFeaturePick, nameIn } from './map-types';

/**
 * Opening a group of points drawn as one: the map zooms to where it splits; points too near for that (at one address, or
 * the same place in the data) are listed instead, so each can still be chosen.
 */

/** The closest zoom a group is opened by zooming: closer in, a list tells points apart better than the map. */
const CLOSEST_SPLIT = 18;
/** Length of the zoom (ms); none under reduced motion (MapLibre checks the preference). */
const SPLIT_DURATION = 600;

/** A point of a group, as MapLibre hands it out. */
type GroupPoint = Awaited<ReturnType<GeoJSONSource['getClusterLeaves']>>[number];

export class MapGroups {
  private readonly listed = signal<{
    readonly popup: Popup;
    readonly layer: MapFeatureLayer;
  } | null>(null);

  constructor(private readonly select: (pick: MapFeaturePick) => void) {}

  /** Whether a group's list is open over the map. */
  isOpen(): boolean {
    return this.listed() !== null;
  }

  /** Opens the group hit. Resolves when the zoom has begun or the list is shown. */
  async open(map: MapLibreMap, { layer, group }: FeatureHit): Promise<void> {
    const source = map.getSource(sourceId(layer)) as GeoJSONSource | undefined;
    if (!source || !group) {
      return;
    }
    try {
      const zoom = await source.getClusterExpansionZoom(group.id);
      if (zoom <= CLOSEST_SPLIT) {
        map.easeTo({
          center: [group.position[0], group.position[1]],
          zoom,
          duration: SPLIT_DURATION,
          essential: false,
        });
        return;
      }
      const points = await source.getClusterLeaves(group.id, group.count, 0);
      this.list(map, layer, group.position, points);
    } catch {
      // The layer got other data meanwhile (another year): the group clicked is no more, and what is there now shows.
    }
  }

  /** Closes the list when the layer it came from is gone or shows other points. */
  follow(layers: readonly MapFeatureLayer[]): void {
    const open = this.listed();
    const now = open && layers.find((l) => l.id === open.layer.id);
    if (
      open &&
      (now?.data !== open.layer.data ||
        JSON.stringify([now.filter, now.hidden]) !==
          JSON.stringify([open.layer.filter, open.layer.hidden]))
    ) {
      open.popup.remove();
    }
  }

  private list(
    map: MapLibreMap,
    layer: MapFeatureLayer,
    at: readonly [number, number],
    points: readonly GroupPoint[],
  ): void {
    this.listed()?.popup.remove();
    const popup = new Popup({
      closeButton: false,
      offset: 14,
      className: 'lx-map-popup lx-map-group',
      focusAfterOpen: false,
    });
    const element = groupList(layer, points, (pick) => {
      popup.remove();
      this.select(pick);
    });
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        popup.remove();
      }
    });
    // The focus goes back to the map, unless the reader has already put it elsewhere.
    let focused = false;
    element.addEventListener('focusin', () => (focused = true));
    element.addEventListener('focusout', (event) => {
      focused = event.relatedTarget === null || element.contains(event.relatedTarget as Node);
    });
    popup.on('close', () => {
      this.listed.set(null);
      if (focused) {
        map.getCanvas().focus({ preventScroll: true });
      }
    });
    popup.setLngLat([at[0], at[1]]).setDOMContent(element).addTo(map);
    this.listed.set({ popup, layer });
    element.querySelector('button')?.focus({ preventScroll: true });
  }
}

/** The points of a group as buttons: each its name and the first line of its tooltip. Built with `textContent` only. */
export function groupList(
  layer: MapFeatureLayer,
  points: readonly GroupPoint[],
  choose: (pick: MapFeaturePick) => void,
): HTMLElement {
  const element = document.createElement('section');
  element.setAttribute('role', 'dialog');
  const heading = element.appendChild(document.createElement('strong'));
  heading.textContent = layer.name
    ? `${layer.name}: ${groupCount(points.length)}`
    : groupCount(points.length);
  element.setAttribute('aria-label', heading.textContent);
  const list = element.appendChild(document.createElement('ul'));
  for (const point of points) {
    const properties = (point.properties ?? {}) as Record<string, OverlayValue>;
    const button = document.createElement('button');
    button.type = 'button';
    button.append(nameIn(layer, properties));
    const [line] = layer.describe(properties);
    if (line) {
      const more = button.appendChild(document.createElement('small'));
      more.textContent = line;
    }
    const position = drawnPosition(point);
    button.addEventListener('click', () =>
      choose({
        layerId: layer.id,
        featureId: String(properties['id']),
        properties,
        ...(position ? { position } : {}),
      }),
    );
    list.appendChild(document.createElement('li')).append(button);
  }
  return element;
}
