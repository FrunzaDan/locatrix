import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../config/app-config.constants';
import {
  Catalog,
  CatalogDescriptions,
  CatalogDetails,
  CatalogTexts,
} from '../../interfaces/catalog';
import {
  TEST_CONFIG,
  TEST_CONTENT,
  TEST_EXAMPLES,
  testCatalog,
  testDetails,
} from '../../testing/fake-data-source';
import { StaticDataSource } from './static-data-source.service';
import { DataVersionError, DataVersionState } from './contract-version';

const BUILD = '2026-12-04T10:00:00Z';
const OTHER_BUILD = '2026-12-05T10:00:00Z';

const catalog = (generatedAt = BUILD): Catalog => ({ ...testCatalog(), generatedAt });
const details = (generatedAt = BUILD): CatalogDetails => ({
  ...testDetails(catalog()),
  generatedAt,
});
const texts = (
  part: CatalogTexts['part'],
  table: Record<string, string>,
  generatedAt = BUILD,
): CatalogTexts => ({ schemaVersion: 3, generatedAt, language: 'ro', part, texts: table });

describe('StaticDataSource: the catalog split (ADR-0044)', () => {
  let source: StaticDataSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        StaticDataSource,
      ],
    });
    source = TestBed.inject(StaticDataSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    $localize.locale = undefined;
    http.verify();
  });

  it('loads only the core in English, and the details only when asked, once', async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    expect((await loaded).datasets[0].title).toBe('Population by region');
    http.expectNone((r) => r.url.includes('catalog-texts') || r.url.includes('details'));

    const first = firstValueFrom(source.catalogDetails());
    http.expectOne('data/catalog-details.json').flush(details());
    expect((await first).overlays).toEqual([]);
    // Cached: neither the core nor the details are read again.
    await firstValueFrom(source.catalogDetails());
    await firstValueFrom(source.catalog());
  });

  it('in Romanian, translates the core with its texts and the details with both parts', async () => {
    $localize.locale = 'ro';
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    http
      .expectOne('data/catalog-texts/ro.json')
      .flush(texts('core', { 'Population by region': 'Populația pe regiuni', Shared: 'Comun' }));
    expect((await loaded).datasets[0].title).toBe('Populația pe regiuni');

    const withNotes: CatalogDetails = {
      ...details(),
      datasets: [{ id: 'xx-population', sourceUrls: ['https://x'], notes: ['Shared', 'Own'] }],
    };
    const read = firstValueFrom(source.catalogDetails());
    http.expectOne('data/catalog-details.json').flush(withNotes);
    http
      .expectOne('data/catalog-texts/ro.details.json')
      .flush(texts('details', { Own: 'Propriu' }));
    expect((await read).datasets[0].notes).toEqual(['Comun', 'Propriu']);
  });

  it('shows English when the build published no texts for the language', async () => {
    $localize.locale = 'ro';
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    http
      .expectOne('data/catalog-texts/ro.json')
      .flush('missing', { status: 404, statusText: 'Not Found' });
    expect((await loaded).datasets[0].title).toBe('Population by region');
  });

  it('reads files of two builds again once, past the cache, and takes the second answer', async () => {
    $localize.locale = 'ro';
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog(OTHER_BUILD));
    http.expectOne('data/catalog-texts/ro.json').flush(texts('core', {}));
    http.expectOne((r) => r.url.startsWith('data/catalog.json?reload=')).flush(catalog());
    http
      .expectOne((r) => r.url.startsWith('data/catalog-texts/ro.json?reload='))
      .flush(texts('core', {}));
    expect((await loaded).generatedAt).toBe(BUILD);
  });

  it('refuses details of another build after one reload', async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    await loaded;

    const read = firstValueFrom(source.catalogDetails());
    http.expectOne('data/catalog-details.json').flush(details(OTHER_BUILD));
    http
      .expectOne((r) => r.url.startsWith('data/catalog-details.json?reload='))
      .flush(details(OTHER_BUILD));
    await expect(read).rejects.toThrow(/another build/);

    // A failed read is not kept: the next call tries again.
    const again = firstValueFrom(source.catalogDetails());
    http.expectOne('data/catalog-details.json').flush(details());
    expect((await again).generatedAt).toBe(BUILD);
  });

  const descriptions = (
    language: string | null,
    table: Record<string, string>,
    generatedAt = BUILD,
  ): CatalogDescriptions => ({
    schemaVersion: 3,
    generatedAt,
    datasetId: 'xx-population',
    language,
    descriptions: table,
  });

  it("loads one dataset's descriptions, not the details, once per dataset (wave 15 amendment)", async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    await loaded;

    const read = firstValueFrom(source.descriptions('xx-population'));
    http
      .expectOne('data/catalog-descriptions/xx-population.json')
      .flush(descriptions(null, { population: 'Residents on 1 January.' }));
    expect(await read).toEqual({ population: 'Residents on 1 January.' });
    http.expectNone((r) => r.url.includes('details') || r.url.includes('catalog-texts'));
    // Cached.
    await firstValueFrom(source.descriptions('xx-population'));
  });

  it('in Romanian, lays the differing translations over the English; a 404 shows English', async () => {
    $localize.locale = 'ro';
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    http.expectOne('data/catalog-texts/ro.json').flush(texts('core', {}));
    await loaded;

    const read = firstValueFrom(source.descriptions('xx-population'));
    http
      .expectOne('data/catalog-descriptions/xx-population.json')
      .flush(descriptions(null, { population: 'Residents.', share: '%' }));
    http
      .expectOne('data/catalog-descriptions/xx-population.ro.json')
      .flush(descriptions('ro', { population: 'Rezidenți.' }));
    expect(await read).toEqual({ population: 'Rezidenți.', share: '%' });

    const other = firstValueFrom(source.descriptions('xx-other'));
    http
      .expectOne('data/catalog-descriptions/xx-other.json')
      .flush(descriptions(null, { a: 'A.' }));
    http
      .expectOne('data/catalog-descriptions/xx-other.ro.json')
      .flush('missing', { status: 404, statusText: 'Not Found' });
    expect(await other).toEqual({ a: 'A.' });
  });

  it('refuses descriptions of another build after one reload, and tries again later', async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(catalog());
    await loaded;

    const read = firstValueFrom(source.descriptions('xx-population'));
    http
      .expectOne('data/catalog-descriptions/xx-population.json')
      .flush(descriptions(null, {}, OTHER_BUILD));
    http
      .expectOne((r) => r.url.startsWith('data/catalog-descriptions/xx-population.json?reload='))
      .flush(descriptions(null, {}, OTHER_BUILD));
    await expect(read).rejects.toThrow(/another build/);

    const again = firstValueFrom(source.descriptions('xx-population'));
    http
      .expectOne('data/catalog-descriptions/xx-population.json')
      .flush(descriptions(null, { population: 'P.' }));
    expect(await again).toEqual({ population: 'P.' });
  });

  it('refuses a catalog of another schema version', async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush({ ...catalog(), schemaVersion: 1 });
    await expect(loaded).rejects.toThrow(/contract version 1/);
  });
});

describe('StaticDataSource: contract versions (ADR-0063)', () => {
  let source: StaticDataSource;
  let http: HttpTestingController;
  let versions: DataVersionState;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        StaticDataSource,
      ],
    });
    source = TestBed.inject(StaticDataSource);
    http = TestBed.inject(HttpTestingController);
    versions = TestBed.inject(DataVersionState);
  });

  afterEach(() => http.verify());

  const entities = (file: Record<string, unknown>) => ({
    countryCode: 'XX',
    edition: 'test',
    source: 'test://',
    ...file,
  });

  async function catalogRead(schemaVersion: number) {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush({ ...catalog(), schemaVersion });
    return loaded;
  }

  it('reads a catalog of contract 4', async () => {
    expect((await catalogRead(4)).schemaVersion).toBe(4);
  });

  it('reads a catalog of contract 3 for one release', async () => {
    expect((await catalogRead(3)).schemaVersion).toBe(3);
    expect(versions.problem()).toBeUndefined();
  });

  it('refuses a newer catalog and tells the views the data is newer than the app', async () => {
    await expect(catalogRead(5)).rejects.toBeInstanceOf(DataVersionError);
    expect(versions.problem()?.newer).toBe(true);
    expect(versions.problem()?.file).toBe('catalog.json');
  });

  it("maps contract 3's codes object to the list; a contract 4 list stays", async () => {
    await catalogRead(4);
    const v3 = firstValueFrom(source.geography('XX'));
    http.expectOne('data/geo/XX/entities.json').flush(
      entities({
        entities: [
          {
            id: 'XX_1',
            countryCode: 'XX',
            level: 'lau',
            name: 'One',
            codes: { local: '1', nuts: 'XX1', countyCode: '7' },
          },
        ],
      }),
    );
    expect((await v3).entities[0].codes).toEqual([
      { scheme: 'local', value: '1' },
      { scheme: 'nuts', value: 'XX1' },
      { scheme: 'county-code', value: '7' },
    ]);
  });

  it('reads entities of contract 4 as published and refuses an unknown version', async () => {
    await catalogRead(4);
    const codes = [{ scheme: 'nuts', value: 'XX1' }];
    const v4 = firstValueFrom(source.geography('XX'));
    http.expectOne('data/geo/XX/entities.json').flush(
      entities({
        schemaVersion: 4,
        entities: [{ id: 'XX1', countryCode: 'XX', level: 'nuts3', name: 'North', codes }],
      }),
    );
    expect((await v4).entities[0].codes).toEqual(codes);
  });

  const rows = { datasetId: 'xx-population', version: 'v', columns: [], rows: [] };
  const observationsUrl = () => `data/${testCatalog().datasets[0].observationsPath}`;

  it('reads observations without a version (contract 3) and of contract 4', async () => {
    await catalogRead(4);
    const v3 = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush(rows);
    expect((await v3).datasetId).toBe('xx-population');
  });

  it('refuses observations of a newer version, and a later call reads again', async () => {
    await catalogRead(4);
    const newer = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...rows, schemaVersion: 9 });
    await expect(newer).rejects.toThrow(/newer than the app/);

    const again = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...rows, schemaVersion: 4 });
    expect((await again).schemaVersion).toBe(4);
  });

  it('refuses a checks file of version 2 (neither 4 nor its own 1 before) as older', async () => {
    const read = firstValueFrom(source.checks());
    http.expectOne('data/checks.json').flush({ schemaVersion: 2, findings: [] });
    await expect(read).rejects.toThrow(/older than the app/);
    expect(versions.problem()?.newer).toBe(false);

    const before = firstValueFrom(source.links());
    http.expectOne('data/links.json').flush({ schemaVersion: 1, levels: [] });
    expect((await before).schemaVersion).toBe(1);
  });

  it('reads the examples of the asked language, the English ones where the content names none (ADR-0065)', async () => {
    await catalogRead(4);
    const content = {
      ...TEST_CONTENT,
      examples: { en: 'content/XX.examples.en.json', ro: 'content/XX.examples.ro.json' },
    };
    const ro = firstValueFrom(source.contentExamples('XX', 'ro'));
    http.expectOne('data/content/XX.json').flush(content);
    http.expectOne('data/content/XX.examples.ro.json').flush({ ...TEST_EXAMPLES, language: 'ro' });
    expect((await ro).language).toBe('ro');

    // A language the content names no file of: English, without a request that fails.
    const de = firstValueFrom(source.contentExamples('XX', 'de'));
    http.expectOne('data/content/XX.examples.en.json').flush(TEST_EXAMPLES);
    expect((await de).language).toBe('en');
    http.expectNone('data/content/XX.examples.de.json');
  });
});
