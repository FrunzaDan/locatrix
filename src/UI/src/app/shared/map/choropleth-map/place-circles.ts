import { Signal } from '@angular/core';
import {
  CircleLayerSpecification,
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from 'maplibre-gl';
import { chartInk, ColorTheme, MAP_INK, themedColor } from '../../../core/theme/palette';
import { DIMMED_OUTLINE } from '../map-highlight';
import { MapCircles, MIN_RADIUS, RADIUS_GROWTH } from '../people-circles/people-circles';
import { firstSymbolLayer } from './map-sources';
import { fillOpacityPaint } from './place-paint';

/**
 * The places as circles sized by their people (ADR-0134), in the colours of the fill, from a point source of their own
 * with the same feature-state. {@link PlaceLayers} owns them: it asks them first what is under the pointer and passes on
 * colours, the hovered and the selected place.
 */

const SOURCE = 'lx-circles';
/** The boundary overlay is added under this layer, so the circles stay on top of the outlines. */
export const CIRCLE_LAYER = 'lx-circle';
const HOVER_LAYER = 'lx-circle-hover';
const SELECTED_LAYER = 'lx-circle-selected';

/** Circles overlap: what lies under one shows through. */
const OPACITY = 0.8;
/** The radius at zoom 0, in the features and of the layers' expressions. */
const SIZE = 'size';
/** The zooms the radius is worked out at; the map draws the curve between them. */
const ZOOMS = Array.from({ length: 21 }, (_, zoom) => zoom);

/** The radius of every circle: its size at zoom 0 grown with the zoom, never under the smallest. */
export function circleRadiusExpression(): ExpressionSpecification {
  return [
    'interpolate',
    ['exponential', RADIUS_GROWTH],
    ['zoom'],
    ...ZOOMS.flatMap((zoom) => [
      zoom,
      ['max', MIN_RADIUS, ['*', ['get', SIZE], RADIUS_GROWTH ** zoom]],
    ]),
  ] as unknown as ExpressionSpecification;
}

/** The circles as map features. */
export function circleFeatures(circles: MapCircles) {
  return {
    type: 'FeatureCollection' as const,
    features: circles.places.map(({ id, at, people }) => ({
      type: 'Feature' as const,
      id,
      properties: { id, [SIZE]: circles.unit * Math.sqrt(Math.max(people, 0)) },
      geometry: { type: 'Point' as const, coordinates: [at[0], at[1]] },
    })),
  };
}

/** What the circles are drawn from. */
export interface PlaceCircleInputs {
  readonly circles: Signal<MapCircles | null>;
  readonly theme: Signal<ColorTheme>;
}

/** The circles' source and layers on one map. */
export class PlaceCircles {
  /** The circles as drawn; null when none are. */
  private drawn: MapCircles | null = null;

  constructor(private readonly inputs: PlaceCircleInputs) {}

  /** Whether the page asks for circles. */
  get wanted(): boolean {
    return this.inputs.circles() !== null;
  }

  /** The ids of the places drawn as a circle. */
  get ids(): readonly string[] {
    return this.drawn?.places.map((p) => p.id) ?? [];
  }

  /** Forgets what is drawn (a new map style took it away). */
  reset(): void {
    this.drawn = null;
  }

  /** Takes the circles off the map; the next {@link sync} adds them again, on top. */
  remove(map: MapLibreMap): void {
    for (const layer of [SELECTED_LAYER, HOVER_LAYER, CIRCLE_LAYER]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    if (map.getSource(SOURCE)) {
      map.removeSource(SOURCE);
    }
    this.drawn = null;
  }

  /** Adds, updates or removes the circles; true when they are new and still have no colours. */
  sync(map: MapLibreMap): boolean {
    const circles = this.inputs.circles();
    if (circles === this.drawn) {
      return false;
    }
    if (!circles) {
      this.remove(map);
      return false;
    }
    if (this.drawn) {
      (map.getSource(SOURCE) as GeoJSONSource).setData(circleFeatures(circles));
    } else {
      this.add(map, circles);
    }
    this.drawn = circles;
    return true;
  }

  /** The selected place's ring and the highlighted legend entry (a paint condition). */
  paint(map: MapLibreMap, selected: string | null, highlighted: ExpressionSpecification | null) {
    if (!this.drawn) {
      return;
    }
    map.setFilter(SELECTED_LAYER, ['==', ['get', 'id'], selected ?? '']);
    map.setPaintProperty(CIRCLE_LAYER, 'circle-opacity', fillOpacityPaint(OPACITY, highlighted));
    map.setPaintProperty(
      CIRCLE_LAYER,
      'circle-stroke-opacity',
      highlighted ? ['case', highlighted, 1, DIMMED_OUTLINE] : 1,
    );
  }

  /** Sets a circle's colour and value, or its hover (feature-state). */
  setState(map: MapLibreMap, id: string, state: Readonly<Record<string, unknown>>): void {
    if (this.drawn) {
      map.setFeatureState({ source: SOURCE, id }, state);
    }
  }

  /** Rings the place under the pointer, or the one another view points at. */
  setHovered(map: MapLibreMap, id: string | null): void {
    if (this.drawn) {
      map.setFilter(HOVER_LAYER, ['==', ['get', 'id'], id ?? '']);
    }
  }

  /** The circle at a screen point: of several, the smallest, which is the one drawn on top. */
  featureAt(map: MapLibreMap, point: { x: number; y: number }): MapGeoJSONFeature | undefined {
    if (!this.drawn) {
      return undefined;
    }
    const size = (f: MapGeoJSONFeature) => Number(f.properties[SIZE]);
    return map
      .queryRenderedFeatures([point.x, point.y], { layers: [CIRCLE_LAYER] })
      .reduce<MapGeoJSONFeature | undefined>(
        (top, f) => (top && size(top) <= size(f) ? top : f),
        undefined,
      );
  }

  private add(map: MapLibreMap, circles: MapCircles): void {
    const theme = this.inputs.theme();
    const { primary, noData } = chartInk(theme);
    map.addSource(SOURCE, { type: 'geojson', data: circleFeatures(circles), promoteId: 'id' });
    const base = { type: 'circle', source: SOURCE } as const;
    const radius = circleRadiusExpression();
    // Small circles over large ones: a village inside a city's circle is still seen and clicked.
    const layout: CircleLayerSpecification['layout'] = {
      'circle-sort-key': ['-', 0, ['get', SIZE]],
    };
    map.addLayer(
      {
        ...base,
        id: CIRCLE_LAYER,
        layout,
        paint: {
          'circle-color': ['coalesce', ['feature-state', 'color'], noData],
          'circle-radius': radius,
          'circle-opacity': OPACITY,
          'circle-stroke-color': themedColor(MAP_INK.separator, theme),
          'circle-stroke-width': 0.5,
        },
      },
      firstSymbolLayer(map),
    );
    const ring = (id: string, width: number): CircleLayerSpecification => ({
      ...base,
      id,
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-radius': radius,
        'circle-opacity': 0,
        'circle-stroke-color': primary,
        'circle-stroke-width': width,
      },
    });
    map.addLayer(ring(HOVER_LAYER, 1.5));
    map.addLayer(ring(SELECTED_LAYER, 2.5));
  }
}
