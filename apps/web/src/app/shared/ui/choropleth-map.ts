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
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  NavigationControl,
  Popup,
  setWorkerUrl,
  StyleSpecification,
} from 'maplibre-gl';
import { APP_CONFIG } from '../../core/config/app-config';
import { BoundaryCollection } from '../../domain/models/geography';
import { ColorScale } from '../util/color-scale';
import { CHART_INK } from '../util/palette';
import { MapLegend } from './map-legend';

const SOURCE_ID = 'lx-boundaries';
const FILL_LAYER = 'lx-fill';
const LINE_LAYER = 'lx-line';
const SELECTED_LAYER = 'lx-selected';
const OVERLAY_SOURCE = 'lx-overlay';
const OVERLAY_LAYER = 'lx-overlay-line';
const OVERLAY_SELECTED_LAYER = 'lx-overlay-selected';

/** Outline-only boundaries drawn above the fill (e.g. county borders over municipalities). Not interactive. */
export interface MapOverlay {
  readonly boundaries: BoundaryCollection;
  readonly color: string;
  readonly width: number;
  readonly attribution?: string;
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

function registerWorker(): void {
  if (!workerRegistered) {
    setWorkerUrl(new URL(WORKER_PATH, document.baseURI).href);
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
  imports: [MapLegend],
  template: `
    <div class="map" #container role="img" [attr.aria-label]="ariaLabel()"></div>
    @if (unavailable()) {
      <div class="unavailable" role="alert">
        <strong>The map cannot be displayed in this browser.</strong>
        <span>{{ unavailable() }} The table below shows the same values.</span>
      </div>
    } @else if (showLegend() && scale().classes.length > 0) {
      <lx-map-legend class="legend" [scale]="scale()" [title]="legendTitle()" [format]="format()" />
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      min-height: 360px;
      border-radius: var(--lx-radius);
      overflow: hidden;
    }
    .map {
      position: absolute;
      inset: 0;
    }
    .legend {
      position: absolute;
      left: 12px;
      bottom: 28px;
      z-index: 1;
    }
    .unavailable {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
      background: #f4f6f8;
      color: var(--lx-text-secondary);
      font-size: 13px;
    }
    .unavailable strong {
      color: var(--lx-text);
      font-size: 14px;
    }
  `,
})
export class ChoroplethMap {
  readonly boundaries = input<BoundaryCollection | undefined>();
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  readonly scale = input.required<ColorScale>();
  readonly selectedId = input<string | null>(null);
  readonly bbox = input<readonly [number, number, number, number] | null>(null);
  readonly legendTitle = input('');
  readonly attribution = input('');
  readonly ariaLabel = input('Map');
  readonly format = input<(value: number) => string>((v) => String(v));
  /** Basemap style URL; `undefined` uses `APP_CONFIG.basemapStyleUrl`, `null` draws boundaries only. */
  readonly basemapStyleUrl = input<string | null | undefined>(undefined);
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

  readonly entitySelected = output<string>();
  /** Emitted after every camera move (user or programmatic). */
  readonly viewChanged = output<MapView>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private readonly configStyleUrl = inject(APP_CONFIG).basemapStyleUrl;
  private map?: MapLibreMap;
  private currentStyle?: string | null;
  private styleReady = false;
  private usedFallback = false;
  private uploaded?: BoundaryCollection;
  private uploadedAttribution?: string;
  private uploadedOverlay?: MapOverlay | null;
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

      map.on('error', () => {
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

  private styleUrl(): string | null {
    const override = this.basemapStyleUrl();
    return override === undefined ? this.configStyleUrl : override;
  }

  private sync(): void {
    const map = this.map;
    const boundaries = this.boundaries();
    if (!map || !this.styleReady || !boundaries) {
      return;
    }

    if (this.uploaded !== boundaries || this.uploadedAttribution !== this.attribution()) {
      this.addLayers(map, boundaries);
      this.uploaded = boundaries;
      this.uploadedAttribution = this.attribution();
      // Re-add the overlay so it stays above the fill.
      this.uploadedOverlay = undefined;
    }
    this.syncOverlay(map);

    const scale = this.scale();
    const values = this.values();
    for (const feature of boundaries.features) {
      map.setFeatureState(
        { source: SOURCE_ID, id: feature.id },
        { color: scale.colorFor(values.get(feature.id)), value: values.get(feature.id) ?? null },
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
        map.addSource(OVERLAY_SOURCE, {
          type: 'geojson',
          data: overlay.boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
          promoteId: 'id',
          attribution: overlay.attribution ?? '',
        });
        const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
        map.addLayer(
          {
            id: OVERLAY_LAYER,
            type: 'line',
            source: OVERLAY_SOURCE,
            paint: { 'line-color': overlay.color, 'line-width': overlay.width },
          },
          firstSymbol,
        );
        map.addLayer({
          id: OVERLAY_SELECTED_LAYER,
          type: 'line',
          source: OVERLAY_SOURCE,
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

  private addLayers(map: MapLibreMap, boundaries: BoundaryCollection): void {
    for (const layer of [SELECTED_LAYER, LINE_LAYER, FILL_LAYER]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    const existing = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (existing && this.uploadedAttribution === this.attribution()) {
      existing.setData(boundaries as unknown as Parameters<GeoJSONSource['setData']>[0]);
    } else {
      // A source's attribution is fixed when it is added, so a new attribution needs a new source.
      if (existing) {
        map.removeSource(SOURCE_ID);
      }
      map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution: this.attribution(),
      });
    }

    // Draw data below the basemap's labels so place names stay readable.
    const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    map.addLayer(
      {
        id: FILL_LAYER,
        type: 'fill',
        source: SOURCE_ID,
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
        source: SOURCE_ID,
        paint: { 'line-color': this.outlineColor(), 'line-width': this.outlineWidth() },
      },
      firstSymbol,
    );
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'line',
      source: SOURCE_ID,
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

    map.on('mousemove', FILL_LAYER, (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) {
        return;
      }
      map.getCanvas().style.cursor = 'pointer';
      const value = map.getFeatureState({ source: SOURCE_ID, id: feature.id })['value'] as
        number | null;
      const name = String(feature.properties?.['name'] ?? '');
      const el = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = name;
      el.append(title);
      // With no indicator mapped (empty values), the tooltip shows the name only.
      if (this.values().size > 0) {
        const body = document.createElement('div');
        body.textContent = value === null || value === undefined ? 'No data' : this.format()(value);
        el.append(body);
      }
      popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map);
    });
    map.on('mouseleave', FILL_LAYER, () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    });
    map.on('click', FILL_LAYER, (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.['id'];
      if (typeof id === 'string') {
        this.entitySelected.emit(id);
      }
    });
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
