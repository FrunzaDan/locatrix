import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { map, Observable } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData, testDataset } from '../../testing/fake-data-source';
import { PerYearDataSource } from '../../testing/per-year-data';
import { buildPlaceFile } from '../../testing/place-file-builder';
import { ExploreComponent } from './explore.component';

/** The per-year dataset with place files (ADR-0037) for the given levels; it counts the files asked for. */
class PlaceFileDataSource extends PerYearDataSource {
  readonly placeRequests: string[] = [];

  constructor(private readonly levels: readonly GeoLevel[]) {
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
        }),
      ),
    );
  }
}

async function trend(source: LocatrixDataSource) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(
    '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2023&place=XX1',
    ExploreComponent,
  );
  for (let i = 0; i < 3; i++) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  const page = harness.routeDebugElement!.componentInstance as ExploreComponent;
  return page['selectedDetail']()?.series.map((s) => ({
    id: s.id,
    points: s.points.map((p) => [p.period, p.value]),
  }));
}

describe('Explore trend from place files', () => {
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

  const NORTH = [
    {
      id: 'XX1',
      points: [
        ['2022', 90],
        ['2023', 95],
      ],
    },
  ];

  it('draws the selected place’s trend from its file, loading only the year on the map', async () => {
    const source = new PlaceFileDataSource(['country', 'nuts3']);
    expect(await trend(source)).toEqual(NORTH);
    expect(source.placeRequests.sort()).toEqual(['XX', 'XX1']);
    expect([...new Set(source.fetchedYears)]).toEqual(['2023']);
  });

  it('reads every year as before when the country has no place file', async () => {
    const source = new PlaceFileDataSource(['nuts3']);
    expect(await trend(source)).toEqual(NORTH);
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2022', '2023', '2024']);
  });

  it('reads every year as before without place files', async () => {
    const source = new PerYearDataSource();
    expect(await trend(source)).toEqual(NORTH);
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2022', '2023', '2024']);
  });
});
