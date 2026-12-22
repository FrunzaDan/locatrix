import { provideHttpClient } from '@angular/common/http';
import {
  TEST_TRANSIT_FEED,
  TEST_TRANSIT_FILE,
  TEST_TRANSIT_HEAD,
} from '../../testing/test-transit';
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
import { placeCatalog, testPlaceContents, testPlaceFile } from '../../testing/place-fixture';
import { wholePlace } from './place-parts';
import {
  CONTRACT_VERSION,
  DataVersionError,
  DataVersionState,
  PREVIOUS_VERSION,
} from './contract-version';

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
): CatalogTexts => ({
  schemaVersion: CONTRACT_VERSION,
  generatedAt,
  language: 'ro',
  part,
  texts: table,
});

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

  it('names the country in its geography as the catalog does, in Romanian too', async () => {
    $localize.locale = 'ro';
    const read = firstValueFrom(source.geography('XX'));
    http.expectOne('data/catalog.json').flush(catalog());
    const { name } = catalog().countries[0];
    http.expectOne('data/catalog-texts/ro.json').flush(texts('core', { [name]: 'Țara de test' }));
    const place = { countryCode: 'XX', level: 'nuts3', name: 'North' };
    http.expectOne(catalog().countries[0].entitiesPath.replace(/^/, 'data/')).flush({
      schemaVersion: CONTRACT_VERSION,
      countryCode: 'XX',
      edition: 'test',
      source: 'test',
      entities: [
        { ...place, id: 'XX', level: 'country', name },
        { ...place, id: 'XX1' },
      ],
    });
    expect((await read).entities.map((e) => e.name)).toEqual(['Țara de test', 'North']);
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
    schemaVersion: CONTRACT_VERSION,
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

  it('reads a catalog of the contract before for one release', async () => {
    expect((await catalogRead(PREVIOUS_VERSION)).schemaVersion).toBe(PREVIOUS_VERSION);
    expect(versions.problem()).toBeUndefined();
  });

  it('refuses a newer catalog and tells the views the data is newer than the app', async () => {
    await expect(catalogRead(CONTRACT_VERSION + 1)).rejects.toBeInstanceOf(DataVersionError);
    expect(versions.problem()?.newer).toBe(true);
    expect(versions.problem()?.file).toBe('catalog.json');
  });

  it('reads entities as published and refuses a file without a version', async () => {
    await catalogRead(CONTRACT_VERSION);
    const places = [{ id: 'XX1', countryCode: 'XX', level: 'nuts3', name: 'North' }];
    const file = entities({ entities: places });
    const refused = firstValueFrom(source.geography('XX'));
    http.expectOne('data/geo/XX/entities.json').flush(file);
    await expect(refused).rejects.toThrow(/older than the app/);

    const read = firstValueFrom(source.geography('XX'));
    http.expectOne('data/geo/XX/entities.json').flush({ ...file, schemaVersion: CONTRACT_VERSION });
    expect((await read).entities).toEqual(places);
  });

  const series = {
    datasetId: 'xx-population',
    version: 'v',
    indicators: ['population'],
    places: ['XX1', 'XX2'],
    periods: ['2024'],
    series: [{ indicator: 0, period: 0, values: [100, null] }],
  };
  const rows = {
    datasetId: 'xx-population',
    version: 'v',
    columns: ['indicator', 'geo', 'period', 'value'],
    rows: [['population', 'XX1', '2024', 100]],
  };
  const observationsUrl = () => `data/${testCatalog().datasets[0].observationsPath}`;

  it('reads observations of the contract before', async () => {
    await catalogRead(CONTRACT_VERSION);
    const before = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...rows, schemaVersion: PREVIOUS_VERSION });
    expect(await before).toMatchObject({ datasetId: 'xx-population', rows: rows.rows });
  });

  it('reads observations published as series, and refuses a broken file each time it is asked', async () => {
    await catalogRead(CONTRACT_VERSION);
    const broken = firstValueFrom(source.observations('xx-population'));
    http.expectOne(observationsUrl()).flush({
      ...series,
      places: ['XX1'],
      schemaVersion: CONTRACT_VERSION,
    });
    await expect(broken).rejects.toThrow(/observations\.json.*not as many values as places/);

    const read = firstValueFrom(source.observations('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...series, schemaVersion: CONTRACT_VERSION });
    expect(await read).toMatchObject({ columns: rows.columns, rows: rows.rows });
  });

  it('reads a yearly file as series or as rows and joins them under the manifest', async () => {
    await catalogRead(CONTRACT_VERSION);
    const { datasetId, version, columns } = rows;
    const { indicators, places } = series;
    const part = (year: string) => ({
      year,
      path: `datasets/xx-population/years/${year}.json`,
      observationCount: 1,
      hash: `hash${year}`,
    });
    const read = firstValueFrom(source.observations('xx-population'));
    http.expectOne(observationsUrl()).flush({
      schemaVersion: CONTRACT_VERSION,
      datasetId,
      version,
      columns,
      parts: [part('2023'), part('2024')],
      coverage: {},
      earlier: {},
    });
    http.expectOne('data/datasets/xx-population/years/2023.json?v=hash2023').flush({
      schemaVersion: PREVIOUS_VERSION,
      datasetId,
      year: '2023',
      columns,
      rows: [['population', 'XX2', '2023', 90]],
    });
    http.expectOne('data/datasets/xx-population/years/2024.json?v=hash2024').flush({
      schemaVersion: CONTRACT_VERSION,
      datasetId,
      year: '2024',
      indicators,
      places,
      periods: ['2024'],
      series: series.series,
    });
    expect((await read).rows).toEqual([
      ['population', 'XX2', '2023', 90],
      ['population', 'XX1', '2024', 100],
    ]);
  });

  it('refuses observations of a newer version, and a later call reads again', async () => {
    await catalogRead(CONTRACT_VERSION);
    const newer = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...series, schemaVersion: 9 });
    await expect(newer).rejects.toThrow(/newer than the app/);

    const again = firstValueFrom(source.observationsFile('xx-population'));
    http.expectOne(observationsUrl()).flush({ ...series, schemaVersion: CONTRACT_VERSION });
    expect((await again).schemaVersion).toBe(CONTRACT_VERSION);
  });

  it('reads a city transit file of this contract and of the one before, and refuses any other', async () => {
    const path = 'transit/XX/gtfs-xx-northtown.json';
    const read = async (file: object) => {
      const feed = firstValueFrom(source.transitFeed(path));
      http.expectOne(`data/${path}`).flush(file);
      return feed;
    };
    const head = TEST_TRANSIT_HEAD;
    await expect(read({ ...head, schemaVersion: 6, trips: [] })).rejects.toThrow(/newer than/);
    await expect(read({ ...head, schemaVersion: 3, trips: [] })).rejects.toThrow(/older than/);
    expect(versions.problem()?.file).toBe(path);

    const trip = { route: 0, service: 0, stops: [0, 1], times: [60, 120] };
    const before = await read({ ...head, schemaVersion: PREVIOUS_VERSION, trips: [trip] });
    expect(before.trips).toEqual([
      { route: 0, service: 0, stops: [0, 1], start: 60, offsets: [0, 60] },
    ]);
  });

  it('expands a city transit file once and keeps it', async () => {
    const path = 'transit/XX/gtfs-xx-northtown.json';
    const first = firstValueFrom(source.transitFeed(path));
    http.expectOne(`data/${path}`).flush(TEST_TRANSIT_FILE);
    expect((await first).trips).toEqual(TEST_TRANSIT_FEED.trips);
    expect(await firstValueFrom(source.transitFeed(path))).toBe(await first);
  });

  it('refuses a checks file of a version before the last as older', async () => {
    const read = firstValueFrom(source.checks());
    http.expectOne('data/checks.json').flush({ schemaVersion: 2, findings: [] });
    await expect(read).rejects.toThrow(/older than the app/);
    expect(versions.problem()?.newer).toBe(false);

    const before = firstValueFrom(source.links());
    http.expectOne('data/links.json').flush({ schemaVersion: PREVIOUS_VERSION, levels: [] });
    expect((await before).schemaVersion).toBe(PREVIOUS_VERSION);
  });

  it('reads a level’s relations context, null where none is published, an error for any other failure (ADR-0091)', async () => {
    const url = 'data/relations/XX/lau.context.json';
    const none = firstValueFrom(source.relationsContext('XX', 'lau'));
    http.expectOne(url).flush('', { status: 404, statusText: 'Not Found' });
    expect(await none).toBeNull();

    const failed = firstValueFrom(source.relationsContext('XX', 'lau'));
    http.expectOne(url).flush('', { status: 500, statusText: 'Server Error' });
    await expect(failed).rejects.toThrow();

    const newer = firstValueFrom(source.relationsContext('XX', 'lau'));
    http.expectOne(url).flush({ schemaVersion: CONTRACT_VERSION + 1, places: [] });
    await expect(newer).rejects.toThrow(/newer than the app/);

    const read = firstValueFrom(source.relationsContext('XX', 'lau'));
    http.expectOne(url).flush({ schemaVersion: CONTRACT_VERSION, places: ['XX_1'] });
    expect((await read)?.places).toEqual(['XX_1']);
  });

  it('reads earlier values by their hash and refuses a file of another build or none', async () => {
    const file = { period: '2019', path: 'relations/XX/lau/xx-a.a.json', hash: 'aaaaaaaa' };
    const url = `data/${file.path}?v=aaaaaaaa`;
    const other = firstValueFrom(source.relationsEarlier(file));
    http.expectOne(url).flush({ schemaVersion: CONTRACT_VERSION, hash: 'bbbbbbbb', values: [1] });
    await expect(other).rejects.toThrow(/another build/);

    const missing = firstValueFrom(source.relationsEarlier(file));
    http.expectOne(url).flush('', { status: 404, statusText: 'Not Found' });
    await expect(missing).rejects.toThrow();

    // Neither failure stays cached.
    const read = firstValueFrom(source.relationsEarlier(file));
    http.expectOne(url).flush({ schemaVersion: CONTRACT_VERSION, hash: 'aaaaaaaa', values: [1] });
    expect((await read).values).toEqual([1]);
  });

  it('reads the examples of the asked language, the English ones where the content names none (ADR-0065)', async () => {
    await catalogRead(CONTRACT_VERSION);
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

describe('StaticDataSource: places and their credits entries (contract 5)', () => {
  let source: StaticDataSource;
  let http: HttpTestingController;
  let versions: DataVersionState;

  const CONTENTS = 'data/places/XX/contents.json';
  const north = testPlaceFile('XX1')!;
  const south = testPlaceFile('XX2')!;
  const contents = testPlaceContents();
  const otherBuild = testPlaceContents('20270101-bbbbbbbb');
  const isReload = (r: { url: string }) => r.url.startsWith(`${CONTENTS}?reload=`);

  beforeEach(async () => {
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
    const read = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush(placeCatalog(['nuts3']));
    await read;
  });

  // Fails on a request a test did not expect: opening a place asks for nothing but its file.
  afterEach(() => http.verify());

  async function open(id: string, file: object) {
    const read = firstValueFrom(source.place('XX', 'nuts3', id));
    http.expectOne(`data/places/XX/nuts3/${id}.json`).flush(file);
    return read;
  }

  it('opens a place with its file only, the figures of its level in it', async () => {
    const place = await open('XX1', north);
    expect(place).toEqual(north);
    expect(place.datasets[1].indicators[0].latest).toMatchObject({ of: 2, average: 1100 });
    http.expectNone(CONTENTS);
  });

  it('asks for the contents when the whole place is wanted, once per session', async () => {
    const first = firstValueFrom(source.wholePlace(await open('XX1', north)));
    http.expectOne(CONTENTS).flush(contents);
    expect(await first).toEqual(wholePlace(north, contents));

    const second = await firstValueFrom(source.wholePlace(await open('XX2', south)));
    expect(second.contents.map((c) => c.id)).toEqual(['xx-population']);
  });

  it('gives a place file of the contract before as it is, with no other request', async () => {
    const { contentsPath, ...members } = north;
    expect(contentsPath).toBeDefined();
    const old = { ...members, contents: [], schemaVersion: PREVIOUS_VERSION };
    const place = await open('XX1', old);
    expect(JSON.stringify(await firstValueFrom(source.wholePlace(place)))).toBe(
      JSON.stringify(old),
    );
  });

  it('reads contents of another build again once past the caches, and keeps the new ones', async () => {
    const read = firstValueFrom(source.wholePlace(north));
    http.expectOne(CONTENTS).flush(otherBuild);
    http.expectOne(isReload).flush(contents);
    expect(await read).toEqual(wholePlace(north, contents));
    expect((await firstValueFrom(source.wholePlace(south))).contents).toHaveLength(1);
  });

  it('refuses contents that are still of another build after that', async () => {
    const read = firstValueFrom(source.wholePlace(north));
    http.expectOne(CONTENTS).flush(otherBuild);
    http.expectOne(isReload).flush(otherBuild);
    await expect(read).rejects.toThrow(/two builds/);
  });

  it('fails when the contents are missing, and asks again the next time', async () => {
    const read = firstValueFrom(source.wholePlace(north));
    http.expectOne(CONTENTS).flush('', { status: 404, statusText: 'Not Found' });
    await expect(read).rejects.toThrow();

    const again = firstValueFrom(source.wholePlace(north));
    http.expectOne(CONTENTS).flush(contents);
    expect((await again).contents).toHaveLength(3);
  });

  it('refuses contents of a version it does not know and tells the views', async () => {
    const read = firstValueFrom(source.wholePlace(north));
    http.expectOne(CONTENTS).flush({ ...contents, schemaVersion: CONTRACT_VERSION + 1 });
    await expect(read).rejects.toBeInstanceOf(DataVersionError);
    expect(versions.problem()?.file).toBe('places/XX/contents.json');
  });
});
