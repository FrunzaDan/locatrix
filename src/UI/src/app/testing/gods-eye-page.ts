import { ProviderToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { ChoroplethMapComponent } from '../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeComponent } from '../features/gods-eye/gods-eye.component';
import { Catalog } from '../interfaces/catalog';
import { GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { LocatrixDataSource } from '../core/data/data-source.service';
import { FakeDataSource, provideFakeData, testCatalog, testDataset } from './fake-data-source';

// God's Eye's page specs (components/gods-eye/*.spec.ts): the page opened at a link, and Testland with two levels.

/** Testland with a second boundary level: two municipalities in North, one in South. */
export function twoLevelCatalog(): Catalog {
  const base = testCatalog([
    testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
    testDataset({ id: 'xx-gdp', title: 'GDP by region' }),
    testDataset({
      id: 'xx-ratio',
      title: 'People per something',
      geoLevels: ['country', 'nuts3', 'lau'],
      indicators: [
        {
          ...testDataset().indicators[0],
          aggregation: 'none',
          formula: 'people ÷ something',
        },
      ],
    }),
  ]);
  const country = base.countries[0];
  return {
    ...base,
    countries: [
      {
        ...country,
        levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
        boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
      },
    ],
  };
}

export class TwoLevelDataSource extends FakeDataSource {
  constructor() {
    super(twoLevelCatalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX', codes: [] },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX', codes: [] },
        // prettier-ignore
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', codes: [], kind: 'town', urban: true, formerIds: ['XX__11'] },
        // prettier-ignore
        { id: 'XX_12', countryCode, name: 'Beta', level: 'lau', parentId: 'XX1', codes: [], kind: 'commune', urban: false },
        // prettier-ignore
        { id: 'XX_21', countryCode, name: 'Gamma', level: 'lau', parentId: 'XX2', codes: [], kind: 'commune', urban: false },
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: ObservationsArtifact['rows'] = [
      ['population', 'XX', '2024', 300],
      ['population', 'XX1', '2024', 100],
      ['population', 'XX2', '2024', 200],
      ['population', 'XX_11', '2024', 70],
      ['population', 'XX_12', '2024', 30],
      ['population', 'XX_21', '2024', 200],
    ];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      // xx-gdp is published by region only (see its geoLevels).
      rows: datasetId === 'xx-gdp' ? rows.filter((r) => !String(r[1]).includes('_')) : rows,
    });
  }
}

/** Opens God's Eye at `url` (with a data source other than the fake one, if given). */
export async function openGodsEye(
  url: string,
  dataSource?: LocatrixDataSource,
): Promise<{
  el: HTMLElement;
  router: Router;
  stable: () => Promise<void>;
  map: () => ChoroplethMapComponent;
  /** One change detection (it runs the effect that writes the URL), without waiting for the router. */
  detect: () => void;
  page: () => GodsEyeComponent;
  /** One of the page's feature-local services (its state), as the page's own injector gives it. */
  state: <T>(service: ProviderToken<T>) => T;
}> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      ...(dataSource ? [{ provide: LocatrixDataSource, useValue: dataSource }] : []),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  return {
    el: harness.routeNativeElement as HTMLElement,
    router: TestBed.inject(Router),
    stable: async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    },
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
    detect: () => harness.detectChanges(),
    page: () => harness.routeDebugElement!.componentInstance as GodsEyeComponent,
    state: (service) => harness.routeDebugElement!.injector.get(service),
  };
}
