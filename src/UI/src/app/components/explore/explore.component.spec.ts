import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { FlaggedDataSource } from '../../testing/flagged-data';
import { ChoroplethMapComponent, isTiled } from '../choropleth-map/choropleth-map.component';
import { ExploreComponent } from './explore.component';

async function open(url: string, dataSource: LocatrixDataSource = new FlaggedDataSource()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: dataSource },
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, ExploreComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  return {
    el: harness.routeNativeElement as HTMLElement,
    stable: async () => {
      harness.detectChanges();
      await harness.fixture.whenStable();
    },
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
  };
}

describe('Explore with source flags', () => {
  it('shows each flag in words in the ranking table, with a legend', async () => {
    const { el } = await open('/explore?dataset=xx-population&indicator=population');
    const table = el.querySelector<HTMLElement>('lx-geo-value-table')!;
    const north = [...table.querySelectorAll('tr')].find((tr) =>
      tr.textContent?.includes('North'),
    )!;
    expect(north.querySelector('lx-value-flag')?.textContent).toContain('provisional');
    expect(table.querySelector('.flag-legend')?.textContent).toContain(
      'p = provisional; x = not described by the source',
    );
  });

  it('flags the national value and gives the map each place’s flag', async () => {
    const { el, map } = await open('/explore?dataset=xx-population&indicator=population');
    expect(el.querySelector('.national lx-value-flag')?.textContent).toContain('estimated');
    expect(map().flagOf()!('XX1')).toBe('provisional');
    expect(map().flagOf()!('XX')).toBe('estimated');
  });
});

/** Testland with municipalities published as GeoJSON and as vector tiles (ADR-0016 amendment). */
class TiledMunicipalities extends FakeDataSource {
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX', codes: {} },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX', codes: {} },
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', codes: {} },
        { id: 'XX_21', countryCode, name: 'Gamma', level: 'lau', parentId: 'XX2', codes: {} },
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

describe('Explore by municipality from vector tiles', () => {
  it('draws municipalities from the tiles with county borders on top, without their GeoJSON', async () => {
    const source = new TiledMunicipalities();
    const { map } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau',
      source,
    );

    expect(map().boundaries()).toEqual({
      url: new URL('data/geo/XX/boundaries-lau.pmtiles', document.baseURI).href,
      layer: 'lau',
      ids: ['XX_11', 'XX_21'],
    });
    expect(map().values().get('XX_21')).toBe(200);
    expect(isTiled(map().overlay()!.boundaries)).toBe(false);
    expect(source.requested).toEqual(['boundaries-nuts3']);
  });

  it('frames a municipality picked in the table with its published bounds', async () => {
    const source = new TiledMunicipalities();
    const { el, map } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau',
      source,
    );
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    const gamma = [...el.querySelectorAll<HTMLElement>('lx-geo-value-table tr')].find((tr) =>
      tr.textContent?.includes('Gamma'),
    )!;
    gamma.click();

    expect(fit).toHaveBeenCalledWith([0.2, 0.1, 0.4, 0.3], 48, 11);
    expect(source.requested).toEqual(['boundaries-nuts3', 'bounds-lau']);
  });

  it('downloads the GeoJSON only when it is exported, with each place’s value', async () => {
    const source = new TiledMunicipalities();
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau',
      source,
    );
    let exported = '';
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      void (blob as Blob).text().then((text) => (exported = text));
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const button = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('GeoJSON'),
    )!;
    expect(button.disabled).toBe(false);
    button.click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(source.requested).toEqual(['boundaries-nuts3', 'boundaries-lau']);
    const collection = JSON.parse(exported) as { features: { properties: { value: number } }[] };
    expect(collection.features[0].properties.value).toBe(100);
  });
});

/** Testland with a municipality level that the test dataset has no values for. */
class MunicipalitiesWithoutData extends FakeDataSource {
  constructor() {
    const base = testCatalog([testDataset()]);
    const country = base.countries[0];
    super({
      ...base,
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
          boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
        },
      ],
    });
  }
}

describe('Explore link notices', () => {
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');

  it('shows no notice for a link it can use', async () => {
    const { el } = await open('/explore?dataset=xx-population&indicator=population&level=nuts3');
    expect(notice(el)).toBeNull();
  });

  it('says which parts of the link were not used and what is shown instead', async () => {
    const { el } = await open('/explore?dataset=nope&indicator=gone&level=street');
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('Parts of this link could not be used.');
    expect(text).toContain(
      '“nope/gone” is not an indicator that can be mapped here; showing Population.',
    );
    expect(text).toContain('“street” is not a map level; showing Region.');
  });

  it('reports a dataset without an indicator', async () => {
    const { el } = await open('/explore?dataset=xx-population');
    expect(notice(el)?.textContent).toContain(
      'The link names the dataset “xx-population” but no indicator; showing Population.',
    );
  });

  it('reports a municipality level the indicator has no values for, and hides on dismiss', async () => {
    const { el, stable } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau',
      new MunicipalitiesWithoutData(),
    );
    expect(notice(el)?.textContent).toContain(
      'Population has no values by municipality; showing Region.',
    );
    el.querySelector<HTMLButtonElement>('lx-link-notice button[aria-label="Dismiss"]')!.click();
    await stable();
    expect(notice(el)).toBeNull();
  });
});
