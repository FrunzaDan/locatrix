import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config.constants';
import { Catalog } from '../../interfaces/catalog';
import { CountryContentArtifact } from '../../interfaces/content';
import { LocatrixDataSource } from '../data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONFIG,
  testCatalog,
  testDataset,
  withContent,
} from '../../testing/fake-data-source';
import { CatalogStore } from './catalog-store.service';

async function loadedStore(
  catalog: Catalog = testCatalog(),
  content: Partial<CountryContentArtifact> | null = { levelPlurals: {} },
): Promise<CatalogStore> {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: withContent(new FakeDataSource(catalog), content) },
    ],
  });
  const store = TestBed.inject(CatalogStore);
  TestBed.tick();
  await Promise.resolve();
  expect(store.catalog()).toBeDefined();
  return store;
}

describe('CatalogStore: words from the catalog (ADR-0029)', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  it('takes the plural from the catalog unless the country content sets one', async () => {
    expect((await loadedStore()).levelPlural('nuts3')).toBe('Regions');
    TestBed.resetTestingModule();
    const content = { levelPlurals: { nuts3: { en: 'Provinces', ro: 'Provincii' } } };
    expect((await loadedStore(testCatalog(), content)).levelPlural('nuts3')).toBe('Provinces');
    TestBed.resetTestingModule();
    // One build per language: the Romanian build reads the Romanian text.
    $localize.locale = 'ro';
    expect((await loadedStore(testCatalog(), content)).levelPlural('nuts3')).toBe('Provincii');
    $localize.locale = undefined;
    TestBed.resetTestingModule();
    expect((await loadedStore()).levelPlural('country')).toBe('Country');
  });

  it('counts places with the count forms of the build language', async () => {
    const store = await loadedStore();
    expect(store.levelCount('nuts3', 1)).toBe('1 region');
    expect(store.levelCount('nuts3', 1781)).toBe('1,781 regions');
    $localize.locale = 'ro';
    expect(store.levelCount('nuts3', 1)).toBe('1 regiune');
    expect(store.levelCount('nuts3', 3)).toBe('3 regiuni');
    expect(store.levelCount('nuts3', 42)).toBe('42 de regiuni');
    expect(store.levelCount('nuts3', 1781)).toBe('1.781 de regiuni');
  });

  it('counts with the English forms, then the plural, when the catalog has no forms for the language', async () => {
    const store = await loadedStore();
    $localize.locale = 'de';
    expect(store.levelCount('nuts3', 2)).toBe('2 regions');
    expect(store.levelCount('country', 2)).toBe('2 country');
    // Never a plural after 1 ("1 countries"), even without count forms.
    expect(store.levelCount('country', 1)).toBe('1 country');
  });

  it('names categories from the catalog, and by id when it does not', async () => {
    const store = await loadedStore();
    expect(store.categoryName('environment')).toBe('Environment');
    expect(store.categoryName('Demography')).toBe('Demography');
  });

  it('features the country content’s tiles and rankings on the dashboard', async () => {
    const store = await loadedStore(testCatalog(), {
      kpis: [
        {
          ref: { datasetId: 'xx-population', indicatorId: 'population' },
          label: { en: 'People', ro: 'Oameni' },
          icon: 'unknown_icon',
          lag: 5,
        },
      ],
      coverageLabels: { lau: { en: 'parishes (local units)' } },
    });
    expect(store.dashboard().kpis).toEqual([
      {
        ref: { datasetId: 'xx-population', indicatorId: 'population' },
        label: 'People',
        icon: 'show_chart',
        lag: 5,
      },
    ]);
    expect(store.dashboard().coverageLabels).toEqual({ lau: 'parishes (local units)' });
    expect(store.dashboard().rankings.map((r) => r.title)).toEqual([
      'Highest income',
      'Fastest population growth',
    ]);
  });

  it('features the catalog’s headline indicators where no content is published', async () => {
    const income = testDataset({ id: 'xx-income', category: 'economy' });
    const store = await loadedStore(testCatalog([testDataset(), income]), null);
    const dashboard = store.dashboard();
    expect(dashboard.kpis).toEqual([
      {
        ref: { datasetId: 'xx-population', indicatorId: 'population' },
        label: 'Population',
        icon: 'show_chart',
        lag: 10,
      },
    ]);
    expect(dashboard.rankings.map((r) => [r.title, r.mode, r.lag])).toEqual([
      ['Highest income', 'value', undefined],
      ['Fastest population growth', 'growth', 10],
    ]);
  });

  it('features nothing for a catalog without headline indicators and no content', async () => {
    const catalog = testCatalog();
    const country = { ...catalog.countries[0], featured: undefined };
    const store = await loadedStore({ ...catalog, countries: [country] }, null);
    expect(store.featured()).toBeUndefined();
    expect(store.dashboard()).toEqual({ kpis: [], rankings: [] });
  });
});

describe('CatalogStore: details on first need (ADR-0044)', () => {
  it('loads the details only after loadDetails() and finds an entry by id', async () => {
    TestBed.configureTestingModule({ providers: [...provideFakeData()] });
    const store = TestBed.inject(CatalogStore);
    TestBed.tick();
    await Promise.resolve();
    expect(store.detailsResource.status()).toBe('idle');
    expect(store.datasetDetails('xx-population')).toBeUndefined();

    store.loadDetails();
    TestBed.tick();
    await Promise.resolve();
    expect(store.datasetDetails('xx-population')).toEqual({
      id: 'xx-population',
      sourceUrls: [],
      notes: [],
      indicators: [{ id: 'population', description: 'Residents on 1 January.' }],
    });
    expect(store.overlayDetails('unknown')).toBeUndefined();
  });

  it("gives an indicator's description from the details only (ADR-0044, 2026-12-04 amendment)", async () => {
    TestBed.configureTestingModule({ providers: [...provideFakeData()] });
    const store = TestBed.inject(CatalogStore);
    expect(store.indicatorDescription('xx-population', 'population')).toBeUndefined();
    store.loadDetails();
    TestBed.tick();
    await Promise.resolve();
    expect(store.indicatorDescription('xx-population', 'population')).toBe(
      'Residents on 1 January.',
    );
    expect(store.indicatorDescription('xx-population', 'unknown')).toBeUndefined();
    expect(store.indicatorDescription('unknown', 'population')).toBeUndefined();
  });
});
