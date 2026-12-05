import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../constants/app-config.constants';
import { Catalog, CatalogDescriptions, CatalogDetails, CatalogTexts } from '../interfaces/catalog';
import { TEST_CONFIG, testCatalog, testDetails } from '../testing/fake-data-source';
import { StaticDataSource } from './static-data-source.service';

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
    await expect(loaded).rejects.toThrow(/schema version 1/);
  });
});
