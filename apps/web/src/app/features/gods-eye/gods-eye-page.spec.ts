import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../data-access/data-source';
import { Catalog } from '../../domain/models/catalog';
import { GeographyArtifact } from '../../domain/models/geography';
import { ObservationsArtifact } from '../../domain/models/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { formatView, parseOpacity, parseView } from './map-url-state';
import { GodsEyePage } from './gods-eye-page';

/** Testland with a second boundary level: two municipalities in North, one in South. */
function twoLevelCatalog(): Catalog {
  const base = testCatalog([
    testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
    testDataset({ id: 'xx-gdp', title: 'GDP by region' }),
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

class TwoLevelDataSource extends FakeDataSource {
  constructor() {
    super(twoLevelCatalog());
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
        // prettier-ignore
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', codes: {}, kind: 'town', urban: true },
        // prettier-ignore
        { id: 'XX_12', countryCode, name: 'Beta', level: 'lau', parentId: 'XX1', codes: {}, kind: 'commune', urban: false },
        // prettier-ignore
        { id: 'XX_21', countryCode, name: 'Gamma', level: 'lau', parentId: 'XX2', codes: {}, kind: 'commune', urban: false },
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
        ['population', 'XX_11', '2024', 70],
        ['population', 'XX_12', '2024', 30],
        ['population', 'XX_21', '2024', 200],
      ],
    });
  }
}

async function open(
  url: string,
  dataSource?: LocatrixDataSource,
): Promise<{ el: HTMLElement; router: Router; stable: () => Promise<void> }> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      ...(dataSource ? [{ provide: LocatrixDataSource, useValue: dataSource }] : []),
      provideRouter([{ path: 'gods-eye', component: GodsEyePage }], withComponentInputBinding()),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyePage);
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
  };
}

describe("God's Eye page", () => {
  it('opens the dossier of a deep-linked place with every indicator, rank and country value', async () => {
    const { el } = await open('/gods-eye?place=XX1');
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('h2')?.textContent).toContain('North');
    expect(dossier?.textContent).toContain('100 people');
    expect(dossier?.textContent).toContain('2nd of 2');
    expect(dossier?.textContent).toContain('Testland: 300 people');
    expect(dossier?.textContent).toContain('Source: Test office');
  });

  it('writes the full state to the URL once the data has loaded', async () => {
    const { router } = await open('/gods-eye?place=XX2');
    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.get('layer')).toBe('xx-population/population');
    expect(params.get('period')).toBe('2024');
    expect(params.get('place')).toBe('XX2');
  });

  it('drops an unknown place instead of showing an empty dossier', async () => {
    const { el, router } = await open('/gods-eye?place=NOPE');
    expect(el.querySelector('[aria-label="Place details"]')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBeNull();
  });

  it('can show the basemap only', async () => {
    const { el, router } = await open('/gods-eye?layer=none');
    expect(router.parseUrl(router.url).queryParamMap.get('layer')).toBe('none');
    expect(el.textContent).not.toContain('Period');
    expect(el.querySelector('lx-map-legend')).toBeNull();
  });
});

describe("God's Eye page with municipalities", () => {
  const panelText = (el: HTMLElement) => el.querySelector('.layers')?.textContent ?? '';

  it('fills counties when zoomed out and municipalities when zoomed in', async () => {
    const out = await open('/gods-eye?view=0.5,0.5,6', new TwoLevelDataSource());
    expect(panelText(out.el)).toContain('Zoom in to see each municipality.');
    expect(panelText(out.el)).toContain('by region');
    TestBed.resetTestingModule();

    const zoomed = await open('/gods-eye?view=0.5,0.5,9', new TwoLevelDataSource());
    expect(panelText(zoomed.el)).not.toContain('Zoom in');
    expect(panelText(zoomed.el)).toContain('by municipality');
  });

  it('says when a dataset is only published by county', async () => {
    const { el } = await open(
      '/gods-eye?layer=xx-gdp/population&view=0.5,0.5,9',
      new TwoLevelDataSource(),
    );
    expect(panelText(el)).toContain('This dataset is published by region only.');
  });

  it('opens a municipality dossier ranked among municipalities, with its county one click away', async () => {
    const { el, router, stable } = await open('/gods-eye?place=XX_11', new TwoLevelDataSource());
    const dossier = el.querySelector<HTMLElement>('[aria-label="Place details"]')!;
    expect(dossier.querySelector('h2')?.textContent).toContain('Alpha');
    expect(dossier.textContent).toContain('Town · urban · Region North');
    expect(dossier.textContent).toContain('70 people');
    expect(dossier.textContent).toContain('2nd of 3');
    expect(dossier.textContent).toContain('Testland: 300 people');

    const openCounty = [...dossier.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Open North'),
    );
    openCounty!.click();
    await stable();
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX1');
  });

  it('finds counties and municipalities by name, ignoring diacritics', async () => {
    const { el, stable } = await open('/gods-eye', new TwoLevelDataSource());
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'ĂLP';
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await stable();
    const options = [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim());
    expect(options).toEqual([expect.stringContaining('Alpha')]);
    expect(options[0]).toContain('North');
  });
});

describe('map URL state', () => {
  it('round-trips a view and rejects invalid ones', () => {
    const view = parseView('24.97,45.94,6.2');
    expect(view).toEqual({ center: [24.97, 45.94], zoom: 6.2, pitch: 0, bearing: 0 });
    expect(formatView(view!)).toBe('24.97,45.94,6.2');
    expect(formatView({ center: [1, 2], zoom: 15, pitch: 60, bearing: -20 })).toBe('1,2,15,60,-20');
    expect(parseView('200,0,5')).toBeNull();
    expect(parseView('a,b,c')).toBeNull();
    expect(parseView('1,2')).toBeNull();
  });

  it('clamps opacity to the slider range', () => {
    expect(parseOpacity('0.5')).toBe(0.5);
    expect(parseOpacity('5')).toBe(1);
    expect(parseOpacity('0')).toBe(0.2);
    expect(parseOpacity('x')).toBe(0.85);
    expect(parseOpacity(undefined)).toBe(0.85);
  });
});
