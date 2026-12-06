import { Observable, of, throwError } from 'rxjs';
import { OverlayCollection, OverlayInfo } from '../interfaces/catalog';
import {
  FakeDataSource,
  TEST_OVERLAY_FEATURES,
  testCatalog,
  testOverlay,
} from './fake-data-source';

// Overlays for God's Eye's page specs (components/gods-eye/*.spec.ts).

/** Testland with two overlays: categorised weather stations and earthquakes sized by magnitude. */
export class OverlayDataSource extends FakeDataSource {
  constructor(private readonly failing: readonly string[] = []) {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({ style: { ...testOverlay().style, measures: ['meanTemp'] } }),
        testOverlay({
          id: 'xx-quakes',
          title: 'Earthquakes',
          period: '1973–2026',
          status: 'partial',
          properties: [{ id: 'meanTemp', name: 'Magnitude', kind: 'number', decimals: 1 }],
          style: { sizeBy: 'meanTemp', sizeDomain: [2.5, 8] },
        }),
      ],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    return this.failing.includes(overlayId)
      ? throwError(() => new Error('offline'))
      : super.overlay(overlayId);
  }
}

/** The test overlay with one feature, drawn as points or as areas. */
export class OneFeatureDataSource extends FakeDataSource {
  constructor(geometry: OverlayInfo['geometry']) {
    super({ ...testCatalog(), overlays: [testOverlay({ geometry })] });
  }

  override overlay(): Observable<OverlayCollection> {
    return of({ ...TEST_OVERLAY_FEATURES, features: TEST_OVERLAY_FEATURES.features.slice(0, 1) });
  }
}

/** Testland with protected areas published as vector tiles (ADR-0016); counts every GeoJSON request. */
export class TiledOverlayDataSource extends FakeDataSource {
  readonly requested: string[] = [];

  constructor(style?: OverlayInfo['style']) {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({
          id: 'xx-areas',
          title: 'Protected areas',
          geometry: 'polygon',
          path: 'overlays/xx-areas/features.geojson',
          tiles: {
            path: 'overlays/xx-areas/tiles.pmtiles',
            layer: 'xx-areas',
            minZoom: 0,
            maxZoom: 11,
          },
          ...(style ? { style } : {}),
        }),
      ],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    this.requested.push(overlayId);
    return super.overlay(overlayId);
  }
}
