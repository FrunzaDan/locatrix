import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import { Catalog, OverlayCollection } from '../../interfaces/catalog';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
  testOverlay,
} from '../../testing/fake-data-source';
import {
  formatFeatureRef,
  formatMeasureRefs,
  formatView,
  parseFeatureRef,
  parseMeasureRefs,
  parseOpacity,
  parseView,
} from './map-url-state';
import { GodsEyeComponent } from './gods-eye.component';
import { ChoroplethMapComponent } from '../choropleth-map/choropleth-map.component';

/** Testland with a second boundary level: two municipalities in North, one in South. */
function twoLevelCatalog(): Catalog {
  const base = testCatalog([
    testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
    testDataset({ id: 'xx-gdp', title: 'GDP by region' }),
    testDataset({
      id: 'xx-ratio',
      title: 'People per something',
      geoLevels: ['country', 'nuts3', 'lau'],
      indicators: [
        {
          ...testDataset().indicators[0],
          aggregation: 'none',
          formula: 'people ÷ something',
        },
      ],
    }),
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
    const rows: ObservationsArtifact['rows'] = [
      ['population', 'XX', '2024', 300],
      ['population', 'XX1', '2024', 100],
      ['population', 'XX2', '2024', 200],
      ['population', 'XX_11', '2024', 70],
      ['population', 'XX_12', '2024', 30],
      ['population', 'XX_21', '2024', 200],
    ];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      // xx-gdp is published by region only (see its geoLevels).
      rows: datasetId === 'xx-gdp' ? rows.filter((r) => !String(r[1]).includes('_')) : rows,
    });
  }
}

async function open(
  url: string,
  dataSource?: LocatrixDataSource,
): Promise<{
  el: HTMLElement;
  router: Router;
  stable: () => Promise<void>;
  map: () => ChoroplethMapComponent;
}> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      ...(dataSource ? [{ provide: LocatrixDataSource, useValue: dataSource }] : []),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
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
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
  };
}

describe("God's Eye page", () => {
  it('opens the dossier of a deep-linked place with every indicator, rank and country value', async () => {
    const { el } = await open('/gods-eye?place=XX1');
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('h2')?.textContent).toContain('North');
    expect(dossier?.textContent).toContain('100 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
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
    expect(dossier.textContent).toContain('2nd highest of 3');
    expect(dossier.textContent).toContain('Testland: 300 people');
    expect(dossier.textContent).toContain('computed by Locatrix: people ÷ something');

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

/** Testland with two overlays: categorised weather stations and earthquakes sized by magnitude. */
class OverlayDataSource extends FakeDataSource {
  constructor(private readonly failing: readonly string[] = []) {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({ style: { ...testOverlay().style, measures: ['meanTemp'] } }),
        testOverlay({
          id: 'xx-quakes',
          title: 'Earthquakes',
          period: '1973–2026',
          status: 'partial',
          properties: [{ id: 'meanTemp', name: 'Magnitude', kind: 'number', decimals: 1 }],
          style: { sizeBy: 'meanTemp', sizeDomain: [2.5, 8] },
        }),
      ],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    return this.failing.includes(overlayId)
      ? throwError(() => new Error('offline'))
      : super.overlay(overlayId);
  }
}

/** Weather stations whose mean temperature is rated against a test limit of 10 °C. */
class RatedOverlayDataSource extends FakeDataSource {
  constructor() {
    const base = testOverlay();
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({
          properties: base.properties.map((p) =>
            p.id === 'meanTemp'
              ? {
                  ...p,
                  bands: [
                    { upTo: 10, rating: 'good', label: 'Within the test limit' },
                    { rating: 'poor', label: 'Above the test limit' },
                  ],
                }
              : p,
          ),
          style: { ...base.style, measures: ['meanTemp'] },
        }),
      ],
    });
  }
}

/** Testland with protected areas published as vector tiles (ADR-0016); counts every GeoJSON request. */
class TiledOverlayDataSource extends FakeDataSource {
  readonly requested: string[] = [];

  constructor() {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({
          id: 'xx-areas',
          title: 'Protected areas',
          geometry: 'polygon',
          path: 'overlays/xx-areas/features.geojson',
          tiles: {
            path: 'overlays/xx-areas/tiles.pmtiles',
            layer: 'xx-areas',
            minZoom: 0,
            maxZoom: 11,
          },
        }),
      ],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    this.requested.push(overlayId);
    return super.overlay(overlayId);
  }
}

describe("God's Eye overlays", () => {
  const panel = (el: HTMLElement) => el.querySelector<HTMLElement>('.layers')!;

  it('lists every catalog overlay and keeps the ones switched on in the URL', async () => {
    const { el, router } = await open(
      '/gods-eye?overlays=xx-stations,nope',
      new OverlayDataSource(),
    );
    const text = panel(el).textContent ?? '';
    expect(text).toContain('Weather stations');
    expect(text).toContain('Earthquakes');
    expect(text).toContain('2025 · 2 points');
    expect(text).toContain('Synoptic');
    expect(text).toContain('Climate');
    expect(router.parseUrl(router.url).queryParamMap.get('overlays')).toBe('xx-stations');
  });

  it('switches an overlay on from its toggle, with its legend, status and attribution', async () => {
    const { el, router, stable } = await open('/gods-eye', new OverlayDataSource());
    const toggle = [
      ...panel(el).querySelectorAll<HTMLButtonElement>('mat-slide-toggle button'),
    ].find((b) => b.closest('mat-slide-toggle')?.textContent?.includes('Earthquakes'))!;
    toggle.click();
    await stable();
    const text = panel(el).textContent ?? '';
    expect(router.parseUrl(router.url).queryParamMap.get('overlays')).toBe('xx-quakes');
    expect(text).toContain('1973–2026 · 2 points');
    expect(text).toContain('Partial');
    // Size legend: sample magnitudes 3, 5 and 8 → formatted with the property's decimals.
    expect(text).toContain('3.0');
    expect(text).toContain('Source: Test office');
  });

  it('shows everything published about a deep-linked feature, saying what is missing', async () => {
    const { el } = await open(
      '/gods-eye?overlays=xx-stations&feature=xx-stations/s1',
      new OverlayDataSource(),
    );
    const card = el.querySelector<HTMLElement>('[aria-label="Map feature details"]')!;
    expect(card.querySelector('h2')?.textContent).toContain('Hilltop');
    expect(card.textContent).toContain('Synoptic');
    expect(card.textContent).toContain('9.8 °C');
    expect(card.textContent).toContain('1 Jan 1961');
    expect(card.querySelector('a[href="https://example.org/s1"]')?.textContent).toContain('Open');
    expect(card.textContent).toContain('Computed by the test from daily values.');
    expect(card.textContent).toContain('Source: Test office');
    TestBed.resetTestingModule();

    const valley = await open(
      '/gods-eye?overlays=xx-stations&feature=xx-stations/s2',
      new OverlayDataSource(),
    );
    const missing = valley.el.querySelector('[aria-label="Map feature details"]')!;
    expect(missing.textContent).toContain('Not available');
  });

  it('drops a feature of an overlay that is not switched on', async () => {
    const { el, router } = await open('/gods-eye?feature=xx-stations/s1', new OverlayDataSource());
    expect(el.querySelector('[aria-label="Map feature details"]')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('feature')).toBeNull();
  });

  it('colours an overlay by a declared measure from the URL, with its classes and missing values', async () => {
    const { el, router } = await open(
      '/gods-eye?overlays=xx-stations,xx-quakes&measures=xx-quakes:meanTemp,xx-stations:meanTemp',
      new OverlayDataSource(),
    );
    const legend = panel(el).querySelector<HTMLElement>('[aria-label="Mean temperature legend"]')!;
    expect(legend.textContent).toContain('9.8 °C');
    expect(legend.textContent).toContain('No value (1)');
    expect(panel(el).textContent).not.toContain('Synoptic');
    // Earthquakes declare no measures, so only the stations' choice stays in the URL.
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBe('xx-stations:meanTemp');
  });

  it('rates a measure that declares bands, in the legend, the tooltip text and the card', async () => {
    const { el } = await open(
      '/gods-eye?overlays=xx-stations&measures=xx-stations:meanTemp&feature=xx-stations/s1',
      new RatedOverlayDataSource(),
    );
    const legend = panel(el).querySelector<HTMLElement>('[aria-label="Mean temperature legend"]')!;
    const items = [...legend.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(items).toEqual([
      'Within the test limit · Up to 10 °C (1)',
      'Above the test limit · Over 10 °C (0)',
      'No value (1)',
    ]);
    expect(legend.querySelectorAll('lx-icon').length).toBe(2);
    expect(panel(el).textContent).not.toContain('same number of');
    const card = el.querySelector<HTMLElement>('[aria-label="Map feature details"]')!;
    expect(card.textContent).toContain('9.8 °C');
    expect(card.textContent).toContain('Within the test limit');
  });

  it('switches between categories and a measure from the "Colour by" select', async () => {
    const { el, router, stable } = await open(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    const select = () => panel(el).querySelector<HTMLElement>('.overlay-color-by mat-select')!;
    const choose = async (label: string) => {
      select().click();
      await stable();
      [...document.querySelectorAll<HTMLElement>('mat-option')]
        .find((o) => o.textContent?.trim() === label)!
        .click();
      await stable();
    };
    expect(select().textContent).toContain('Station type');

    await choose('Mean temperature');
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBe('xx-stations:meanTemp');
    expect(panel(el).querySelector('[aria-label="Mean temperature legend"]')).not.toBeNull();

    await choose('Station type');
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBeNull();
    expect(panel(el).textContent).toContain('Synoptic');
  });

  it('draws a tiled overlay from its archive and never downloads its GeoJSON file', async () => {
    const source = new TiledOverlayDataSource();
    const { el, map } = await open('/gods-eye?overlays=xx-areas', source);

    expect(source.requested).toEqual([]);
    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-areas');
    expect(layer?.kind).toBe('polygon');
    expect(layer?.data).toEqual({
      url: new URL('data/overlays/xx-areas/tiles.pmtiles', document.baseURI).href,
      layer: 'xx-areas',
    });
    expect(panel(el).textContent).toContain('2025 · 2 areas');
    expect(panel(el).querySelector('[role="alert"]')).toBeNull();
  });

  it('reports a tiled overlay whose tiles cannot be read and stops drawing it', async () => {
    const { el, map, stable } = await open(
      '/gods-eye?overlays=xx-areas',
      new TiledOverlayDataSource(),
    );
    map().featureLayerFailed.emit('xx-areas');
    await stable();

    expect(panel(el).querySelector('[role="alert"]')?.textContent).toContain(
      'Protected areas could not be loaded.',
    );
    expect(map().featureLayers()).toEqual([]);
  });

  it('reports an overlay that cannot be loaded', async () => {
    const { el } = await open(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(['xx-stations']),
    );
    expect(panel(el).querySelector('[role="alert"]')?.textContent).toContain(
      'Weather stations could not be loaded.',
    );
  });
});

describe("God's Eye bivariate mode", () => {
  it('maps two indicators on a 3 × 3 grid with both value ranges in the legend', async () => {
    const { el, router } = await open(
      '/gods-eye?layer=xx-population/population&compare=xx-ratio/population',
      new TwoLevelDataSource(),
    );
    const legend = el.querySelector<HTMLElement>('.layers lx-bivariate-legend')!;
    expect(legend.querySelectorAll('.cell').length).toBe(9);
    expect(legend.textContent).toContain('Population (2024), people');
    expect(legend.textContent).toContain('over the 2 places that have both values');
    expect(el.querySelector('.layers lx-map-legend')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('compare')).toBe('xx-ratio/population');
  });

  it('says when the second indicator has no values at the level shown', async () => {
    const { el } = await open(
      '/gods-eye?layer=xx-population/population&compare=xx-gdp/population&view=0.5,0.5,9',
      new TwoLevelDataSource(),
    );
    expect(el.querySelector('.layers')?.textContent).toContain(
      'Population has no values by municipality; the map shows the first indicator only.',
    );
    expect(el.querySelector('.layers lx-bivariate-legend')).toBeNull();
  });
});

describe('map URL state', () => {
  it('round-trips a selected map feature', () => {
    expect(parseFeatureRef('earthquakes/us7000tyw8')).toEqual({
      layerId: 'earthquakes',
      featureId: 'us7000tyw8',
    });
    expect(formatFeatureRef({ layerId: 'a', featureId: 'b/c' })).toBe('a/b/c');
    expect(parseFeatureRef('a/b/c')).toEqual({ layerId: 'a', featureId: 'b/c' });
    expect(parseFeatureRef('nofeature')).toBeNull();
    expect(parseFeatureRef('/x')).toBeNull();
    expect(parseFeatureRef('x/')).toBeNull();
    expect(formatFeatureRef(null)).toBeNull();
  });

  it('round-trips overlay measures, ignoring malformed entries', () => {
    const refs = parseMeasureRefs('aq:pm10Mean,bad,:x,y:,aq:no2Mean,quakes:magnitude');
    expect([...refs]).toEqual([
      ['aq', 'no2Mean'],
      ['quakes', 'magnitude'],
    ]);
    expect(formatMeasureRefs(refs)).toBe('aq:no2Mean,quakes:magnitude');
    expect(formatMeasureRefs(new Map())).toBeNull();
    expect(parseMeasureRefs(undefined).size).toBe(0);
  });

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
