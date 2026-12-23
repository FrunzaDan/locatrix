import { effect, Signal, untracked } from '@angular/core';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { ColorTheme, mapInk } from '../../../core/theme/palette';
import { reducedMotion } from '../map-motion';
import { selectedPosition } from './feature-layers';
import { MapFeatureLayer, MapFeaturePick, MapFeatureRef } from './map-types';
import { FIXED_POINT_RADIUS, ICON_GROWTH } from './marker-style';

/** Rings that grow once and go, so the eye finds a point: a live event's, a selection's. Decorative only. */

/** A pulse ring's element is removed after this long even if its animation never ends (≤ 1 s animation). */
const PULSE_REMOVE_MS = 1500;

/**
 * One ring that grows once around a point (a new live event, ADR-0050): CSS-animated in under a second
 * (`.lx-map-pulse`, styles.scss), then removed; none under reduced motion. Decorative only: the event is in the table
 * and the summary. `color` is already drawn in the theme.
 */
export function pulseRing(
  map: MapLibreMap,
  lng: number,
  lat: number,
  color: string,
  diameter?: number,
): void {
  if (reducedMotion()) {
    return;
  }
  // MapLibre positions the marker's element with a transform: the ring that grows is its child.
  const element = document.createElement('div');
  element.setAttribute('aria-hidden', 'true');
  const ring = element.appendChild(document.createElement('div'));
  ring.className = 'lx-map-pulse';
  ring.style.setProperty('--lx-pulse-color', color);
  if (diameter !== undefined && diameter > 0) {
    // Starts at the drawn point's edge (its size says its magnitude), so a bigger event's ring is bigger.
    ring.style.width = `${diameter}px`;
    ring.style.height = `${diameter}px`;
  }
  const marker = new Marker({ element }).setLngLat([lng, lat]).addTo(map);
  let removed = false;
  const remove = () => {
    if (!removed) {
      removed = true;
      marker.remove();
    }
  };
  ring.addEventListener('animationend', remove, { once: true });
  setTimeout(remove, PULSE_REMOVE_MS);
}

/** The width (px) a selected point's ring starts from: a point with its icon. */
const SELECTED_WIDTH = 2 * (FIXED_POINT_RADIUS + ICON_GROWTH);

/** What {@link ringSelection} reads. */
export interface SelectionRing {
  readonly map: Signal<MapLibreMap | null>;
  readonly layers: Signal<readonly MapFeatureLayer[]>;
  readonly selected: Signal<MapFeatureRef | null>;
  /** The last feature picked on the map or found in its tiles: where a point of a tiled layer is. */
  readonly picked: Signal<MapFeaturePick | null>;
  readonly theme: Signal<ColorTheme>;
}

/**
 * A point selected (on the map, in a list or a table) answers with one ring, so the eye finds it (an effect: call it in
 * an injection context). A point of a tiled layer chosen elsewhere answers once a tile that has it is drawn. The
 * highlight stays when the ring is gone.
 */
export function ringSelection({ map, layers, selected, picked, theme }: SelectionRing): void {
  let answered: string | null = null;
  effect(() => {
    const ref = selected();
    const pick = picked();
    const on = map();
    const key = ref ? `${ref.layerId}/${ref.featureId}` : null;
    if (key === answered) {
      return;
    }
    answered = null;
    if (!ref || !on) {
      return;
    }
    const known = untracked(() => selectedPosition(layers(), ref));
    const found = pick && `${pick.layerId}/${pick.featureId}` === key ? pick.position : undefined;
    const at = known ?? found;
    if (at) {
      answered = key;
      pulseRing(on, at[0], at[1], mapInk(untracked(theme)).line, SELECTED_WIDTH);
    }
  });
}
