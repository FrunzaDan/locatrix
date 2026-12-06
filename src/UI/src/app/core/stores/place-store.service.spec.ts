import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Observable, of } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { FakeDataSource, provideFakeData, testCatalog } from '../../testing/fake-data-source';
import { LocatrixDataSource } from '../data/data-source.service';
import { PlaceStore } from './place-store.service';

class PlaceFileSource extends FakeDataSource {
  readonly asked: string[] = [];

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.asked.push(`${countryCode}/${level}/${placeId}`);
    return of({ id: placeId, name: 'North', level, countryCode } as PlaceArtifact);
  }
}

function withPlaceFiles(levels: readonly GeoLevel[]): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({ ...c, places: { path: 'places/XX', levels } })),
  };
}

function setUp(catalog: Catalog): { store: PlaceStore; source: PlaceFileSource } {
  const source = new PlaceFileSource(catalog);
  TestBed.configureTestingModule({
    providers: [...provideFakeData(catalog), { provide: LocatrixDataSource, useValue: source }],
  });
  return { store: TestBed.inject(PlaceStore), source };
}

describe('PlaceStore', () => {
  it('loads the place file when the catalog lists files for the level', async () => {
    const { store, source } = setUp(withPlaceFiles(['nuts3']));
    const place = await firstValueFrom(store.place('nuts3', 'XX1'));
    expect(place?.id).toBe('XX1');
    expect(source.asked).toEqual(['XX/nuts3/XX1']);
  });

  it('asks the data source once for a place shown by several views', async () => {
    const { store, source } = setUp(withPlaceFiles(['nuts3']));
    await firstValueFrom(store.place('nuts3', 'XX1'));
    await firstValueFrom(store.place('nuts3', 'XX1'));
    expect(source.asked).toEqual(['XX/nuts3/XX1']);
  });

  it('answers null without a request when the level has no files', async () => {
    const { store, source } = setUp(withPlaceFiles(['nuts3']));
    expect(await firstValueFrom(store.place('lau', 'XX101'))).toBeNull();
    expect(source.asked).toEqual([]);
  });

  it('answers null for a catalog without place files', async () => {
    const { store, source } = setUp(testCatalog());
    expect(await firstValueFrom(store.place('nuts3', 'XX1'))).toBeNull();
    expect(source.asked).toEqual([]);
  });
});
