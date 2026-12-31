import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Observable, of, Subject, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { FakeDataSource, provideFakeData, testCatalog } from '../../testing/fake-data-source';
import { LocatrixDataSource } from '../data/data-source.service';
import { KEPT_PLACES, PlaceStore } from './place-store.service';

class PlaceFileSource extends FakeDataSource {
  readonly asked: string[] = [];

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.asked.push(`${countryCode}/${level}/${placeId}`);
    return of({ id: placeId, name: 'North', level, countryCode } as PlaceArtifact);
  }
}

/** Answers each place only when told to. */
class SlowPlaceSource extends PlaceFileSource {
  readonly answers = new Map<string, Subject<PlaceArtifact>>();

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    void super.place(countryCode, level, placeId);
    const answer = new Subject<PlaceArtifact>();
    this.answers.set(placeId, answer);
    return answer;
  }

  answer(placeId: string): void {
    this.answers.get(placeId)!.next({ id: placeId } as PlaceArtifact);
    this.answers.get(placeId)!.complete();
  }
}

class FailingOnceSource extends PlaceFileSource {
  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    const file = super.place(countryCode, level, placeId);
    return this.asked.length === 1 ? throwError(() => new Error('offline')) : file;
  }
}

function withPlaceFiles(levels: readonly GeoLevel[]): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({ ...c, places: { path: 'places/XX', levels } })),
  };
}

function setUp<T extends PlaceFileSource = PlaceFileSource>(
  catalog: Catalog,
  Source: new (catalog: Catalog) => T = PlaceFileSource as new (catalog: Catalog) => T,
): { store: PlaceStore; source: T } {
  const source = new Source(catalog);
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

  describe('keeps the most recently used files only', () => {
    const path = (id: string) => `XX/nuts3/${id}`;
    const others = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => `P${from + i}`);

    async function open(store: PlaceStore, ids: readonly string[]): Promise<void> {
      for (const id of ids) {
        expect((await firstValueFrom(store.place('nuts3', id)))?.id).toBe(id);
      }
    }

    it('drops the oldest and asks for it again', async () => {
      const { store, source } = setUp(withPlaceFiles(['nuts3']));
      await open(store, ['XX1', 'XX2', ...others(0, KEPT_PLACES - 1)]);
      source.asked.length = 0;
      await open(store, ['XX2']);
      expect(source.asked).toEqual([]);
      await open(store, ['XX1']);
      expect(source.asked).toEqual([path('XX1')]);
    });

    it('counts a place asked for again as the newest', async () => {
      const { store, source } = setUp(withPlaceFiles(['nuts3']));
      await open(store, ['XX1', 'XX2', ...others(0, KEPT_PLACES - 2), 'XX1', 'new']);
      source.asked.length = 0;
      await open(store, ['XX1']);
      expect(source.asked).toEqual([]);
      await open(store, ['XX2']);
      expect(source.asked).toEqual([path('XX2')]);
    });

    it('leaves a view that holds a dropped file with its value', async () => {
      const { store, source } = setUp(withPlaceFiles(['nuts3']));
      const held = store.place('nuts3', 'XX1');
      const seen: (string | undefined)[] = [];
      held.subscribe((file) => seen.push(file?.id));
      await open(store, others(0, KEPT_PLACES));
      source.asked.length = 0;
      expect((await firstValueFrom(held))?.id).toBe('XX1');
      expect(seen).toEqual(['XX1']);
      expect(source.asked).toEqual([]);
    });

    it('shares one request, and never drops a place that is still loading', () => {
      const { store, source } = setUp(withPlaceFiles(['nuts3']), SlowPlaceSource);
      const seen: (string | undefined)[] = [];
      store.place('nuts3', 'XX1').subscribe((file) => seen.push(file?.id));
      for (const id of others(0, KEPT_PLACES + 5)) {
        store.place('nuts3', id).subscribe();
        source.answer(id);
      }
      store.place('nuts3', 'XX1').subscribe((file) => seen.push(file?.id));
      expect(source.asked.filter((p) => p === path('XX1'))).toHaveLength(1);
      source.answer('XX1');
      expect(seen).toEqual(['XX1', 'XX1']);
      store.place('nuts3', 'XX1').subscribe((file) => seen.push(file?.id));
      expect(seen).toHaveLength(3);
      expect(source.asked.filter((p) => p === path('XX1'))).toHaveLength(1);
    });
  });

  it('asks again after a failed request', async () => {
    const { store, source } = setUp(withPlaceFiles(['nuts3']), FailingOnceSource);
    await expect(firstValueFrom(store.place('nuts3', 'XX1'))).rejects.toThrow('offline');
    expect((await firstValueFrom(store.place('nuts3', 'XX1')))?.id).toBe('XX1');
    expect(source.asked).toHaveLength(2);
  });
});
