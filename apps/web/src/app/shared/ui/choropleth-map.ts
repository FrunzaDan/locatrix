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
    } @else if (scale().classes.length > 0) {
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

  readonly entitySelected = output<string>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private readonly basemapStyleUrl = inject(APP_CONFIG).basemapStyleUrl;
  private map?: MapLibreMap;
  private styleReady = false;
  private usedFallback = false;
  private uploaded?: BoundaryCollection;
  /** Reason the map could not start (e.g. no WebGL2); the page keeps working through its table view. */
  protected readonly unavailable = signal<string | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      let map: MapLibreMap;
      try {
        registerWorker();
        map = new MapLibreMap({
          container: this.container().nativeElement,
          style: this.basemapStyleUrl ?? FALLBACK_STYLE,
          bounds: (this.bbox() as LngLatBoundsLike | null) ?? undefined,
          fitBoundsOptions: { padding: 24 },
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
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
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.touchZoomRotate.disableRotation();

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
      this.sync();
    });
  }

  private sync(): void {
    const map = this.map;
    const boundaries = this.boundaries();
    if (!map || !this.styleReady || !boundaries) {
      return;
    }

    if (this.uploaded !== boundaries) {
      this.addLayers(map, boundaries);
      this.uploaded = boundaries;
    }

    const scale = this.scale();
    const values = this.values();
    for (const feature of boundaries.features) {
      map.setFeatureState(
        { source: SOURCE_ID, id: feature.id },
        { color: scale.colorFor(values.get(feature.id)), value: values.get(feature.id) ?? null },
      );
    }
    map.setFilter(SELECTED_LAYER, ['==', ['get', 'id'], this.selectedId() ?? '']);
  }

  private addLayers(map: MapLibreMap, boundaries: BoundaryCollection): void {
    for (const layer of [SELECTED_LAYER, LINE_LAYER, FILL_LAYER]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    const existing = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(boundaries as unknown as Parameters<GeoJSONSource['setData']>[0]);
    } else {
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
          'fill-opacity': 0.88,
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: LINE_LAYER,
        type: 'line',
        source: SOURCE_ID,
        paint: { 'line-color': '#ffffff', 'line-width': 1 },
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
      const body = document.createElement('div');
      body.textContent = value === null || value === undefined ? 'No data' : this.format()(value);
      el.append(title, body);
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
