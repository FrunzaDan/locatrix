import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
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
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { CoverageGapDataSource, FlaggedDataSource } from '../../testing/flagged-data';
import { ChoroplethMapComponent, isTiled } from '../choropleth-map/choropleth-map.component';
import { ExploreComponent } from './explore.component';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { ProvincesAndParishes } from '../../testing/other-levels';

async function open(
  url: string,
  dataSource: LocatrixDataSource = new FlaggedDataSource(),
  providers: Provider[] = [],
) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: dataSource },
      ...providers,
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
    page: () => harness.routeDebugElement!.componentInstance as ExploreComponent,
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

describe('Explore with coverage gaps (ADR-0027)', () => {
  it('colours and ranks measured values only; flagged zeros are hatched, unranked and flagged', async () => {
    const { el, map } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new CoverageGapDataSource(),
    );
    const scale = map().scale();
    expect(scale.classes[0].from).toBe(1);
    expect(scale.classes.length).toBe(3);
    expect([...(scale.gap?.ids ?? [])].sort()).toEqual(['XX2', 'XX4']);
    expect(map().flagOf()!('XX2')).toBe('none recorded in the volunteer map');

    const rowOf = (name: string) =>
      [...el.querySelectorAll('lx-geo-value-table tbody tr')].find((tr) =>
        tr.textContent?.includes(name),
      )!;
    expect(rowOf('East').querySelector('td.mat-column-rank')?.textContent?.trim()).toBe('1');
    expect(rowOf('Centre').querySelector('td.mat-column-rank')?.textContent?.trim()).toBe('3');
    expect(rowOf('South').querySelector('td.mat-column-rank')?.textContent?.trim()).toBe('–');
    expect(rowOf('South').querySelector('lx-value-flag')?.textContent).toContain(
      'none recorded in the volunteer map',
    );
    expect(el.querySelector('lx-geo-value-table .gap-note')).not.toBeNull();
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
    const collection = JSON.parse(exported) as {
      metadata: { dataset: string };
      attribution: string;
      contents: { type: string; id: string }[];
      disclaimer: string;
      features: { properties: { value: number } }[];
    };
    expect(collection.features[0].properties.value).toBe(100);
    // Sources and licences travel with the file as top-level members (RFC 7946 foreign members).
    expect(collection.metadata.dataset).toBe('xx-population');
    expect(collection.attribution).toBe('Source: Test office');
    expect(collection.contents).toEqual([
      expect.objectContaining({ type: 'dataset', id: 'xx-population' }),
    ]);
    expect(collection.disclaimer).toContain('not affiliated with or endorsed');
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

  it('keeps an opening link as it is, and puts the indicator and level chosen in the URL', async () => {
    const { el, page, stable } = await open('/explore?dataset=nope&indicator=gone');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/explore?dataset=nope&indicator=gone');
    expect(notice(el)).not.toBeNull();
    page()['setIndicator']('xx-population/population');
    await stable();
    expect(router.url).toBe('/explore?dataset=xx-population&indicator=population&level=nuts3');
    expect(notice(el)).toBeNull();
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

describe('Explore level toggle', () => {
  it('says in words why a level is greyed out, not in a hover-only title', async () => {
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population&level=nuts3',
      new MunicipalitiesWithoutData(),
    );
    const group = el.querySelector<HTMLElement>('mat-button-toggle-group')!;
    const municipality = [...group.querySelectorAll<HTMLElement>('mat-button-toggle')].find((t) =>
      t.textContent?.includes('Municipality'),
    )!;
    expect(municipality.querySelector('button')!.disabled).toBe(true);
    expect(group.querySelector('[title]')).toBeNull();
    const hint = el.querySelector(`#${group.getAttribute('aria-describedby')}`);
    expect(hint?.textContent?.trim()).toBe('This dataset is published by region only.');
  });

  it('shows no hint when every level can be chosen', async () => {
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population&level=nuts3',
      new TiledMunicipalities(),
    );
    expect(
      el.querySelector('mat-button-toggle-group')?.getAttribute('aria-describedby'),
    ).toBeNull();
    expect(el.querySelector('.level-hint')).toBeNull();
  });
});

describe('Explore keyboard and table view', () => {
  it('selects a place the map asks for from the keyboard, and names places for screen readers', async () => {
    const { el, map, stable } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new FakeDataSource(),
    );
    expect(map().placeName()!('XX1')).toBe('North');
    map().placeRequested.emit('XX1');
    await stable();
    expect(map().selectedId()).toBe('XX1');
    expect(el.querySelector('lx-entity-panel h2')?.textContent).toContain('North');
  });

  it('says better or worse than the national value in the table, as the map’s colours do', async () => {
    const rated = testDataset({
      indicators: [{ ...testDataset().indicators[0], direction: 'higher-is-better' }],
    });
    const { el, map } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new FakeDataSource(testCatalog([rated])),
    );
    expect(map().direction()).toBe('higher-is-better');
    const table = el.querySelector<HTMLElement>('lx-geo-value-table')!;
    expect(table.querySelector('th.mat-column-verdict')?.textContent).toContain(
      'Compared with Testland',
    );
    const south = [...table.querySelectorAll('tr')].find((tr) =>
      tr.textContent?.includes('South'),
    )!;
    expect(south.querySelector('td.verdict')?.textContent?.trim()).toBe('Worse');
  });
});

describe('Explore level wording', () => {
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
  // Levels named and identified differently from Romania's: every level word must come from the catalog or config.
  const config = {
    provide: APP_CONFIG,
    useValue: {
      ...TEST_CONFIG,
      countryContent: { ...TEST_CONFIG.countryContent, levelPlurals: { nuts2: 'Provinces' } },
    },
  };
  const tabs = (el: HTMLElement) =>
    [...el.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());

  it('names the levels, tables and subtitle from the catalog and the configured plurals', async () => {
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new ProvincesAndParishes(),
      [config],
    );
    expect(el.querySelector('lx-page-header')?.textContent).toContain(
      'map it by province or, where the data exists, by parish (local).',
    );
    expect([...el.querySelectorAll('mat-button-toggle')].map((t) => t.textContent?.trim())).toEqual(
      ['Province', 'Parish (local)'],
    );
    expect(tabs(el)).toEqual(['Provinces', 'Parish (local) (select a province)']);
    expect(el.querySelector('lx-geo-value-table input')?.getAttribute('aria-label')).toBe(
      'Filter provinces by name',
    );
    expect(el.textContent).not.toMatch(/count(y|ies)|municipalit/i);
  });

  it('drills into the fine places of a selected coarse place, named by the fine level', async () => {
    const { el, stable } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new ProvincesAndParishes(),
      // The selected place's trend chart is never drawn here.
      [config, provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })],
    );
    const upland = [...el.querySelectorAll<HTMLButtonElement>('lx-geo-value-table button')].find(
      (b) => b.textContent?.trim() === 'Upland',
    )!;
    upland.click();
    await stable();
    expect(tabs(el)).toContain('Parish (local) in Upland');
  });

  it('uses the plural configured for the map level when mapping the fine level', async () => {
    const plurals = {
      provide: APP_CONFIG,
      useValue: {
        ...TEST_CONFIG,
        countryContent: { ...TEST_CONFIG.countryContent, levelPlurals: { lau: 'Parishes' } },
      },
    };
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau',
      new ProvincesAndParishes(),
      [plurals],
    );
    expect(tabs(el)).toEqual(['Parishes']);
    expect(el.querySelector('lx-geo-value-table')?.textContent).toContain('3 parishes');
  });
});
