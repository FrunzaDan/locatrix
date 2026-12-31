import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config.constants';
import { Catalog } from '../../interfaces/catalog';
import { CountryContentArtifact } from '../../interfaces/content';
import { LocatrixDataSource } from '../data/data-source.service';
import { Observable, Subject } from 'rxjs';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONFIG,
  TEST_CONTENT,
  testCatalog,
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

  it('reads the headline indicators from the content: KPIs, then rankings (ADR-0065)', async () => {
    $localize.locale = 'ro';
    const store = await loadedStore(testCatalog(), {
      kpis: [
        {
          ref: { datasetId: 'xx-population', indicatorId: 'population' },
          label: { en: 'Population', ro: 'Populație' },
          icon: 'group',
          lag: 10,
        },
      ],
    });
    expect(store.featured()?.kpis).toEqual([
      { datasetId: 'xx-population', indicatorId: 'population', label: 'Populație', lag: 10 },
    ]);
    expect(store.featured()?.rankings.map((r) => [r.datasetId, r.title, r.mode, r.lag])).toEqual([
      ['xx-income', 'Highest income', 'value', undefined],
      ['xx-population', 'Fastest population growth', 'growth', 10],
    ]);
  });

  it('features nothing where no content is published', async () => {
    const store = await loadedStore(testCatalog(), null);
    expect(store.featured()).toBeUndefined();
    expect(store.dashboard()).toEqual({ kpis: [], rankings: [] });
  });
});

/** A data source whose content arrives when the test says. */
class SlowContent extends FakeDataSource {
  readonly arrives = new Subject<CountryContentArtifact>();

  override content(): Observable<CountryContentArtifact> {
    return this.arrives;
  }
}

describe('CatalogStore: the catalog waits for its content (ADR-0065)', () => {
  it('gives a catalog that names content only once the content has arrived, so no default is picked before', async () => {
    const source = new SlowContent();
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: source },
      ],
    });
    const store = TestBed.inject(CatalogStore);
    TestBed.tick();
    await Promise.resolve();
    expect(store.catalog()).toBeUndefined();
    expect(store.isLoading()).toBe(true);

    source.arrives.next(TEST_CONTENT);
    TestBed.tick();
    await Promise.resolve();
    expect(store.catalog()).toBeDefined();
    expect(store.isLoading()).toBe(false);
    expect(store.featured()?.kpis.map((k) => k.label)).toEqual(['Population']);
  });

  it('gives a catalog that names no content at once', async () => {
    const catalog = testCatalog();
    const country = { ...catalog.countries[0], content: undefined };
    const source = new SlowContent({ ...catalog, countries: [country] });
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: source },
      ],
    });
    const store = TestBed.inject(CatalogStore);
    TestBed.tick();
    await Promise.resolve();
    expect(store.catalog()?.schemaVersion).toBe(5);
    expect(store.isLoading()).toBe(false);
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

describe('CatalogStore: an indicator by its reference', () => {
  it('finds each option, and nothing for an unknown one or none', async () => {
    const catalog = testCatalog();
    const other = { ...catalog.datasets[0], id: 'other' };
    const store = await loadedStore({ ...catalog, datasets: [...catalog.datasets, other] });
    const options = store.indicatorOptions();
    expect(options).toHaveLength(2);
    for (const option of options) {
      expect(store.indicatorOption({ ...option.ref })).toBe(option);
    }
    const { datasetId } = options[0].ref;
    expect(store.indicatorOption({ datasetId, indicatorId: 'none' })).toBeUndefined();
    expect(store.indicatorOption({ datasetId: 'none', indicatorId: 'none' })).toBeUndefined();
    expect(store.indicatorOption(null)).toBeUndefined();
    expect(store.indicatorOption(undefined)).toBeUndefined();
  });

  it('gives the first of two options with one key', async () => {
    const catalog = testCatalog();
    const [first, ...rest] = catalog.datasets;
    const twice = { ...first, indicators: [...first.indicators, { ...first.indicators[0] }] };
    const store = await loadedStore({ ...catalog, datasets: [twice, ...rest] });
    const option = store.indicatorOptions()[0];
    expect(store.indicatorOption(option.ref)).toBe(option);
  });
});
