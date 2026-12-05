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
import { map as mapTo } from 'rxjs';
import { ChoroplethMapComponent, isTiled } from '../choropleth-map/choropleth-map.component';
import { ExploreComponent } from './explore.component';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { AreasProvincesParishes, ProvincesAndParishes } from '../../testing/other-levels';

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
    // Classes span the measured values only (from 1): the flagged zeros are no class. A total is compared with
    // the average of the places (green above, yellow below).
    expect(Math.min(...scale.classes.map((c) => c.from))).toBe(1);
    expect(scale.reference?.sense).toBe('above');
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

describe('Explore indicator description (ADR-0044, 2026-12-04 amendment)', () => {
  it('shows the description from the details, loaded after the page has rendered', async () => {
    const source = new FakeDataSource();
    const details = vi.spyOn(source, 'catalogDetails');
    const { el, stable } = await open(
      '/explore?dataset=xx-population&indicator=population&level=nuts3',
      source,
    );
    await stable();
    expect(details).toHaveBeenCalledTimes(1);
    expect(el.querySelector('aside lx-indicator-description')?.textContent?.trim()).toBe(
      'Residents on 1 January.',
    );
  });
});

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

  it('rewrites a link it could not use to the view shown, keeping its notice until dismissed', async () => {
    const { el } = await open('/explore?dataset=nope&indicator=gone');
    expect(TestBed.inject(Router).url).toBe(
      '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2024',
    );
    expect(notice(el)?.textContent).toContain('“nope/gone” is not an indicator');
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
      // A rate (not a total) with a direction: compared with the national value.
      indicators: [
        { ...testDataset().indicators[0], direction: 'higher-is-better', aggregation: 'none' },
      ],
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

describe('Explore with a level above the drill-down pair (ADR-0035)', () => {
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
  const config = {
    provide: APP_CONFIG,
    useValue: {
      ...TEST_CONFIG,
      countryContent: {
        ...TEST_CONFIG.countryContent,
        levelPlurals: { nuts2: 'Areas', nuts3: 'Provinces' },
      },
    },
  };
  const tabs = (el: HTMLElement) =>
    [...el.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());
  const toggles = (el: HTMLElement) =>
    [...el.querySelectorAll('mat-button-toggle')].map((t) => ({
      name: t.textContent?.trim(),
      disabled: t.classList.contains('mat-button-toggle-disabled'),
    }));

  it('still opens a dataset by the pair’s coarse level and offers the level above only where it has data', async () => {
    const { el } = await open(
      '/explore?dataset=xx-population&indicator=population',
      new AreasProvincesParishes(),
      [config],
    );
    expect(tabs(el)).toEqual(['Provinces', 'Parish (local) (select a province)']);
    expect(toggles(el)).toEqual([
      { name: 'Area', disabled: true },
      { name: 'Province', disabled: false },
      { name: 'Parish (local)', disabled: false },
    ]);
    expect(el.querySelector('lx-page-header')?.textContent).toContain(
      'map it by province or, where the data exists, by area or by parish (local).',
    );
  });

  it('maps a dataset published only by the level above at that level, with no drill-down', async () => {
    const { el } = await open(
      '/explore?dataset=xx-area-income&indicator=income',
      new AreasProvincesParishes(),
      [config],
    );
    expect(tabs(el)).toEqual(['Areas']);
    const table = el.querySelector('lx-geo-value-table')?.textContent ?? '';
    expect(table).toContain('Eastern area');
    expect(table).toContain('Western area');
    expect(table).not.toMatch(/Upland|Lowland/);
    expect(toggles(el).map((t) => t.disabled)).toEqual([false, true, true]);
  });
});

/** The flagged test data, with North once published under another id (ADR-0023). */
class RenamedNorth extends FlaggedDataSource {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      mapTo((g) => ({
        ...g,
        entities: g.entities.map((e) => (e.id === 'XX1' ? { ...e, formerIds: ['XX01'] } : e)),
      })),
    );
  }
}

describe('Explore link: period and place', () => {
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
  // The selected place's trend chart is never drawn here.
  const charts = [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })];
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');
  const url = () => TestBed.inject(Router).url;
  const full = '/explore?dataset=xx-population&indicator=population&level=nuts3';

  it('writes the whole view into the URL once its data has loaded', async () => {
    await open('/explore');
    expect(url()).toBe(`${full}&period=2024`);
  });

  it('reopens the period and the selected place of a link exactly, without a notice', async () => {
    const { el, map, page } = await open(
      `${full}&period=2023&place=XX1`,
      new FlaggedDataSource(),
      charts,
    );
    expect(page()['selectedPeriod']()).toBe('2023');
    expect(map().selectedId()).toBe('XX1');
    expect(map().values().get('XX1')).toBe(90);
    expect(el.querySelector('lx-entity-panel h2')?.textContent).toContain('North');
    expect(notice(el)).toBeNull();
    expect(url()).toBe(`${full}&period=2023&place=XX1`);
  });

  it('opens a place by a former id and rewrites the link to its current id', async () => {
    const { el, map } = await open(`${full}&period=2024&place=XX01`, new RenamedNorth(), charts);
    expect(map().selectedId()).toBe('XX1');
    expect(notice(el)).toBeNull();
    expect(url()).toBe(`${full}&period=2024&place=XX1`);
  });

  it('says which period and place could not be used, and what is shown instead', async () => {
    const { el, map } = await open(`${full}&period=1999&place=XX9`);
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('Population has no values for “1999”; showing 2024.');
    expect(text).toContain('“XX9” is not a place on this map.');
    expect(map().selectedId()).toBeNull();
    expect(url()).toBe(`${full}&period=2024`);
  });

  it('names a place of another level than the map shows', async () => {
    const { el, map } = await open(`${full}&place=XX_11`, new TiledMunicipalities());
    expect(notice(el)?.textContent).toContain(
      'Alpha is not on the map by region; no place is selected.',
    );
    expect(map().selectedId()).toBeNull();
  });

  it('opens a place of the fine level on the fine map and frames it', async () => {
    const source = new TiledMunicipalities();
    const { map } = await open(
      '/explore?dataset=xx-population&indicator=population&level=lau&place=XX_21',
      source,
      charts,
    );
    expect(map().selectedId()).toBe('XX_21');
    // Framed with its published bounds, as when it is picked in the table.
    expect(source.requested).toContain('bounds-lau');
  });

  it('puts the period and the place chosen in the URL, and takes the place out when it is cleared', async () => {
    const { page, stable } = await open('/explore');
    page()['selectedPeriod'].set('2023');
    page()['selectEntity']('XX2');
    await stable();
    expect(url()).toBe(`${full}&period=2023&place=XX2`);
    page()['selectEntity']('XX2');
    await stable();
    expect(url()).toBe(`${full}&period=2023`);
  });

  it('keeps the period shown when another indicator has it, and puts the indicator in the URL', async () => {
    const { page, stable } = await open(`${full}&period=2023`);
    page()['setIndicator']('xx-households/population');
    await stable();
    expect(url()).toBe(
      '/explore?dataset=xx-households&indicator=population&level=nuts3&period=2023',
    );
    expect(page()['selectedPeriod']()).toBe('2023');
  });
});

describe('Explore link: category and drill-down tab', () => {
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
  const charts = [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })];
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');
  const url = () => TestBed.inject(Router).url;
  const full = '/explore?dataset=xx-population&indicator=population';
  const tabs = (el: HTMLElement) =>
    [...el.querySelectorAll('[role="tab"]')].map((t) => ({
      text: t.textContent?.trim(),
      selected: t.getAttribute('aria-selected') === 'true',
    }));

  it('reopens the category of a link and writes the one chosen, leaving "all" out', async () => {
    const { page, stable } = await open(`${full}&category=Demography`);
    expect(page()['categoryShown']()).toBe('Demography');
    expect(url()).toContain('category=Demography');
    expect(notice(document.body)).toBeNull();
    page()['setCategory'](null);
    await stable();
    expect(url()).not.toContain('category');
  });

  it('says a category that is not in the catalog could not be used, and shows all of them', async () => {
    const { el, page } = await open(`${full}&category=nope`);
    expect(notice(el)?.textContent).toContain('“nope” is not a category; showing all categories.');
    expect(page()['categoryShown']()).toBeNull();
    expect(url()).not.toContain('category');
  });

  it('puts the drill-down tab in the link and reopens it with its place', async () => {
    const config = {
      provide: APP_CONFIG,
      useValue: TEST_CONFIG,
    };
    const { el, page, stable } = await open(full, new ProvincesAndParishes(), [config, ...charts]);
    page()['selectEntity']('P1');
    await stable();
    expect(url()).not.toContain('tab=');
    page()['tabShown'].set('uat');
    await stable();
    expect(url()).toContain('place=P1');
    expect(url()).toContain('tab=uat');
    page()['selectEntity']('P1');
    await stable();
    expect(url()).not.toContain('tab=');
    expect(tabs(el)[0].selected).toBe(true);
  });

  it('opens the drill-down tab a link names, and says a bad tab is not used', async () => {
    const providers = [{ provide: APP_CONFIG, useValue: TEST_CONFIG }, ...charts];
    const first = await open(
      `${full}&level=nuts2&place=P1&tab=uat`,
      new ProvincesAndParishes(),
      providers,
    );
    expect(first.page()['tabShown']()).toBe('uat');
    expect(tabs(first.el)[1].selected).toBe(true);
    expect(notice(first.el)).toBeNull();
    expect(url()).toContain('tab=uat');
  });

  it('falls back to the ranking for a tab it does not know, or one without a place, with a notice', async () => {
    const bad = await open(`${full}&tab=nonsense`);
    expect(notice(bad.el)?.textContent).toContain('“nonsense” is not a tab; showing the ranking.');
    expect(url()).not.toContain('tab=');
  });
});
