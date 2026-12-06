import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { map, Observable, throwError } from 'rxjs';
import { Catalog } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { provideFakeData, testDataset } from '../../../testing/fake-data-source';
import { PerYearDataSource } from '../../../testing/per-year-data';
import { buildPlaceFile } from '../../../testing/place-file-builder';
import { ComparePanelComponent } from './compare-panel.component';

/** The per-year dataset with place files (ADR-0037) for the given levels; it counts the files asked for. */
class PlaceFileDataSource extends PerYearDataSource {
  readonly placeRequests: string[] = [];

  constructor(
    private readonly levels: readonly GeoLevel[],
    private readonly version?: string,
  ) {
    super();
  }

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          places: { path: 'places/XX', levels: this.levels },
        })),
      })),
    );
  }

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.placeRequests.push(placeId);
    if (!this.levels.includes(level)) {
      return throwError(() => new Error(`no file for ${placeId}`));
    }
    const dataset = testDataset({ periods: ['2022', '2023', '2024'] });
    return new PerYearDataSource().observations(dataset.id).pipe(
      map((observations) =>
        buildPlaceFile({
          placeId,
          level,
          countryId: countryCode,
          peerIds: new Set(level === 'country' ? ['XX'] : ['XX1', 'XX2']),
          datasets: [dataset],
          observations: new Map([[dataset.id, observations]]),
          versions: this.version ? { [dataset.id]: this.version } : undefined,
        }),
      ),
    );
  }
}

async function compare(source: LocatrixDataSource, ...more: string[]): Promise<string[][]> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
    ],
  });
  const fixture = TestBed.createComponent(ComparePanelComponent);
  fixture.componentRef.setInput('indicator', 'xx-population/population');
  for (const places of ['XX1,XX', ...more]) {
    fixture.componentRef.setInput('places', places);
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map((r) =>
    [...r.querySelectorAll('th, td')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim() ?? ''),
  );
}

const TABLE = [
  ['2024', '–', '300 people'],
  ['2023', '95 people', '290 people'],
  ['2022', '90 people', '280 people'],
];

describe('ComparePanelComponent with place files', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('reads the places’ files instead of every year of a dataset published per year', async () => {
    const source = new PlaceFileDataSource(['country', 'nuts3']);
    expect(await compare(source)).toEqual(TABLE);
    expect(source.placeRequests.sort()).toEqual(['XX', 'XX1']);
    expect(source.fetchedYears).toEqual([]);
  });

  it('reads only the file of a place added to the comparison', async () => {
    const source = new PlaceFileDataSource(['country', 'nuts3']);
    const table = await compare(source, 'XX1,XX,XX2');
    expect(table[0]).toEqual(['2024', '–', '300 people', '200 people']);
    expect(source.placeRequests.filter((id) => id === 'XX2')).toEqual(['XX2']);
    expect(source.fetchedYears).toEqual([]);
  });

  it('reads every year as before when a compared place has no file', async () => {
    const source = new PlaceFileDataSource(['nuts3']);
    expect(await compare(source)).toEqual(TABLE);
    expect(source.fetchedYears.sort()).toEqual(['2022', '2023', '2024']);
  });

  it('reads every year as before when the files hold another version of the dataset', async () => {
    const source = new PlaceFileDataSource(['country', 'nuts3'], '20250101-older000');
    expect(await compare(source)).toEqual(TABLE);
    expect(source.fetchedYears.sort()).toEqual(['2022', '2023', '2024']);
  });

  it('reads every year as before without place files', async () => {
    const source = new PerYearDataSource();
    expect(await compare(source)).toEqual(TABLE);
    expect(source.fetchedYears.sort()).toEqual(['2022', '2023', '2024']);
  });
});
