import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  addProtocol,
  ExpressionSpecification,
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { OverlayCollection, OverlayValue } from '../../interfaces/catalog';
import { BoundaryCollection } from '../../interfaces/geography';
import { BasemapStyle } from '../../utils/basemap-style';
import { ColorScale, ScaleReference, verdictOf, verdictText } from '../../utils/color-scale';
import { MISSING_POINT_RADIUS, POINT_RADIUS } from '../../utils/overlay-format';
import { CHART_INK } from '../../utils/palette';
import { MapLegendComponent } from '../map-legend/map-legend.component';

const SOURCE_ID = 'lx-boundaries';
const FILL_LAYER = 'lx-fill';
const LINE_LAYER = 'lx-line';
const SELECTED_LAYER = 'lx-selected';
const OVERLAY_SOURCE = 'lx-overlay';
const OVERLAY_LAYER = 'lx-overlay-line';
const OVERLAY_SELECTED_LAYER = 'lx-overlay-selected';
const FEATURE_LAYER_PREFIX = 'lx-features-';
/** Fill opacity of a solid feature layer: the basemap's roads and labels still show through. */
const SOLID_OPACITY = 0.75;

/** Outline-only boundaries drawn above the fill (e.g. county borders over municipalities). Not interactive. */
export interface MapOverlay {
  /** The polygons, or a PMTiles archive of them (ADR-0016 amendment). */
  readonly boundaries: BoundaryCollection | MapTileSource;
  readonly color: string;
  readonly width: number;
  readonly attribution?: string;
}

/**
 * Points or polygons drawn above the fill (stations, earthquakes, protected areas). Points can be clicked; every
 * feature describes itself in the hover tooltip.
 */
export interface MapFeatureLayer {
  readonly id: string;
  readonly kind: 'point' | 'polygon';
  /** The features, or a PMTiles archive of them (ADR-0016). */
  readonly data: OverlayCollection | MapTileSource;
  /**
   * Colour of every feature; per value of a category property (other values get `fallback`); or by classes of a
   * numeric property: `colors[i]` from `breaks[i - 1]` (inclusive) up, `fallback` where the value is missing; or by
   * rated bands of a numeric property: the first band whose `upTo` the value does not exceed (the last has none),
   * drawn with its colour and radius; worse bands (higher `rank`) draw on top.
   */
  readonly color:
    | string
    | {
        readonly property: string;
        readonly colors: Readonly<Record<string, string>>;
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly breaks: readonly number[];
        readonly colors: readonly string[];
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly bands: readonly MapBand[];
        readonly fallback: string;
      };
  /** Point radius from a numeric property, linear over `domain`. */
  readonly sizeBy?: { readonly property: string; readonly domain: readonly [number, number] };
  /** Polygons that tile the land (grid cells): drawn more opaque and without outlines, so they read as one surface. */
  readonly solid?: boolean;
  readonly attribution?: string;
  /** Tooltip lines below the feature name. */
  readonly describe: (properties: Readonly<Record<string, OverlayValue>>) => readonly string[];
}

/** A PMTiles archive (absolute URL) and the name of its one vector layer. */
export interface MapTileSource {
  readonly url: string;
  readonly layer: string;
}

/**
 * Boundaries read from a PMTiles archive (ADR-0016, 2026-12-02 amendment): features carry `id` (promoted for
 * feature-state) and `name`. `ids` lists every place in the archive, so values can be set before its tiles load.
 */
export interface MapTileBoundaries extends MapTileSource {
  readonly ids: readonly string[];
}

/** The filled places: a GeoJSON collection or a tile archive. */
export type MapBoundaries = BoundaryCollection | MapTileBoundaries;

/** Whether boundaries come from vector tiles rather than a GeoJSON collection. */
export function isTiled(
  boundaries: BoundaryCollection | MapTileSource,
): boundaries is MapTileSource {
  return 'url' in boundaries;
}

export interface MapBand {
  readonly upTo: number | null;
  readonly color: string;
  readonly radius: number;
  readonly rank: number;
}

export interface MapFeatureRef {
  readonly layerId: string;
  readonly featureId: string;
}

/** Camera position, as reported by `viewChanged` and accepted by `initialView`. */
export interface MapView {
  readonly center: readonly [number, number];
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
}

export interface FitPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * MapLibre 6 locates its web worker relative to its own module URL, which does not survive bundling. The worker is
 * copied as a build asset (angular.json → vendor/maplibre, same package version) and registered once here.
 */
const WORKER_PATH = 'vendor/maplibre/maplibre-gl-worker.mjs';
let workerRegistered = false;

/** Registers the worker and the `pmtiles://` protocol (vector tile archives read with HTTP Range requests) once. */
function registerWorker(): void {
  if (!workerRegistered) {
    setWorkerUrl(new URL(WORKER_PATH, document.baseURI).href);
    addProtocol('pmtiles', new Protocol().tile);
    workerRegistered = true;
  }
}

/** Style used when no basemap is configured or the basemap cannot be loaded (ADR-0006). */
const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f4f6f8' } }],
};

/**
 * Choropleth map (MapLibre GL). Geometry is uploaded once; recolouring uses feature-state, so changing the
 * indicator or period does not re-upload polygons. Purely presentational: values, scale and selection are inputs.
 * `initialView`, `rotatable` and `controlsPosition` are read once, when the map is created.
 */
@Component({
  selector: 'lx-choropleth-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapLegendComponent],
  templateUrl: './choropleth-map.component.html',
  styleUrl: './choropleth-map.component.scss',
})
export class ChoroplethMapComponent {
  readonly boundaries = input<MapBoundaries | undefined>();
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  readonly scale = input.required<ColorScale>();
  readonly selectedId = input<string | null>(null);
  readonly bbox = input<readonly [number, number, number, number] | null>(null);
  readonly legendTitle = input('');
  readonly attribution = input('');
  readonly ariaLabel = input('Map');
  readonly format = input<(value: number) => string>((v) => String(v));
  /** Basemap (`BasemapService.styleOf`): a style or its URL; `null` = boundaries only, as is `undefined` (not known yet). */
  readonly basemapStyle = input<BasemapStyle | undefined>(undefined);
  readonly initialView = input<MapView | null>(null);
  readonly fillOpacity = input(0.88);
  readonly showOutlines = input(true);
  readonly outlineColor = input('#ffffff');
  readonly outlineWidth = input(1);
  /** Optional second set of boundaries drawn as outlines above the fill; the selection is highlighted in both. */
  readonly overlay = input<MapOverlay | null>(null);
  /** Allows rotating and tilting (needed for 3D buildings). */
  readonly rotatable = input(false);
  readonly controlsPosition = input<'top-right' | 'bottom-right'>('top-right');
  /** Set false when the page shows the legend elsewhere. */
  readonly showLegend = input(true);
  /** Point and polygon layers drawn above the fill, in order (later ones on top). */
  readonly featureLayers = input<readonly MapFeatureLayer[]>([]);
  readonly selectedFeature = input<MapFeatureRef | null>(null);
  /** Tooltip lines for a place; replaces the formatted value (e.g. both values of a bivariate map). */
  readonly describePlace = input<((id: string) => readonly string[]) | null>(null);
  /** The source's flag on a place's value, in words ("provisional"), added to its tooltip value. */
  readonly flagOf = input<((id: string) => string | null) | null>(null);

  readonly entitySelected = output<string>();
  readonly featureSelected = output<MapFeatureRef>();
  /** The id of a feature layer whose tiles could not be read. */
  readonly featureLayerFailed = output<string>();
  /** The URL of a boundary archive (fill or outlines) whose tiles could not be read. */
  readonly boundaryTilesFailed = output<string>();
  /** Emitted after every camera move (user or programmatic). */
  readonly viewChanged = output<MapView>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private map?: MapLibreMap;
  private currentStyle?: BasemapStyle;
  private styleReady = false;
  private usedFallback = false;
  private uploaded?: MapBoundaries;
  /** The vector layer of the fill source when it is tiled (feature-state needs it). */
  private fillTiles: MapTileSource | null = null;
  private uploadedAttribution?: string;
  private uploadedOverlay?: MapOverlay | null;
  private uploadedLayers: readonly MapFeatureLayer[] = [];
  /** Reason the map could not start (e.g. no WebGL2); the page keeps working through its table view. */
  protected readonly unavailable = signal<string | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      let map: MapLibreMap;
      const view = this.initialView();
      const rotatable = this.rotatable();
      this.currentStyle = this.styleUrl();
      try {
        registerWorker();
        map = new MapLibreMap({
          container: this.container().nativeElement,
          style: this.currentStyle ?? FALLBACK_STYLE,
          ...(view
            ? {
                center: [view.center[0], view.center[1]],
                zoom: view.zoom,
                pitch: view.pitch,
                bearing: view.bearing,
              }
            : {
                bounds: (this.bbox() as LngLatBoundsLike | null) ?? undefined,
                fitBoundsOptions: { padding: 24 },
              }),
          attributionControl: { compact: true },
          dragRotate: rotatable,
          pitchWithRotate: rotatable,
        });
      } catch (error) {
        const webgl = error instanceof Error && /webgl/i.test(error.message);
        this.unavailable.set(
          webgl
            ? 'It requires WebGL2, which is unavailable or disabled.'
            : 'The map renderer failed to start.',
        );
        console.error('Choropleth map could not be created', error);
        return;
      }
      map.addControl(
        new NavigationControl({ showCompass: rotatable, visualizePitch: rotatable }),
        this.controlsPosition(),
      );
      if (!rotatable) {
        map.touchZoomRotate.disableRotation();
      }
      map.on('moveend', () => this.viewChanged.emit(currentView(map)));

      map.on('error', (event) => {
        // A feature layer's tiles could not be read: say so in the panel, not only in the console.
        // Source errors carry the source id (MapLibre adds it to the event object at runtime).
        const sourceId = (event as { sourceId?: unknown }).sourceId;
        if (typeof sourceId === 'string' && sourceId.startsWith(FEATURE_LAYER_PREFIX)) {
          this.featureLayerFailed.emit(sourceId.slice(FEATURE_LAYER_PREFIX.length));
          return;
        }
        const failedTiles =
          sourceId === SOURCE_ID
            ? this.fillTiles
            : sourceId === OVERLAY_SOURCE && this.uploadedOverlay
              ? tilesOf(this.uploadedOverlay.boundaries)
              : null;
        if (failedTiles) {
          this.boundaryTilesFailed.emit(failedTiles.url);
          return;
        }
        // Basemap unreachable (no SLA, see risk R-06): fall back to boundaries-only rendering.
        if (!this.styleReady && !this.usedFallback) {
          this.usedFallback = true;
          map.setStyle(FALLBACK_STYLE);
        }
      });
      map.on('style.load', () => {
        this.styleReady = true;
        this.uploaded = undefined;
        this.uploadedOverlay = undefined;
        this.uploadedLayers = [];
        this.sync();
      });
      this.registerInteractions(map);
      this.map = map;

      const resizeObserver = new ResizeObserver(() => map.resize());
      resizeObserver.observe(this.container().nativeElement);
      destroyRef.onDestroy(() => {
        resizeObserver.disconnect();
        map.remove();
      });
    });

    // Re-sync whenever any input changes.
    effect(() => {
      this.boundaries();
      this.values();
      this.scale();
      this.selectedId();
      this.fillOpacity();
      this.showOutlines();
      this.outlineColor();
      this.outlineWidth();
      this.overlay();
      this.attribution();
      this.featureLayers();
      this.selectedFeature();
      this.sync();
    });

    // Basemap switch: a full style reload; 'style.load' then re-adds the data layers.
    effect(() => {
      const style = this.styleUrl();
      const map = this.map;
      if (map && style !== this.currentStyle) {
        this.currentStyle = style;
        this.styleReady = false;
        this.usedFallback = false;
        map.setStyle(style ?? FALLBACK_STYLE, { diff: false });
      }
    });
  }

  /** Moves the camera to a [minLon, minLat, maxLon, maxLat] box; returns false before the map exists. */
  fitBox(
    bounds: readonly [number, number, number, number],
    padding: number | FitPadding = 48,
    maxZoom = 12,
  ): boolean {
    if (!this.map) {
      return false;
    }
    this.map.fitBounds(bounds as unknown as LngLatBoundsLike, { padding, maxZoom });
    return true;
  }

  private styleUrl(): BasemapStyle {
    return this.basemapStyle() ?? null;
  }

  private sync(): void {
    const map = this.map;
    const boundaries = this.boundaries();
    if (!map || !this.styleReady || !boundaries) {
      return;
    }

    if (
      !sameBoundaries(this.uploaded, boundaries) ||
      this.uploadedAttribution !== this.attribution()
    ) {
      this.addLayers(map, boundaries);
      this.uploaded = boundaries;
      this.uploadedAttribution = this.attribution();
      // Re-add the overlay and the feature layers so they stay above the fill.
      this.uploadedOverlay = undefined;
      this.uploadedLayers = [];
    }
    this.syncOverlay(map);
    this.syncFeatureLayers(map);

    const scale = this.scale();
    const values = this.values();
    // On tiles, feature-state is kept per vector layer and applied to every tile as it loads.
    const sourceLayer = this.fillTiles?.layer;
    for (const id of placeIds(boundaries)) {
      map.setFeatureState(
        { source: SOURCE_ID, sourceLayer, id },
        { color: scale.colorFor(values.get(id)), value: values.get(id) ?? null },
      );
    }
    map.setFilter(SELECTED_LAYER, ['==', ['get', 'id'], this.selectedId() ?? '']);
    map.setPaintProperty(FILL_LAYER, 'fill-opacity', this.fillOpacity());
    map.setPaintProperty(LINE_LAYER, 'line-color', this.outlineColor());
    map.setPaintProperty(LINE_LAYER, 'line-width', this.outlineWidth());
    map.setLayoutProperty(LINE_LAYER, 'visibility', this.showOutlines() ? 'visible' : 'none');
  }

  private syncOverlay(map: MapLibreMap): void {
    const overlay = this.overlay();
    if (this.uploadedOverlay !== overlay) {
      for (const layer of [OVERLAY_SELECTED_LAYER, OVERLAY_LAYER]) {
        if (map.getLayer(layer)) {
          map.removeLayer(layer);
        }
      }
      if (map.getSource(OVERLAY_SOURCE)) {
        map.removeSource(OVERLAY_SOURCE);
      }
      if (overlay) {
        map.addSource(
          OVERLAY_SOURCE,
          boundarySource(overlay.boundaries, overlay.attribution ?? ''),
        );
        const from = layerSource(OVERLAY_SOURCE, tilesOf(overlay.boundaries));
        const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
        map.addLayer(
          {
            id: OVERLAY_LAYER,
            type: 'line',
            ...from,
            paint: { 'line-color': overlay.color, 'line-width': overlay.width },
          },
          firstSymbol,
        );
        map.addLayer({
          id: OVERLAY_SELECTED_LAYER,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': CHART_INK.primary, 'line-width': 2.5 },
        });
      }
      this.uploadedOverlay = overlay;
    }
    if (overlay) {
      map.setFilter(OVERLAY_SELECTED_LAYER, ['==', ['get', 'id'], this.selectedId() ?? '']);
    }
  }

  /** Adds, removes or replaces the feature layers whose input changed; restyles the selection. */
  private syncFeatureLayers(map: MapLibreMap): void {
    const layers = this.featureLayers();
    const changed =
      layers.length !== this.uploadedLayers.length ||
      layers.some((l, i) => l !== this.uploadedLayers[i]);
    if (changed) {
      // Remove the previous layers and any left on the map under the new ids (e.g. after the fill was re-added).
      for (const old of [...this.uploadedLayers, ...layers]) {
        for (const id of layerIds(old)) {
          if (map.getLayer(id)) {
            map.removeLayer(id);
          }
        }
        if (map.getSource(FEATURE_LAYER_PREFIX + old.id)) {
          map.removeSource(FEATURE_LAYER_PREFIX + old.id);
        }
      }
      const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      // Polygons below the place labels, points above them; both keep the input order.
      for (const layer of layers) {
        this.addFeatureLayer(map, layer, layer.kind === 'polygon' ? firstSymbol : undefined);
      }
      this.uploadedLayers = layers;
    }
    const selected = this.selectedFeature();
    for (const layer of layers) {
      const id = selected?.layerId === layer.id ? selected.featureId : '';
      const [, , highlight] = layerIds(layer);
      map.setFilter(highlight, ['==', ['get', 'id'], id]);
    }
  }

  private addFeatureLayer(map: MapLibreMap, layer: MapFeatureLayer, before?: string): void {
    const source = FEATURE_LAYER_PREFIX + layer.id;
    map.addSource(source, featureSource(layer));
    // A tiled layer names its vector layer in every map layer that draws it.
    const tiles = tileSource(layer);
    const from = tiles ? { source, 'source-layer': tiles.layer } : { source };
    const color = colorExpression(layer);
    const [main, outline, highlight] = layerIds(layer);
    if (layer.kind === 'polygon') {
      map.addLayer(
        {
          id: main,
          type: 'fill',
          ...from,
          // Without antialiasing, cells that share an edge show no hairline between them.
          paint: {
            'fill-color': color,
            'fill-opacity': layer.solid ? SOLID_OPACITY : 0.28,
            'fill-antialias': !layer.solid,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: outline,
          type: 'line',
          ...from,
          paint: {
            'line-color': color,
            'line-width': layer.solid ? 0 : 1,
            'line-opacity': layer.solid ? 0 : 0.9,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: highlight,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': CHART_INK.primary, 'line-width': 2 },
        },
        before,
      );
      return;
    }
    const radius = radiusExpression(layer);
    // Larger and higher values draw on top, so they are not hidden under their neighbours.
    const sortKey =
      typeof layer.color === 'object' && 'bands' in layer.color
        ? bandExpression(layer.color, (b) => b.rank, -1)
        : (layer.sizeBy?.property ??
          (typeof layer.color === 'object' && 'breaks' in layer.color
            ? layer.color.property
            : null));
    map.addLayer(
      {
        id: main,
        type: 'circle',
        ...from,
        layout:
          typeof sortKey === 'string'
            ? { 'circle-sort-key': ['coalesce', ['to-number', ['get', sortKey]], -1] }
            : sortKey
              ? { 'circle-sort-key': sortKey }
              : {},
        paint: {
          'circle-color': color,
          'circle-radius': radius,
          'circle-opacity': 0.85,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
        },
      },
      before,
    );
    // The outline slot is unused for points; the highlight ring sits above the circle.
    map.addLayer(
      {
        id: highlight,
        type: 'circle',
        ...from,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'circle-color': 'rgba(0,0,0,0)',
          'circle-radius': radius,
          'circle-stroke-color': CHART_INK.primary,
          'circle-stroke-width': 2.5,
        },
      },
      before,
    );
  }

  private addLayers(map: MapLibreMap, boundaries: MapBoundaries): void {
    for (const layer of [SELECTED_LAYER, LINE_LAYER, FILL_LAYER]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    const tiles = tilesOf(boundaries);
    const existing = map.getSource(SOURCE_ID);
    if (existing?.type === 'geojson' && !tiles && this.uploadedAttribution === this.attribution()) {
      (existing as GeoJSONSource).setData(
        boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
      );
    } else {
      // A source's attribution and type are fixed when it is added: a new one needs a new source.
      if (existing) {
        map.removeSource(SOURCE_ID);
      }
      map.addSource(SOURCE_ID, boundarySource(boundaries, this.attribution()));
    }
    this.fillTiles = tiles;
    const from = layerSource(SOURCE_ID, tiles);

    // Draw data below the basemap's labels so place names stay readable.
    const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    map.addLayer(
      {
        id: FILL_LAYER,
        type: 'fill',
        ...from,
        paint: {
          'fill-color': ['coalesce', ['feature-state', 'color'], CHART_INK.noData],
          'fill-opacity': this.fillOpacity(),
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: LINE_LAYER,
        type: 'line',
        ...from,
        paint: { 'line-color': this.outlineColor(), 'line-width': this.outlineWidth() },
      },
      firstSymbol,
    );
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'line',
      ...from,
      filter: ['==', ['get', 'id'], ''],
      paint: { 'line-color': CHART_INK.primary, 'line-width': 2.5 },
    });
  }

  private registerInteractions(map: MapLibreMap): void {
    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'lx-map-popup',
    });

    // One handler for every layer: features of the top-most feature layer win over the place under them.
    map.on('mousemove', (e) => {
      const hit = this.featureAt(map, e.point);
      const place = map.getLayer(FILL_LAYER)
        ? map.queryRenderedFeatures(e.point, { layers: [FILL_LAYER] })[0]
        : undefined;
      if (!hit && !place) {
        map.getCanvas().style.cursor = '';
        popup.remove();
        return;
      }
      map.getCanvas().style.cursor = 'pointer';
      const el = document.createElement('div');
      if (hit) {
        appendLines(el, String(hit.properties['name'] ?? ''), hit.layer.describe(hit.properties));
      }
      if (place && (!hit || hit.layer.kind === 'polygon')) {
        const value = map.getFeatureState({
          source: SOURCE_ID,
          sourceLayer: this.fillTiles?.layer,
          id: place.id,
        })['value'] as number | null;
        // With no indicator mapped (empty values), the tooltip shows the name only.
        const describe = this.describePlace();
        const placeId = String(place.properties?.['id'] ?? place.id);
        const lines = describe
          ? describe(placeId)
          : this.values().size > 0
            ? this.valueLines(value, this.flagOf()?.(placeId) ?? null)
            : [];
        appendLines(el, String(place.properties?.['name'] ?? ''), lines, !!hit);
      }
      popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map);
    });
    map.on('mouseout', () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    });
    map.on('click', (e) => {
      const hit = this.featureAt(map, e.point);
      if (hit?.layer.kind === 'point') {
        this.featureSelected.emit({
          layerId: hit.layer.id,
          featureId: String(hit.properties['id']),
        });
        return;
      }
      const id = map.getLayer(FILL_LAYER)
        ? map.queryRenderedFeatures(e.point, { layers: [FILL_LAYER] })[0]?.properties?.['id']
        : undefined;
      if (typeof id === 'string') {
        this.entitySelected.emit(id);
      }
    });
  }

  /** Top-most feature-layer feature at a screen point (points before polygons, later layers first). */
  private featureAt(
    map: MapLibreMap,
    point: { x: number; y: number },
  ): { layer: MapFeatureLayer; properties: Record<string, OverlayValue> } | null {
    // Later layers are drawn on top; the sort is stable, so that order holds within points and polygons.
    const layers = [...this.uploadedLayers]
      .reverse()
      .sort((a, b) => Number(b.kind === 'point') - Number(a.kind === 'point'));
    for (const layer of layers) {
      const [main] = layerIds(layer);
      if (!map.getLayer(main)) {
        continue;
      }
      // A few pixels of slack make small points easy to hit.
      const box: [[number, number], [number, number]] =
        layer.kind === 'point'
          ? [
              [point.x - 4, point.y - 4],
              [point.x + 4, point.y + 4],
            ]
          : [
              [point.x, point.y],
              [point.x, point.y],
            ];
      const feature = map.queryRenderedFeatures(box, { layers: [main] })[0];
      if (feature) {
        return { layer, properties: (feature.properties ?? {}) as Record<string, OverlayValue> };
      }
    }
    return null;
  }

  private valueLines(value: number | null | undefined, flag: string | null): string[] {
    return valueTooltipLines(value, flag, this.format(), this.scale().reference);
  }
}

/**
 * Tooltip lines for a place's value: the value with the source's flag in words ("16,800 EUR (provisional)"), and
 * better or worse than the scale's reference when it has one.
 */
export function valueTooltipLines(
  value: number | null | undefined,
  flag: string | null,
  format: (value: number) => string,
  reference: ScaleReference | undefined,
): string[] {
  if (value === null || value === undefined) {
    return ['No data'];
  }
  const text = flag ? `${format(value)} (${flag})` : format(value);
  return reference
    ? [
        text,
        `${verdictText(verdictOf(value, reference.value, reference.direction), reference.label)} (${format(reference.value)})`,
      ]
    : [text];
}

function tilesOf(boundaries: BoundaryCollection | MapTileSource): MapTileSource | null {
  return isTiled(boundaries) ? boundaries : null;
}

/** Every place id the fill is coloured for. */
function placeIds(boundaries: MapBoundaries): readonly string[] {
  return isTiled(boundaries) ? boundaries.ids : boundaries.features.map((f) => f.id);
}

/** The same polygons: the same collection, or the same archive and vector layer (ids may be a new array). */
function sameBoundaries(a: MapBoundaries | undefined, b: MapBoundaries): boolean {
  return a === b || (!!a && isTiled(a) && isTiled(b) && a.url === b.url && a.layer === b.layer);
}

/** A GeoJSON source, or a vector source over a `pmtiles://` archive; both promote `id` for feature-state. */
export function boundarySource(
  boundaries: BoundaryCollection | MapTileSource,
  attribution: string,
): SourceSpecification {
  return isTiled(boundaries)
    ? { type: 'vector', url: `pmtiles://${boundaries.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}

/** The source of a map layer, naming the vector layer when it is tiled. */
export function layerSource(
  source: string,
  tiles: MapTileSource | null,
): { source: string; 'source-layer'?: string } {
  return tiles ? { source, 'source-layer': tiles.layer } : { source };
}

function tileSource(layer: MapFeatureLayer): MapTileSource | null {
  return 'url' in layer.data ? layer.data : null;
}

function featureSource(layer: MapFeatureLayer): SourceSpecification {
  const attribution = layer.attribution ?? '';
  const tiles = tileSource(layer);
  return tiles
    ? { type: 'vector', url: `pmtiles://${tiles.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: layer.data as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}

/** [main, outline, highlight] MapLibre layer ids of a feature layer. */
function layerIds(layer: MapFeatureLayer): readonly [string, string, string] {
  const base = FEATURE_LAYER_PREFIX + layer.id;
  return [`${base}-main`, `${base}-outline`, `${base}-highlight`];
}

function colorExpression(layer: MapFeatureLayer): string | ExpressionSpecification {
  const color = layer.color;
  if (typeof color === 'string') {
    return color;
  }
  if ('bands' in color) {
    return bandExpression(color, (b) => b.color, color.fallback);
  }
  if ('breaks' in color) {
    const value = ['get', color.property];
    const steps = color.breaks.flatMap((b, i) => [b, color.colors[i + 1]]);
    return [
      'case',
      ['==', ['typeof', value], 'number'],
      steps.length > 0 ? ['step', value, color.colors[0], ...steps] : color.colors[0],
      color.fallback,
    ] as unknown as ExpressionSpecification;
  }
  const pairs = Object.entries(color.colors).flat();
  return pairs.length === 0
    ? color.fallback
    : ([
        'match',
        ['coalesce', ['get', color.property], ''],
        ...pairs,
        color.fallback,
      ] as unknown as ExpressionSpecification);
}

/** One output per band: the first band whose bound the value does not exceed; `missing` when there is no number. */
function bandExpression<T extends string | number>(
  color: { readonly property: string; readonly bands: readonly MapBand[] },
  pick: (band: MapBand) => T,
  missing: T,
): ExpressionSpecification {
  const value = ['get', color.property];
  const bounded = color.bands.filter((b) => b.upTo !== null);
  const open = color.bands.find((b) => b.upTo === null) ?? color.bands[color.bands.length - 1];
  return [
    'case',
    ['!=', ['typeof', value], 'number'],
    missing,
    ...bounded.flatMap((b) => [['<=', value, b.upTo], pick(b)]),
    pick(open),
  ] as unknown as ExpressionSpecification;
}

function radiusExpression(layer: MapFeatureLayer): number | ExpressionSpecification {
  const size = layer.sizeBy;
  const color = layer.color;
  if (!size && typeof color === 'object' && 'bands' in color) {
    return bandExpression(color, (b) => b.radius, MISSING_POINT_RADIUS);
  }
  if (!size && typeof color === 'object' && 'breaks' in color) {
    // Coloured by a value: features without one stay visible but recede.
    return ['case', ['==', ['typeof', ['get', color.property]], 'number'], 6, MISSING_POINT_RADIUS];
  }
  if (!size) {
    return 5;
  }
  const [min, max] = size.domain;
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['to-number', ['get', size.property]], min],
    min,
    POINT_RADIUS[0],
    max,
    POINT_RADIUS[1],
  ];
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

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function currentView(map: MapLibreMap): MapView {
  const center = map.getCenter();
  return {
    center: [round(center.lng, 4), round(center.lat, 4)],
    zoom: round(map.getZoom(), 2),
    pitch: Math.round(map.getPitch()),
    bearing: Math.round(map.getBearing()),
  };
}
