import { Signal, signal } from '@angular/core';
import { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { ColorScale } from '../../colour/color-scale';
import { DIMMED_OUTLINE, highlightCondition, MapHighlight } from '../map-highlight';
import { reducedMotion } from '../map-motion';
import { chartInk, ColorTheme, MAP_INK, themedColor } from '../../../core/theme/palette';
import { MapCircles } from '../people-circles/people-circles';
import { FillFade } from './fill-fade';
import {
  boundarySource,
  firstSymbolLayer,
  layerSource,
  placeIds,
  sameBoundaries,
  tilesOf,
} from './map-sources';
import { MapBoundaries, MapTileSource } from './map-types';
import { PlaceCircles } from './place-circles';
import {
  backdropPaint,
  fadeWanted,
  fillOpacityPaint,
  hatchImage,
  onlyHovered,
  outlinePaint,
  PlaceStates,
  sameStates,
} from './place-paint';

/**
 * The filled places (the choropleth itself) from one GeoJSON or PMTiles source: each place's colour and value as
 * feature-state (uploaded once, recoloured without re-uploading polygons), the coverage-gap hatching, the places'
 * outlines, the hover glow and outline, and the selected place's outline. With `circles` the places are circles instead
 * (`place-circles.ts`): the fill is off and the outlines stay as a faint backdrop, still hovered and clicked.
 */

const SOURCE_ID = 'lx-boundaries';
const FILL_LAYER = 'lx-fill';
/** A dot for each place too small to draw as an area at a coarse zoom (the tiles write it as a point). */
const DOT_LAYER = 'lx-dot';
const LINE_LAYER = 'lx-line';
const SELECTED_LAYER = 'lx-selected';
/** Outline of the place under the pointer. */
const HOVER_LAYER = 'lx-hover';
/** A soft, blurred glow under that outline (UX wave 2): where the pointer is, at a glance. */
const HOVER_GLOW_LAYER = 'lx-hover-glow';
/** Hatching over the places whose value is a coverage gap ("none mapped", ADR-0027). */
const GAP_LAYER = 'lx-gap';
const HATCH_IMAGE = 'lx-hatch';
/** The outlines' width (px) behind circles. */
const BACKDROP_WIDTH = 0.5;

/** What the places are drawn from (the map's inputs). */
export interface PlaceLayerInputs {
  readonly boundaries: Signal<MapBoundaries | undefined>;
  readonly values: Signal<ReadonlyMap<string, number>>;
  readonly scale: Signal<ColorScale>;
  readonly selectedId: Signal<string | null>;
  readonly attribution: Signal<string>;
  readonly fillOpacity: Signal<number>;
  readonly showOutlines: Signal<boolean>;
  readonly outlineColor: Signal<string>;
  readonly outlineWidth: Signal<number>;
  readonly tintOutlines: Signal<boolean>;
  /** The legend entry whose places stand out (the page's, else the one pointed at in the map's own legend). */
  readonly highlight: Signal<MapHighlight>;
  /** Draws the places as circles sized by their people instead of filled areas; null: areas. */
  readonly circles: Signal<MapCircles | null>;
  readonly theme: Signal<ColorTheme>;
  /** Whether the map's style has loaded (a colour change deferred to the next frame is dropped once it has not). */
  readonly styleReady: () => boolean;
}

/** The places' source and layers on one map. */
export class PlaceLayers {
  /** The place under the pointer (UX wave 2): its legend entry is marked. */
  private readonly pointedId = signal<string | null>(null);
  readonly pointed = this.pointedId.asReadonly();
  private uploaded?: MapBoundaries;
  private uploadedAttribution?: string;
  /** The vector layer of the source when it is tiled (feature-state needs it). */
  private tiles: MapTileSource | null = null;
  /** The place under the pointer (feature-state `hover` and the hover outline); null when none. */
  private hoveredId: string | null = null;
  /** What the places' feature-state was last set from; null after the layers were (re-)added. */
  private stated: PlaceStates | null = null;
  private readonly fade = new FillFade();
  /** Set while a still is awaited: the next frame takes it, then sets the new colours ({@link applyStates}). */
  private fadePending = false;
  private readonly circles: PlaceCircles;

  constructor(private readonly inputs: PlaceLayerInputs) {
    this.circles = new PlaceCircles(inputs);
  }

  /** Forgets what is drawn (a new map style): the next {@link needsLayers} is true. */
  reset(): void {
    this.uploaded = undefined;
    this.circles.reset();
  }

  /** The archive of the places when `sourceId` is their source and it is tiled; else null. */
  failedTiles(sourceId: unknown): MapTileSource | null {
    return sourceId === SOURCE_ID ? this.tiles : null;
  }

  /** Whether the source and layers must be (re-)added: new polygons, or a new attribution (fixed per source). */
  needsLayers(boundaries: MapBoundaries): boolean {
    return (
      !sameBoundaries(this.uploaded, boundaries) ||
      this.uploadedAttribution !== this.inputs.attribution()
    );
  }

  /** (Re-)adds the source and every place layer, below the basemap's labels (the selection above them). */
  addLayers(map: MapLibreMap, boundaries: MapBoundaries): void {
    const theme = this.inputs.theme();
    const attribution = this.inputs.attribution();
    // A GeoJSON source is kept below, with its feature-state: the hover must not outlive the layers.
    this.setHovered(map, null);
    this.hoveredId = null;
    this.pointedId.set(null);
    this.circles.remove(map);
    for (const layer of [
      SELECTED_LAYER,
      HOVER_LAYER,
      HOVER_GLOW_LAYER,
      LINE_LAYER,
      GAP_LAYER,
      DOT_LAYER,
      FILL_LAYER,
    ]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    const tiles = tilesOf(boundaries);
    const existing = map.getSource(SOURCE_ID);
    if (existing?.type === 'geojson' && !tiles && this.uploadedAttribution === attribution) {
      (existing as GeoJSONSource).setData(
        boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
      );
    } else {
      // A source's attribution and type are fixed when it is added: a new one needs a new source.
      if (existing) {
        map.removeSource(SOURCE_ID);
      }
      map.addSource(SOURCE_ID, boundarySource(boundaries, attribution));
    }
    this.tiles = tiles;
    const from = layerSource(SOURCE_ID, tiles);
    const primary = chartInk(theme).primary;

    // Draw data below the basemap's labels so place names stay readable.
    const firstSymbol = firstSymbolLayer(map);
    map.addLayer(
      {
        id: FILL_LAYER,
        type: 'fill',
        ...from,
        paint: {
          'fill-color': ['coalesce', ['feature-state', 'color'], chartInk(theme).noData],
          'fill-opacity': this.fillOpacity(),
          'fill-opacity-transition': { duration: 300, delay: 0 },
        },
      },
      firstSymbol,
    );
    // Places under about a pixel across are point features in the tiles (never more data): a dot keeps each on the map.
    map.addLayer(
      {
        id: DOT_LAYER,
        type: 'circle',
        ...from,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-color': ['coalesce', ['feature-state', 'color'], chartInk(theme).noData],
          'circle-radius': 3,
          'circle-opacity': 0.9,
          'circle-stroke-color': themedColor(MAP_INK.separator, theme),
          'circle-stroke-width': 0.75,
        },
      },
      firstSymbol,
    );
    if (!map.hasImage(HATCH_IMAGE)) {
      map.addImage(HATCH_IMAGE, hatchImage(theme));
    }
    map.addLayer(
      {
        id: GAP_LAYER,
        type: 'fill',
        ...from,
        filter: ['in', ['get', 'id'], ['literal', []]],
        paint: { 'fill-pattern': HATCH_IMAGE },
      },
      firstSymbol,
    );
    map.addLayer({ id: LINE_LAYER, type: 'line', ...from, paint: this.outlines() }, firstSymbol);
    // Both hold every place and show the hovered one. With the layout the outlines get in `sync` they share the outlines'
    // geometry; any other layout would have every tile build and keep it twice.
    const layout = { visibility: 'visible' } as const;
    map.addLayer(
      {
        id: HOVER_GLOW_LAYER,
        type: 'line',
        ...from,
        layout,
        paint: {
          'line-color': primary,
          'line-width': 7,
          'line-blur': 5,
          'line-opacity': onlyHovered(0.35),
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: HOVER_LAYER,
        type: 'line',
        ...from,
        layout,
        paint: { 'line-color': primary, 'line-width': 1.5, 'line-opacity': onlyHovered(0.6) },
      },
      firstSymbol,
    );
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'line',
      ...from,
      filter: ['==', ['get', 'id'], ''],
      paint: { 'line-color': primary, 'line-width': 2.5 },
    });
    this.stated = null;
    this.uploaded = boundaries;
    this.uploadedAttribution = attribution;
  }

  /**
   * Brings the drawn places up to the inputs: every place's colour and value (feature-state) only when they can have
   * changed, then the gaps, the selection, the fill opacity and the outlines.
   */
  sync(map: MapLibreMap, boundaries: MapBoundaries): void {
    const scale = this.inputs.scale();
    const gaps = scale.gap?.ids;
    const newCircles = this.circles.sync(map);
    // Setting the feature-state re-uploads every drawn tile's paint arrays, so a choice that changes nothing of them
    // (opacity, selection, outlines, overlays) must not repeat it (UX wave: buttons answer at once).
    const stated = { boundaries, values: this.inputs.values(), scale, theme: this.inputs.theme() };
    if (!sameStates(this.stated, stated) && !this.fadePending) {
      if (fadeWanted(this.stated, stated, this.inputs.fillOpacity()) && !reducedMotion()) {
        // New colours of the same places (another indicator, period or values view, a play's next frame): the old
        // ones fade into them. The next frame still shows the old ones; it is copied, then the new ones are set.
        this.fadePending = true;
        map.once('render', () => {
          this.fadePending = false;
          this.fade.start(map);
          this.applyStates(map);
        });
        map.triggerRepaint();
      } else {
        this.applyStates(map);
      }
    } else if (newCircles && !this.fadePending) {
      this.applyStates(map);
    }
    map.setFilter(GAP_LAYER, ['in', ['get', 'id'], ['literal', gaps ? [...gaps] : []]]);
    map.setFilter(SELECTED_LAYER, ['==', ['get', 'id'], this.inputs.selectedId() ?? '']);
    map.setPaintProperty(FILL_LAYER, 'fill-opacity', this.fillOpacity());
    const highlighted = this.highlighted();
    this.circles.paint(map, this.inputs.selectedId(), highlighted);
    const backdrop = backdropPaint(this.circles.ids.length);
    map.setPaintProperty(GAP_LAYER, 'fill-opacity', backdrop.gap);
    map.setPaintProperty(DOT_LAYER, 'circle-opacity', backdrop.dot);
    map.setPaintProperty(DOT_LAYER, 'circle-stroke-opacity', backdrop.dot);
    map.setPaintProperty(
      LINE_LAYER,
      'line-opacity',
      highlighted && !this.circles.wanted
        ? (['case', highlighted, 1, DIMMED_OUTLINE] as ExpressionSpecification)
        : backdrop.line,
    );
    const outline = this.outlines();
    map.setPaintProperty(LINE_LAYER, 'line-color', outline['line-color']);
    map.setPaintProperty(LINE_LAYER, 'line-width', outline['line-width']);
    map.setPaintProperty(LINE_LAYER, 'line-offset', outline['line-offset']);
    map.setLayoutProperty(
      LINE_LAYER,
      'visibility',
      this.inputs.showOutlines() ? 'visible' : 'none',
    );
  }

  /** Re-colours the hatching, the hover and selection outlines and the no-data fill for the current theme. */
  applyTheme(map: MapLibreMap): void {
    const theme = this.inputs.theme();
    if (map.hasImage(HATCH_IMAGE)) {
      map.updateImage(HATCH_IMAGE, hatchImage(theme));
    }
    // Added again in the new colours by the sync that follows.
    this.circles.remove(map);
    const primary = chartInk(theme).primary;
    for (const layer of [SELECTED_LAYER, HOVER_LAYER, HOVER_GLOW_LAYER]) {
      if (map.getLayer(layer)) {
        map.setPaintProperty(layer, 'line-color', primary);
      }
    }
    if (map.getLayer(DOT_LAYER)) {
      map.setPaintProperty(DOT_LAYER, 'circle-color', [
        'coalesce',
        ['feature-state', 'color'],
        chartInk(theme).noData,
      ]);
      map.setPaintProperty(DOT_LAYER, 'circle-stroke-color', themedColor(MAP_INK.separator, theme));
    }
    if (map.getLayer(FILL_LAYER)) {
      map.setPaintProperty(FILL_LAYER, 'fill-color', [
        'coalesce',
        ['feature-state', 'color'],
        chartInk(theme).noData,
      ]);
    }
  }

  /** Removes the cross-fade's still at once (a camera move: a still cannot follow it). */
  endFade(): void {
    this.fade.end();
  }

  /** The id of the place at a screen point; undefined when none (or before the layers exist). */
  placeAt(map: MapLibreMap, point: { x: number; y: number }): string | undefined {
    const id = this.featureAt(map, point)?.properties?.['id'];
    return typeof id === 'string' ? id : undefined;
  }

  /**
   * The place's rendered feature at a screen point (its `id` and, for an area, `name` properties): the circle there, else
   * the area, so a village's dot need not be hit exactly.
   */
  featureAt(map: MapLibreMap, point: { x: number; y: number }) {
    return map.getLayer(FILL_LAYER)
      ? (this.circles.featureAt(map, point) ??
          map.queryRenderedFeatures([point.x, point.y], { layers: [FILL_LAYER, DOT_LAYER] })[0])
      : undefined;
  }

  /** Marks the place under the pointer: feature-state for the fill, the glow, the outline and the circle's ring. */
  setHovered(map: MapLibreMap, id: string | null): void {
    if (id === this.hoveredId || !map.getLayer(HOVER_LAYER)) {
      return;
    }
    const sourceLayer = this.tiles?.layer;
    if (this.hoveredId !== null) {
      map.setFeatureState({ source: SOURCE_ID, sourceLayer, id: this.hoveredId }, { hover: false });
      this.circles.setState(map, this.hoveredId, { hover: false });
    }
    if (id !== null) {
      map.setFeatureState({ source: SOURCE_ID, sourceLayer, id }, { hover: true });
      this.circles.setState(map, id, { hover: true });
    }
    this.hoveredId = id;
    this.pointedId.set(id);
  }

  /** Sets every place's colour and value (feature-state) from the current inputs. */
  private applyStates(map: MapLibreMap): void {
    const boundaries = this.inputs.boundaries();
    if (!boundaries || !this.inputs.styleReady() || !map.getLayer(FILL_LAYER)) {
      return;
    }
    const scale = this.inputs.scale();
    const values = this.inputs.values();
    const theme = this.inputs.theme();
    const gaps = scale.gap?.ids;
    // On tiles, feature-state is kept per vector layer and applied to every tile as it loads.
    const sourceLayer = this.tiles?.layer;
    const circled = new Set(this.circles.ids);
    for (const id of placeIds(boundaries)) {
      // A coverage gap gets the no-data fill under its hatching, never a class colour (ADR-0027).
      const color = themedColor(
        gaps?.has(id) ? scale.noDataColor : scale.colorFor(values.get(id)),
        theme,
      );
      const state = { color, value: values.get(id) ?? null };
      map.setFeatureState({ source: SOURCE_ID, sourceLayer, id }, state);
      if (circled.has(id)) {
        this.circles.setState(map, id, state);
      }
    }
    this.stated = { boundaries, values, scale, theme };
  }

  private fillOpacity(): ExpressionSpecification | number {
    return this.circles.wanted
      ? 0
      : fillOpacityPaint(this.inputs.fillOpacity(), this.highlighted());
  }

  private outlines() {
    const theme = this.inputs.theme();
    if (this.circles.wanted) {
      // On the bare basemap the light separator would not show.
      return outlinePaint(themedColor(MAP_INK.line, theme), BACKDROP_WIDTH, false);
    }
    return outlinePaint(
      themedColor(this.inputs.outlineColor(), theme),
      this.inputs.outlineWidth(),
      this.inputs.tintOutlines(),
    );
  }

  /** The highlighted legend entry's places, as a paint condition; null when none. */
  private highlighted(): ExpressionSpecification | null {
    const theme = this.inputs.theme();
    return highlightCondition(this.inputs.highlight(), this.inputs.scale(), (c) =>
      themedColor(c, theme),
    ) as ExpressionSpecification | null;
  }
}
