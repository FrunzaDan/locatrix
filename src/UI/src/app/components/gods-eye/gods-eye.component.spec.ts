import { Component, getDebugNode } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { map as mapTo, Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import { TimetableClock } from '../../services/timetable-clock.service';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import { Catalog, Licence, OverlayCollection, OverlayInfo } from '../../interfaces/catalog';
import { OTHER_COLOR } from '../../utils/overlay-format';
import { SEQUENTIAL_ORANGE } from '../../utils/palette';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import { PlaceArtifact } from '../../interfaces/place';
import { buildPlaceFile } from '../../testing/place-file-builder';
import {
  FakeDataSource,
  provideFakeData,
  TEST_OVERLAY_FEATURES,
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
import { FlaggedDataSource } from '../../testing/flagged-data';
import { PerYearDataSource } from '../../testing/per-year-data';
import { AreasProvincesParishes } from '../../testing/other-levels';
import { GodsEyeComponent } from './gods-eye.component';
import { ChoroplethMapComponent, isTiled } from '../choropleth-map/choropleth-map.component';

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
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', codes: {}, kind: 'town', urban: true, formerIds: ['XX__11'] },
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
  /** One change detection (it runs the effect that writes the URL), without waiting for the router. */
  detect: () => void;
  page: () => GodsEyeComponent;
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
    detect: () => harness.detectChanges(),
    page: () => harness.routeDebugElement!.componentInstance as GodsEyeComponent,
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

  it('loads only the shown year of a dataset published per year, and the dossier’s latest values', async () => {
    const source = new PerYearDataSource();
    const { el, map } = await open('/gods-eye?place=XX1', source);
    // The map shows 2024, where North has no value; the dossier searches back to North's latest value, 2023.
    expect([...map().values().entries()]).toEqual([['XX2', 200]]);
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('95 people');
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2023', '2024']);
  });

  it('loads the linked year of a dataset published per year', async () => {
    const source = new PerYearDataSource();
    const { map, router } = await open('/gods-eye?period=2022', source);
    expect(router.parseUrl(router.url).queryParamMap.get('period')).toBe('2022');
    expect(map().values().get('XX1')).toBe(90);
    expect(source.fetchedYears).toEqual(['2022']);
  });

  it('can show the basemap only', async () => {
    const { el, router } = await open('/gods-eye?layer=none');
    expect(router.parseUrl(router.url).queryParamMap.get('layer')).toBe('none');
    expect(el.textContent).not.toContain('Period');
    expect(el.querySelector('lx-map-legend')).toBeNull();
  });
});

/** The per-year dataset with a place file for every region (ADR-0037); it counts the files asked for. */
class PlaceFileDataSource extends PerYearDataSource {
  readonly placeRequests: string[] = [];

  constructor(private readonly fails = false) {
    super();
  }

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      mapTo((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          places: { path: 'places/XX', levels: ['nuts3'] },
        })),
      })),
    );
  }

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.placeRequests.push(placeId);
    if (this.fails) {
      return throwError(() => new Error('place file unavailable'));
    }
    const dataset = testDataset({ periods: ['2022', '2023', '2024'] });
    const rows = new PerYearDataSource().observations(dataset.id);
    return rows.pipe(
      mapTo((observations) =>
        buildPlaceFile({
          placeId,
          level,
          countryId: countryCode,
          peerIds: new Set(['XX1', 'XX2']),
          datasets: [dataset],
          observations: new Map([[dataset.id, observations]]),
        }),
      ),
    );
  }
}

describe("God's Eye dossier from place files", () => {
  it('reads the dossier from the place file and loads no dataset for it', async () => {
    const source = new PlaceFileDataSource();
    const { el } = await open('/gods-eye?place=XX1', source);
    const dossier = el.querySelector('[aria-label="Place details"]');
    // North's latest value is 2023; the map's 2024 has none for it, so the file's latest is shown.
    expect(dossier?.textContent).toContain('95 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
    expect(dossier?.textContent).toContain('Testland: 290 people');
    expect(source.placeRequests).toEqual(['XX1']);
    // Only the map's year: the dossier read none (without the file it also loads 2023).
    expect([...new Set(source.fetchedYears)]).toEqual(['2024']);
  });

  it('loads the dataset when the map shows another period than the place’s latest', async () => {
    const source = new PlaceFileDataSource();
    const { el } = await open('/gods-eye?place=XX1&period=2022', source);
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('90 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2022', '2023']);
  });

  it('says the datasets could not be loaded when the place file fails', async () => {
    const source = new PlaceFileDataSource(true);
    const { el } = await open('/gods-eye?place=XX1', source);
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('[role="alert"]')?.textContent).toContain(
      'The datasets could not be loaded.',
    );
    expect(dossier?.textContent).not.toContain('95 people');
  });
});

/** The place files with a population band: each latest value ranked 1st of the 2 places of the band. */
class BandedPlaceFileDataSource extends PlaceFileDataSource {
  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return super.place(countryCode, level, placeId).pipe(
      mapTo((file) => ({
        ...file,
        peers: {
          ...file.peers,
          band: {
            datasetId: 'xx-population',
            indicatorId: 'population',
            period: '2023',
            index: 1,
            of: 5,
            from: 90,
            to: 200,
            count: 2,
          },
        },
        datasets: file.datasets.map((d) => ({
          ...d,
          indicators: d.indicators.map((i) =>
            i.latest ? { ...i, latest: { ...i.latest, bandRank: 1, bandOf: 2 } } : i,
          ),
        })),
      })),
    );
  }
}

describe("God's Eye dossier band ranks", () => {
  it('says the rank among places of a similar size for a row read from the place file', async () => {
    const { el } = await open('/gods-eye?place=XX1', new BandedPlaceFileDataSource());
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('.band')?.textContent?.trim()).toBe(
      'Highest of 2 regions with 90–200 inhabitants (2023)',
    );
  });

  it('says none for a row read from the observations (another period than the file’s latest)', async () => {
    const { el } = await open('/gods-eye?place=XX1&period=2022', new BandedPlaceFileDataSource());
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('90 people');
    expect(dossier?.querySelector('.band')).toBeNull();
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

  it('fills a dataset published only above the drill-down pair by that level, and others as before (ADR-0035)', async () => {
    const requested: GeoLevel[] = [];
    const areas = new AreasProvincesParishes();
    areas.boundaries = (_countryCode?: string, level?: GeoLevel) => {
      requested.push(level!);
      return of({ type: 'FeatureCollection', features: [] });
    };
    const above = await open('/gods-eye?layer=xx-area-income/income&view=0.5,0.5,6', areas);
    expect(panelText(above.el)).toContain('by area');
    expect(requested).toContain('nuts2');
    TestBed.resetTestingModule();

    const pair = await open(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,6',
      new AreasProvincesParishes(),
    );
    expect(panelText(pair.el)).toContain('by province');
    expect(panelText(pair.el)).toContain('Zoom in to see each parish (local).');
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

  it('opens a place linked by a former id and rewrites the link to its current id', async () => {
    const { el, router } = await open('/gods-eye?place=XX__11', new TwoLevelDataSource());
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('Alpha');
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX_11');
    expect(el.querySelector('lx-link-notice [role="status"]')).toBeNull();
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

/** Testland whose municipalities are published as vector tiles too (ADR-0016 amendment); counts boundary requests. */
class TiledBoundaryDataSource extends TwoLevelDataSource {
  readonly requested: string[] = [];

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      mapTo((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          boundaryTiles: {
            lau: {
              path: 'geo/XX/boundaries-lau.pmtiles',
              layer: 'lau',
              minZoom: 0,
              maxZoom: 10,
              boundsPath: 'geo/XX/bounds-lau.json',
            },
          },
        })),
      })),
    );
  }

  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    this.requested.push(`boundaries-${level}`);
    return super.boundaries();
  }

  override boundaryBounds(_countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    this.requested.push(`bounds-${level}`);
    return of({ level, bounds: { XX_12: [0.1, 0.6, 0.3, 0.9] } });
  }
}

describe("God's Eye with tiled municipalities", () => {
  const tiles = {
    url: new URL('data/geo/XX/boundaries-lau.pmtiles', document.baseURI).href,
    layer: 'lau',
  };

  it('fills municipalities from the tiles, with every id for the colours, and never downloads their GeoJSON', async () => {
    const source = new TiledBoundaryDataSource();
    const { map } = await open('/gods-eye?view=0.5,0.5,9', source);

    expect(map().boundaries()).toEqual({ ...tiles, ids: ['XX_11', 'XX_12', 'XX_21'] });
    expect([...map().values().keys()].sort()).toEqual(['XX_11', 'XX_12', 'XX_21']);
    // County borders over the municipalities still come from the county GeoJSON.
    expect(isTiled(map().overlay()!.boundaries)).toBe(false);
    expect(source.requested).toEqual(['boundaries-nuts3']);
  });

  it('draws municipality outlines from the tiles over a county-only layer', async () => {
    const source = new TiledBoundaryDataSource();
    const { map } = await open('/gods-eye?layer=xx-gdp/population&view=0.5,0.5,9', source);

    expect(map().overlay()?.boundaries).toEqual({ ...tiles, ids: ['XX_11', 'XX_12', 'XX_21'] });
    expect(source.requested).toEqual(['boundaries-nuts3']);
  });

  it('frames a municipality chosen in the search with its published bounds', async () => {
    const source = new TiledBoundaryDataSource();
    const { el, map, stable } = await open('/gods-eye', source);
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'Beta';
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await stable();
    document.querySelector<HTMLElement>('mat-option')!.click();
    await stable();

    expect(fit).toHaveBeenCalledWith([0.1, 0.6, 0.3, 0.9], expect.anything());
    expect(source.requested).toEqual(['boundaries-nuts3', 'bounds-lau']);
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('Beta');
  });

  it('falls back to the GeoJSON when the tiles cannot be read', async () => {
    const source = new TiledBoundaryDataSource();
    const { map, stable } = await open('/gods-eye?view=0.5,0.5,9', source);
    map().boundaryTilesFailed.emit(tiles.url);
    await stable();

    expect(source.requested).toContain('boundaries-lau');
    expect(isTiled(map().boundaries()!)).toBe(false);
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
/** The test overlay with one feature, drawn as points or as areas. */
class OneFeatureDataSource extends FakeDataSource {
  constructor(geometry: OverlayInfo['geometry']) {
    super({ ...testCatalog(), overlays: [testOverlay({ geometry })] });
  }

  override overlay(): Observable<OverlayCollection> {
    return of({ ...TEST_OVERLAY_FEATURES, features: TEST_OVERLAY_FEATURES.features.slice(0, 1) });
  }
}

class TiledOverlayDataSource extends FakeDataSource {
  readonly requested: string[] = [];

  constructor(style?: OverlayInfo['style']) {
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
          ...(style ? { style } : {}),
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

  it('describes each overlay to keyboard, touch and screen reader users, not in a title', async () => {
    const { el } = await open('/gods-eye', new OverlayDataSource());
    const toggle = panel(el).querySelector<HTMLElement>('.overlay-item mat-slide-toggle')!;
    expect(toggle.getAttribute('title')).toBeNull();
    const button = toggle.querySelector<HTMLButtonElement>('button')!;
    const about = el.querySelector(`#${button.getAttribute('aria-describedby')}`);
    expect(about?.textContent?.trim()).toBe(testOverlay().description);
    const info = panel(el).querySelector<HTMLButtonElement>(
      'button[aria-label="About Weather stations"]',
    )!;
    expect(getDebugNode(info)!.injector.get(MatTooltip).message).toBe(testOverlay().description);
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
    // The status says what it means in words, not in a hover-only title.
    expect(text).toContain('Some source records could not be used; see the build report.');
    expect(panel(el).querySelector('lx-status-tag[title]')).toBeNull();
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

  it('shows an overlay by year one year at a time, the latest by default, and keeps another in otime', async () => {
    // ADR-0045: the stations' "since" date stands in for a detection date; the period gives the years.
    const timed = testOverlay({
      period: '1960–1961',
      time: { property: 'since', resolution: 'year' },
    });
    const source = new FakeDataSource({ ...testCatalog(), overlays: [timed] });
    const latest = await open('/gods-eye?overlays=xx-stations', source);
    const layer = () =>
      latest
        .map()
        .featureLayers()
        .find((l) => l.id === 'xx-stations');
    expect(layer()?.filter).toEqual({ property: 'since', prefix: '1961' });
    expect(panel(latest.el).textContent).toContain('1961 · 1 in this year');
    expect(latest.router.parseUrl(latest.router.url).queryParamMap.get('otime')).toBeNull();
    expect(panel(latest.el).querySelector('lx-overlay-time')).not.toBeNull();

    (panel(latest.el).querySelector('lx-overlay-time button.back') as HTMLButtonElement).click();
    await latest.stable();
    expect(layer()?.filter).toEqual({ property: 'since', prefix: '1960' });
    expect(panel(latest.el).textContent).toContain('1960 · 0 in this year');
    expect(latest.router.parseUrl(latest.router.url).queryParamMap.get('otime')).toBe(
      'xx-stations:1960',
    );
  });

  it('opens an otime link on its year, and an unknown year on the latest', async () => {
    const timed = testOverlay({
      period: '1960–1961',
      time: { property: 'since', resolution: 'year' },
    });
    const linked = await open(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1960',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    expect(linked.map().featureLayers()[0]?.filter).toEqual({ property: 'since', prefix: '1960' });
    TestBed.resetTestingModule();
    const unknown = await open(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1900',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    expect(unknown.map().featureLayers()[0]?.filter).toEqual({ property: 'since', prefix: '1961' });
  });

  it('draws an overlay without time whole, with no year control', async () => {
    const { el, map } = await open('/gods-eye?overlays=xx-stations', new OverlayDataSource());
    expect(map().featureLayers()[0]?.filter).toBeUndefined();
    expect(panel(el).querySelector('lx-overlay-time')).toBeNull();
  });

  it('offers the whole layer as GeoJSON and links the attribution of a layer under its own licence', async () => {
    const licence: Licence = {
      id: 'ODbL-1.0',
      name: 'Open Database License 1.0',
      url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      commercialUse: 'allowed',
    };
    const source = new FakeDataSource({ ...testCatalog(), overlays: [testOverlay({ licence })] });
    const { el, map } = await open('/gods-eye?overlays=xx-stations', source);

    const download = panel(el).querySelector<HTMLAnchorElement>('.overlay-download a[download]');
    expect(download?.getAttribute('href')).toBe(source.artifactUrl(testOverlay().path));
    expect(panel(el).querySelector('.overlay-download')?.textContent).toContain(
      'Open Database License 1.0',
    );
    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-stations');
    expect(layer?.attribution).toContain('>Source: Test office<');
    expect(layer?.attribution).toContain('(opens in a new tab)');
    const licenceLink = panel(el).querySelector<HTMLAnchorElement>(
      '.overlay-download a[href="https://opendatacommons.org/licenses/odbl/1-0/"]',
    );
    expect(licenceLink?.target).toBe('_blank');
    expect(licenceLink?.textContent).toContain('(opens in a new tab)');
    expect(layer?.attribution).toContain('href="https://opendatacommons.org/licenses/odbl/1-0/"');
  });

  it('downloads the layer with its source, attribution, licence and disclaimer in the file', async () => {
    const licence: Licence = {
      id: 'ODbL-1.0',
      name: 'Open Database License 1.0',
      url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      commercialUse: 'allowed',
    };
    const source = new FakeDataSource({ ...testCatalog(), overlays: [testOverlay({ licence })] });
    const { el } = await open('/gods-eye?overlays=xx-stations', source);
    const blobs: Blob[] = [];
    const names: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });

    const link = panel(el).querySelector<HTMLAnchorElement>('.overlay-download a[download]')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    try {
      link.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve));
    } finally {
      vi.restoreAllMocks();
    }

    expect(event.defaultPrevented).toBe(true);
    expect(names).toEqual(['xx-stations.geojson']);
    const file = JSON.parse(await blobs[0].text()) as {
      type: string;
      attribution: string;
      licence: { id: string };
      sources: { id: string; attribution: string; licence: { name: string } }[];
      contents: { type: string; id: string }[];
      disclaimer: string;
      features: unknown[];
    };
    expect(file.type).toBe('FeatureCollection');
    expect(file.features).toHaveLength(2);
    expect(file.attribution).toBe('Source: Test office');
    expect(file.licence.id).toBe('ODbL-1.0');
    expect(file.sources).toEqual([
      expect.objectContaining({
        id: 'src',
        attribution: 'Source: Test office',
        licence: expect.objectContaining({ name: 'CC BY 4.0' }),
      }),
    ]);
    expect(file.contents).toEqual([
      expect.objectContaining({ type: 'overlay', id: 'xx-stations' }),
    ]);
    expect(file.disclaimer).toContain('is not affiliated with or endorsed by the data publishers');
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
    expect(layer?.solid).toBe(false);
  });

  it('draws a grid of ordered density classes as a solid layer on one neutral hue', async () => {
    const source = new TiledOverlayDataSource({
      colorBy: 'kind',
      ordered: true,
      categories: [
        { value: 'sparse', label: '1–49 inhabitants per km²' },
        { value: 'dense', label: '5,000 or more inhabitants per km²' },
      ],
    });
    const { el, map } = await open('/gods-eye?overlays=xx-areas', source);

    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-areas');
    expect(layer?.solid).toBe(true);
    expect(layer?.color).toEqual({
      property: 'kind',
      colors: { sparse: SEQUENTIAL_ORANGE[0], dense: SEQUENTIAL_ORANGE[4] },
      fallback: OTHER_COLOR,
    });
    expect(panel(el).textContent).toContain('5,000 or more inhabitants per km²');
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

describe("God's Eye URL echo and the level held while playing", () => {
  const legend = (el: HTMLElement) => el.querySelector('.layers lx-map-legend')?.textContent ?? '';
  const held = (el: HTMLElement) => el.querySelector('.level-held')?.textContent?.trim() ?? null;
  /** The player says a play started or stopped, as `playingChange` does. */
  const playing = (page: GodsEyeComponent, on: boolean) =>
    (page as unknown as { onPlaying(on: boolean): void }).onPlaying(on);
  const zoomTo = (map: ChoroplethMapComponent, zoom: number) =>
    map.viewChanged.emit({ center: [0.5, 0.5], zoom, pitch: 0, bearing: 0 });

  /** Records each navigation the page starts, so a test can let the router hand one back late. */
  function navigations(router: Router): Promise<boolean>[] {
    const started: Promise<boolean>[] = [];
    const navigate = router.navigate.bind(router);
    vi.spyOn(router, 'navigate').mockImplementation((...args) => {
      const done = navigate(...args);
      started.push(done);
      return done;
    });
    return started;
  }

  it('keeps a place chosen while the router hands back the one chosen just before (N then P)', async () => {
    const { el, router, map, detect, stable } = await open('/gods-eye');
    const started = navigations(router);
    map().placeRequested.emit('XX1');
    detect(); // writes place=XX1
    expect(started.length).toBe(1);
    map().placeRequested.emit('XX2'); // quicker than the router
    await started[0]; // the echo of place=XX1
    await stable();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX2');
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('South');
  });

  it('keeps the period shown next while the router hands back the one before', async () => {
    const { router, map, detect, stable, page } = await open(
      '/gods-eye?period=2022',
      new PerYearDataSource(),
    );
    const started = navigations(router);
    const period = (page() as unknown as { selectedPeriod: { set(p: string): void } })
      .selectedPeriod;
    period.set('2023'); // the player's frame
    detect(); // writes period=2023
    expect(started.length).toBe(1);
    period.set('2024'); // the next frame, quicker than the router
    await started[0]; // the echo of period=2023
    await stable();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('period')).toBe('2024');
    expect(map().values().get('XX2')).toBe(200);
  });

  it('follows a link from outside the page, which is no echo', async () => {
    const { el, router, map, stable } = await open('/gods-eye?place=XX1');
    map().placeRequested.emit('XX2');
    await stable();
    await router.navigateByUrl('/gods-eye?place=XX1');
    await stable();
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
  });

  it('holds the level while a play runs, says so when zoomed past it, and lets it go on pause', async () => {
    const { el, map, stable, page } = await open(
      '/gods-eye?view=0.5,0.5,6',
      new TwoLevelDataSource(),
    );
    expect(legend(el)).toContain('by region');
    playing(page(), true);
    zoomTo(map(), 9);
    await stable();
    expect(legend(el)).toContain('by region');
    expect(held(el)).toBe(
      'The map stays by region while it plays; pause or stop to see it by municipality.',
    );
    expect(el.querySelector('.layers')?.textContent).not.toContain('Zoom in');

    playing(page(), false);
    await stable();
    await stable();
    expect(legend(el)).toContain('by municipality');
    expect(held(el)).toBeNull();
  });

  it('lets the level go when a place of another level is chosen (a manual level change)', async () => {
    const { el, map, stable, page } = await open(
      '/gods-eye?view=0.5,0.5,6',
      new TwoLevelDataSource(),
    );
    playing(page(), true);
    zoomTo(map(), 9);
    await stable();
    map().entitySelected.emit('XX1'); // a place of the level held: still held
    await stable();
    expect(legend(el)).toContain('by region');
    map().placeRequested.emit('XX_11');
    await stable();
    await stable();
    expect(legend(el)).toContain('by municipality');
    expect(held(el)).toBeNull();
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
    expect(parseOpacity('0')).toBe(0.1);
    expect(parseOpacity('0.15')).toBe(0.15);
    // A link written before the UX wave keeps its opacity.
    expect(parseOpacity('0.4')).toBe(0.4);
    expect(parseOpacity('x')).toBe(0.2);
    expect(parseOpacity(undefined)).toBe(0.2);
  });
});

describe("God's Eye source flags", () => {
  it('says a value is provisional in the dossier, with the country value’s flag and a legend', async () => {
    const { el } = await open('/gods-eye?place=XX1', new FlaggedDataSource());
    const dossier = el.querySelector<HTMLElement>('[aria-label="Place details"]')!;
    const row = dossier.querySelector('li')!;
    expect(row.querySelector('.value lx-value-flag')?.textContent).toContain('provisional');
    expect(row.querySelector('.row-meta lx-value-flag')?.textContent).toContain('estimated');
    expect(dossier.querySelector('.flag-legend')?.textContent).toContain(
      'Flags set by the source: e = estimated; p = provisional.',
    );
  });

  it('gives the map the flag of each place’s value for its hover text', async () => {
    const { map } = await open('/gods-eye?layer=xx-population/population', new FlaggedDataSource());
    const flagOf = map().flagOf()!;
    expect(flagOf('XX1')).toBe('provisional');
    expect(flagOf('XX2')).toBe('flag “x”');
    expect(map().describePlace()).toBeNull();
  });

  it('lists both indicators of a bivariate map in its table, with their flags and what each colour means', async () => {
    const { el } = await open(
      '/gods-eye?layer=xx-population/population&compare=xx-households/population&table=1',
      new FlaggedDataSource(),
    );
    const table = el.querySelector<HTMLElement>('[aria-labelledby="gods-eye-table-title"]')!;
    const headers = [...table.querySelectorAll('th')].map((th) => th.textContent?.trim());
    expect(headers).toEqual([
      'Rank (1 = highest)',
      'Name',
      'Population (2024)',
      'Population (2024)',
      'Map colour (thirds: Population / Population)',
    ]); // no better/worse column: the colours show thirds, not a comparison
    const north = [...table.querySelectorAll('tr')].find((tr) =>
      tr.textContent?.includes('North'),
    )!;
    const flags = [...north.querySelectorAll('lx-value-flag')].map((f) => f.textContent?.trim());
    expect(flags).toEqual(['Source flag: provisional', 'Source flag: provisional']);
    const colour = north.querySelector('td:last-child')!;
    expect(colour.querySelector('[title]')?.textContent?.trim()).toMatch(
      /^(low|middle|high) \/ (low|middle|high)$/,
    );
    expect(colour.querySelector('[title]')?.getAttribute('title')).toMatch(
      /^Population: (low|middle|high) third; Population: (low|middle|high) third$/,
    );
    expect(colour.querySelector('.swatch')).not.toBeNull();

    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      table.querySelector<HTMLButtonElement>('lx-geo-value-table .toolbar button')!.click();
    } finally {
      vi.restoreAllMocks();
    }
    const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
    expect(lines[0]).toContain(
      'value_2 (Population (2024)),unit_2,flag_2,flag_2_meaning,map_colour',
    );
    expect(lines.some((l) => l.startsWith('#,'))).toBe(true); // credits of both datasets follow the table
  });

  it('writes both flags into the bivariate hover text', async () => {
    const { map } = await open(
      '/gods-eye?layer=xx-population/population&compare=xx-households/population',
      new FlaggedDataSource(),
    );
    expect(map().describePlace()!('XX1')).toEqual([
      'Population (2024): 100 people (provisional)',
      'Population (2024): 100 people (provisional)',
    ]);
  });
});

describe("God's Eye link notices", () => {
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');

  it('shows no notice for a link it can use', async () => {
    const { el } = await open('/gods-eye?layer=xx-population/population&period=2024&place=XX1');
    expect(notice(el)).toBeNull();
  });

  it('says which parts of the link were not used and what is shown instead', async () => {
    const { el } = await open(
      '/gods-eye?layer=nope/gone&place=NOPE&basemap=moon&opacity=abc&view=a,b&borders=maybe',
    );
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('Parts of this link could not be used.');
    expect(text).toContain('“nope/gone” is not a layer of this map; showing Population.');
    expect(text).toContain('“NOPE” is not a place on this map.');
    expect(text).toContain('“moon” is not a basemap; showing');
    expect(text).toContain('“abc” is not an opacity between 0.1 and 1; using 0.2.');
    expect(text).toContain('“a,b” is not a map view');
    expect(text).toContain('“maybe” is not a borders setting (0 or 1); borders are shown.');
  });

  it('reports a period the layer has no values for', async () => {
    const { el } = await open('/gods-eye?layer=xx-population/population&period=1900');
    expect(notice(el)?.textContent).toContain('Population has no values for “1900”; showing 2024.');
  });

  it('reports unknown overlays, measures and features, and hides on dismiss', async () => {
    const { el, stable } = await open(
      '/gods-eye?overlays=xx-stations,nope&measures=xx-stations:bogus&feature=xx-quakes/q1',
      new OverlayDataSource(),
    );
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('“nope” is not an overlay of this map; left out.');
    expect(text).toContain('“xx-stations:bogus” is not a measure of an overlay shown; left out.');
    expect(text).toContain('“xx-quakes/q1” is not a feature of an overlay shown on this map.');
    el.querySelector<HTMLButtonElement>('lx-link-notice button[aria-label="Dismiss"]')!.click();
    await stable();
    expect(notice(el)).toBeNull();
  });
});

describe("God's Eye keyboard and table view", () => {
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');
  const tablePanel = (el: HTMLElement) =>
    el.querySelector<HTMLElement>('[aria-labelledby="gods-eye-table-title"]');
  const openTable = async (el: HTMLElement, stable: () => Promise<void>) => {
    el.querySelector<HTMLButtonElement>('.show-table')!.click();
    await stable();
    await stable();
  };
  const row = (scope: HTMLElement, name: string) =>
    [...scope.querySelectorAll('tr')].find((tr) => tr.textContent?.includes(name))!;

  it('lists every place of the map with its value, rank and flag, and keeps a level-one heading', async () => {
    const { el, stable } = await open('/gods-eye', new FlaggedDataSource());
    await openTable(el, stable);
    const table = tablePanel(el)!;
    expect(table.querySelector('h2')?.textContent).toContain('Table of the map');
    expect(document.activeElement?.id).toBe('gods-eye-table-title');
    expect(el.querySelector('h1')?.textContent).toContain("God's Eye");
    expect(el.querySelector('.layers')).toBeNull(); // the table takes the layer panel's place
    const north = row(table, 'North');
    expect(north.textContent).toContain('100 people');
    expect(north.querySelector('lx-value-flag')?.textContent).toContain('provisional');
    expect(row(table, 'South').querySelector('td')?.textContent?.trim()).toBe('1');
  });

  it('opens a place chosen in the table, then gives the focus back to the button that opened it', async () => {
    const { el, router, stable } = await open('/gods-eye');
    await openTable(el, stable);
    row(tablePanel(el)!, 'North').querySelector<HTMLButtonElement>('button.select')!.click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX1');
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
    tablePanel(el)!
      .querySelector<HTMLButtonElement>('button[aria-label="Close the table"]')!
      .click();
    await stable();
    await stable();
    expect(tablePanel(el)).toBeNull();
    expect(document.activeElement?.classList.contains('show-table')).toBe(true);
  });

  it('lists the points of an active overlay with their tooltip values and opens one from the table', async () => {
    const { el, router, stable } = await open(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    await openTable(el, stable);
    const features = tablePanel(el)!.querySelector<HTMLElement>('lx-feature-table')!;
    expect(features.textContent).toContain('Station type');
    expect(row(features, 'Hilltop').textContent).toContain('Synoptic');
    row(features, 'Hilltop').querySelector<HTMLButtonElement>('button.select')!.click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('feature')).toBe('xx-stations/s1');
    expect(el.querySelector('[aria-label="Map feature details"] h2')?.textContent).toContain(
      'Hilltop',
    );
  });

  const overlayCount = async (source: FakeDataSource) => {
    const { el, stable } = await open('/gods-eye?overlays=xx-stations', source);
    await openTable(el, stable);
    const features = tablePanel(el)!.querySelector<HTMLElement>('lx-feature-table')!;
    return features.querySelector('[lxFeatureCount]')!.textContent!.replace(/\s+/g, ' ').trim();
  };

  it('counts the rows of an overlay table in the plural form: several points', async () => {
    expect(await overlayCount(new OverlayDataSource())).toBe('2 points');
  });

  it('counts the rows of an overlay table in the plural form: one point', async () => {
    expect(await overlayCount(new OneFeatureDataSource('point'))).toBe('1 point');
  });

  it('counts the rows of an overlay table in the plural form: one area', async () => {
    expect(await overlayCount(new OneFeatureDataSource('polygon'))).toBe('1 area');
  });

  it('keeps the open table in the link', async () => {
    const { el, router, stable } = await open('/gods-eye');
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBeNull();
    await openTable(el, stable);
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBe('1');
    tablePanel(el)!
      .querySelector<HTMLButtonElement>('button[aria-label="Close the table"]')!
      .click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBeNull();
  });

  it('opens the table from a link', async () => {
    const { el } = await open('/gods-eye?table=1&place=XX1');
    expect(tablePanel(el)).not.toBeNull();
    expect(row(tablePanel(el)!, 'North').textContent).toContain('100 people');
    expect(notice(el)).toBeNull();
  });

  it('shows the map for a table setting it cannot use, and says so', async () => {
    const { el } = await open('/gods-eye?table=maybe');
    expect(tablePanel(el)).toBeNull();
    expect(notice(el)?.textContent).toContain(
      '“maybe” is not a table setting (1); showing the map.',
    );
  });

  it('offers the download for an overlay drawn from tiles, whose features the app never has', async () => {
    const { el, stable } = await open('/gods-eye?overlays=xx-areas', new TiledOverlayDataSource());
    await openTable(el, stable);
    const table = tablePanel(el)!;
    expect(table.textContent).toContain('drawn from map tiles');
    expect(table.querySelector('a[download="xx-areas.geojson"]')).not.toBeNull();
    expect(table.querySelector('lx-feature-table')).toBeNull();
  });

  it('gives the map the place names and the indicator direction, and selects a place asked for from the keyboard', async () => {
    const { map, router, stable } = await open('/gods-eye');
    expect(map().placeName()!('XX2')).toBe('South');
    expect(map().direction()).toBeUndefined();
    map().placeRequested.emit('XX2');
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX2');
  });

  it('describes each overlay to screen readers next to its switch', async () => {
    const { el } = await open('/gods-eye', new OverlayDataSource());
    const about = el.querySelector('#overlay-about-xx-stations');
    expect(about?.textContent?.trim()).toBe(testOverlay().description);
  });
});

describe("God's Eye scheduled trains in the link", () => {
  @Component({ template: '' })
  class OtherPage {}

  async function openTrains(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(timetableCatalog()),
        provideRouter(
          [
            { path: 'gods-eye', component: GodsEyeComponent },
            { path: 'other', component: OtherPage },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, GodsEyeComponent);
    const stable = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const router = TestBed.inject(Router);
    return {
      el: harness.routeNativeElement as HTMLElement,
      router,
      stable,
      clock: TestBed.inject(TimetableClock),
      trains: () => router.parseUrl(router.url).queryParamMap.get('trains'),
      param: (key: string) => router.parseUrl(router.url).queryParamMap.get(key),
    };
  }

  it('switches the trains on from a link and keeps the switch in the link', async () => {
    const { el, stable, clock, trains } = await openTrains('/gods-eye?trains=1');
    expect(clock.enabled()).toBe(true);
    expect(trains()).toBe('1');
    const toggle = () =>
      el.querySelector<HTMLButtonElement>('lx-gods-eye-timetable mat-slide-toggle button')!;
    expect(toggle().getAttribute('aria-checked')).toBe('true');

    toggle().click();
    await stable();
    expect(clock.enabled()).toBe(false);
    expect(trains()).toBeNull();
    toggle().click();
    await stable();
    expect(clock.enabled()).toBe(true);
    expect(trains()).toBe('1');
  });

  it('restores the clock from tdate and ttime and writes it back while the trains are on', async () => {
    const { stable, clock, param, router } = await openTrains(
      '/gods-eye?trains=1&tdate=2026-12-14&ttime=2345',
    );
    expect(clock.chosenDate()).toBe('2026-12-14');
    expect(clock.chosenSeconds()).toBe(23 * 3600 + 45 * 60);
    expect(param('tdate')).toBe('2026-12-14');
    expect(param('ttime')).toBe('2345');

    clock.chosenSeconds.set(8 * 3600 + 5 * 60);
    await stable();
    expect(param('ttime')).toBe('0805');
    expect(param('tdate')).toBe('2026-12-14');

    clock.resetToNow();
    await stable();
    expect(param('ttime')).toBeNull();
    expect(param('tdate')).toBeNull();

    // An invalid value is no clock; the trains off write no clock.
    await router.navigateByUrl('/gods-eye?trains=1&tdate=2026-13-45&ttime=9999');
    await stable();
    expect(clock.chosenDate()).toBeNull();
    expect(clock.chosenSeconds()).toBeNull();
    clock.chosenSeconds.set(3600);
    clock.setEnabled(false);
    await stable();
    expect(param('ttime')).toBeNull();
  });

  it('follows a link without trains, and switches them off when the page goes', async () => {
    const { router, stable, clock, trains } = await openTrains('/gods-eye');
    expect(clock.enabled()).toBe(false);
    expect(trains()).toBeNull();
    clock.setEnabled(true);
    await stable();
    expect(trains()).toBe('1');

    await router.navigateByUrl('/gods-eye?layer=none');
    await stable();
    expect(clock.enabled()).toBe(false);

    clock.setEnabled(true);
    await stable();
    await router.navigateByUrl('/other');
    await stable();
    expect(clock.enabled()).toBe(false);
  });

  describe('UX wave', () => {
    afterEach(() => sessionStorage.clear());

    it('fills at 20 % by default and keeps an older link’s 0.4', async () => {
      const first = await open('/gods-eye?layer=xx-population/population');
      expect(first.map().fillOpacity()).toBe(0.2);
      expect(first.router.parseUrl(first.router.url).queryParamMap.get('opacity')).toBeNull();
      TestBed.resetTestingModule();
      const old = await open('/gods-eye?layer=xx-population/population&opacity=0.4');
      expect(old.map().fillOpacity()).toBe(0.4);
      expect(old.router.parseUrl(old.router.url).queryParamMap.get('opacity')).toBe('0.4');
    });

    it('previews a dragged opacity on the map once per frame and writes the link on release', async () => {
      const { map, page, stable, router } = await open('/gods-eye?layer=xx-population/population');
      const ui = page() as unknown as {
        previewOpacity(v: number): void;
        commitOpacity(v: number): void;
      };
      ui.previewOpacity(0.5);
      ui.previewOpacity(0.6);
      await new Promise((r) => requestAnimationFrame(r));
      await stable();
      expect(map().fillOpacity()).toBe(0.6);
      expect(router.parseUrl(router.url).queryParamMap.get('opacity')).toBeNull();
      ui.commitOpacity(0.65);
      await stable();
      await stable();
      expect(map().fillOpacity()).toBe(0.65);
      expect(router.parseUrl(router.url).queryParamMap.get('opacity')).toBe('0.65');
    });

    it('shows the fill indicator’s source line and opens it in Explore at the same level and period', async () => {
      const { el } = await open('/gods-eye?layer=xx-population/population&period=2024');
      const box = el.querySelector('.layer-source')!;
      expect(box.querySelector('lx-source-chip')?.textContent).toContain('Source:');
      const explore = box.querySelector<HTMLAnchorElement>('a.open-explore')!;
      expect(explore.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^Open .+ in Explore$/);
      const href = explore.getAttribute('href') ?? '';
      expect(href).toContain('/explore?dataset=xx-population&indicator=population');
      expect(href).toContain('period=2024');
    });

    it('hides the layer panel on its key and remembers it for the session', async () => {
      const { el, page, stable } = await open('/gods-eye?layer=xx-population/population');
      expect(el.querySelector('.layers')).not.toBeNull();
      (page() as unknown as { onMapKey(k: string): void }).onMapKey('h');
      await stable();
      expect(el.querySelector('.open-panel')).not.toBeNull();
      expect(sessionStorage.getItem('lx-gods-eye-panel')).toBe('hidden');
      TestBed.resetTestingModule();
      const again = await open('/gods-eye?layer=xx-population/population');
      expect(again.el.querySelector('.open-panel')).not.toBeNull();
      (again.page() as unknown as { onMapKey(k: string): void }).onMapKey('h');
      await again.stable();
      expect(sessionStorage.getItem('lx-gods-eye-panel')).toBeNull();
    });

    it('lists the panel key with the map’s keys and hands the legend highlight to the map', async () => {
      const { map, page, stable } = await open('/gods-eye?layer=xx-population/population');
      expect(
        map()
          .extraKeys()
          .map((k) => k.keys[0]),
      ).toContain('h');
      expect(map().resetView()).toBe(true);
      (page() as unknown as { legendHighlight: { set(v: unknown): void } }).legendHighlight.set({
        kind: 'class',
        index: 0,
      });
      await stable();
      expect(map().highlight()).toEqual({ kind: 'class', index: 0 });
    });
  });
});
