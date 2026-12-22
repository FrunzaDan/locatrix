import { Observable, of } from 'rxjs';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/** Testland with municipalities published as GeoJSON and as vector tiles (ADR-0016 amendment). */
export class TiledMunicipalities extends FakeDataSource {
  readonly requested: string[] = [];

  constructor() {
    const base = testCatalog([testDataset({ geoLevels: ['country', 'nuts3', 'lau'] })]);
    const country = base.countries[0];
    super({
      ...base,
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
          boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
          boundaryTiles: {
            lau: {
              path: 'geo/XX/boundaries-lau.pmtiles',
              layer: 'lau',
              minZoom: 0,
              maxZoom: 10,
              boundsPath: 'geo/XX/bounds-lau.json',
            },
          },
        },
      ],
    });
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX' },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX' },
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1' },
        { id: 'XX_21', countryCode, name: 'Gamma', level: 'lau', parentId: 'XX2' },
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2024', 300],
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
        ['population', 'XX_11', '2024', 100],
        ['population', 'XX_21', '2024', 200],
      ],
    });
  }

  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    this.requested.push(`boundaries-${level}`);
    return of({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'XX_11',
          properties: { id: 'XX_11', name: 'Alpha' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 0],
              ],
            ],
          },
        },
      ],
    });
  }

  override boundaryBounds(_countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    this.requested.push(`bounds-${level}`);
    return of({ level, bounds: { XX_21: [0.2, 0.1, 0.4, 0.3] } });
  }
}
