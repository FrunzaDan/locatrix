import { map, Observable, of } from 'rxjs';
import { Catalog } from '../interfaces/catalog';
import { BoundaryCollection, GeoLevel } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { testDataset } from './fake-data-source';
import { AreasProvincesParishes } from './other-levels';

const indicator = (id: string, name: string) => ({ ...testDataset().indicators[0], id, name });

/**
 * Testland where an indicator may have fewer levels than its dataset: of `xx-mixed` (areas, provinces, parishes)
 * `regional` has values by area only, `local` by parish only and `everywhere` by area and province; `xx-parish` is
 * published by parish only. It counts the boundary files asked for.
 */
export class IndicatorLevels extends AreasProvincesParishes {
  readonly boundariesAsked: string[] = [];

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        datasets: [
          testDataset({
            id: 'xx-mixed',
            title: 'Mixed levels',
            geoLevels: ['country', 'nuts2', 'nuts3', 'lau'],
            indicators: [
              indicator('everywhere', 'Everywhere'),
              indicator('regional', 'Regional share'),
              indicator('local', 'Local share'),
            ],
          }),
          testDataset({
            id: 'xx-parish',
            title: 'Parishes only',
            geoLevels: ['lau'],
            indicators: [indicator('mayor', 'Mayor')],
          }),
        ],
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const places: Record<string, readonly string[]> =
      datasetId === 'xx-parish'
        ? { mayor: ['X_1', 'X_2', 'X_3'] }
        : {
            everywhere: ['XX', 'A1', 'A2', 'P1', 'P2', 'P3'],
            regional: ['XX', 'A1', 'A2'],
            local: ['X_1', 'X_2', 'X_3'],
          };
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: Object.entries(places).flatMap(([id, geos]) =>
        geos.map((geo, i): ObservationsArtifact['rows'][number] => [id, geo, '2024', 10 + i]),
      ),
    });
  }

  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    this.boundariesAsked.push(level ?? '');
    return of({ type: 'FeatureCollection', features: [] });
  }
}
