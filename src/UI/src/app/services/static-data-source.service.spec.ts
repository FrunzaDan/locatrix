import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../constants/app-config.constants';
import { Catalog, CatalogDetails, CatalogTexts } from '../interfaces/catalog';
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
): CatalogTexts => ({ schemaVersion: 2, generatedAt, language: 'ro', part, texts: table });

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

  it('refuses a catalog of another schema version', async () => {
    const loaded = firstValueFrom(source.catalog());
    http.expectOne('data/catalog.json').flush({ ...catalog(), schemaVersion: 1 });
    await expect(loaded).rejects.toThrow(/schema version 1/);
  });
});
