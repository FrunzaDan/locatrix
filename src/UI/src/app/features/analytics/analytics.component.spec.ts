import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { map, Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { Catalog } from '../../interfaces/catalog';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { IndicatorSelectComponent } from '../../shared/indicators/indicator-select/indicator-select.component';
import { AnalyticsComponent } from './analytics.component';

const REGIONS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `XX${n}`, name: `Region ${n}` }));

/** Testland with eight regions, one municipality, population (2023–2024, also by municipality) and GDP (2022–2023). */
class AnalyticsDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
        testDataset({
          id: 'xx-gdp',
          title: 'GDP by region',
          periods: ['2022', '2023'],
          indicators: [
            {
              ...testDataset().indicators[0],
              id: 'gdp',
              name: 'GDP',
              unit: 'EUR',
              aggregation: 'none',
            },
          ],
        }),
      ]),
    );
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...REGIONS.map((r) => ({
          ...r,
          countryCode,
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
        // prettier-ignore
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', formerIds: ['XX__11'] },
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const gdp = datasetId === 'xx-gdp';
    const geos = gdp ? REGIONS.map((r) => r.id) : ['XX', ...REGIONS.map((r) => r.id), 'XX_11'];
    const periods = gdp ? ['2022', '2023'] : ['2023', '2024'];
    const rows: ObservationsArtifact['rows'] = geos.flatMap((geo, i) =>
      periods.map((period, j) => [gdp ? 'gdp' : 'population', geo, period, (i + 1) * 10 + j * i]),
    );
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}

/**
 * Testland whose municipalities have boundaries too (three of them), with a second dataset published by municipality
 * (doctors), so places can be correlated at either level; GDP stays by region only.
 */
class LevelsDataSource extends AnalyticsDataSource {
  private readonly municipalities = ['XX_11', 'XX_12', 'XX_13'];
  private readonly levelsCatalog: Catalog;

  constructor() {
    super();
    const base = testCatalog([
      testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
      testDataset({
        id: 'xx-gdp',
        title: 'GDP by region',
        periods: ['2022', '2023'],
        indicators: [
          { ...testDataset().indicators[0], id: 'gdp', name: 'GDP', aggregation: 'none' },
        ],
      }),
      // Under its own licence, as a dataset from OpenStreetMap would be (ADR-0018).
      testDataset({
        id: 'xx-doctors',
        title: 'Doctors',
        licence: {
          id: 'ODbL-1.0',
          name: 'Open Database License 1.0',
          url: 'https://opendatacommons.org/licenses/odbl/1-0/',
          commercialUse: 'allowed',
        },
        geoLevels: ['nuts3', 'lau'],
        indicators: [{ ...testDataset().indicators[0], id: 'doctors', name: 'Doctors' }],
      }),
    ]);
    const country = base.countries[0];
    this.levelsCatalog = {
      ...base,
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
        },
      ],
    };
  }

  override catalog(): Observable<Catalog> {
    return of(this.levelsCatalog);
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      map((g) => ({
        ...g,
        entities: [
          ...g.entities.filter((e) => e.level !== 'lau'),
          ...this.municipalities.map((id, i) => ({
            id,
            countryCode,
            name: `Town ${i + 1}`,
            level: 'lau' as const,
            parentId: 'XX1',
          })),
        ],
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    if (datasetId !== 'xx-doctors' && datasetId !== 'xx-population') {
      return super.observations(datasetId);
    }
    const indicator = datasetId === 'xx-doctors' ? 'doctors' : 'population';
    const geos = [...REGIONS.map((r) => r.id), ...this.municipalities];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: geos.flatMap((geo, i) =>
        ['2023', '2024'].map(
          (period, j) =>
            [indicator, geo, period, (i + 1) * (indicator === 'doctors' ? 3 : 7) + j] as const,
        ),
      ),
    });
  }
}

/**
 * Testland's population with a zero (Region 1, 2023), a gap (Region 2 has no 2024 value) and a fall (Region 3), so a
 * computed % change leaves places out and has a negative value.
 */
class ChangeDataSource extends AnalyticsDataSource {
  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return super.observations(datasetId).pipe(
      map((artifact) =>
        datasetId !== 'xx-population'
          ? artifact
          : {
              ...artifact,
              rows: artifact.rows
                .filter(([, geo, period]) => !(geo === 'XX2' && period === '2024'))
                .map((row) =>
                  row[1] === 'XX1' && row[2] === '2023'
                    ? ([row[0], row[1], row[2], 0] as const)
                    : row[1] === 'XX3' && row[2] === '2024'
                      ? ([row[0], row[1], row[2], 1] as const)
                      : row,
                ),
            },
      ),
    );
  }
}

/** Testland where GDP is published per quarter: no lag in years between its periods and the population's. */
class QuarterlyDataSource extends AnalyticsDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        datasets: catalog.datasets.map((d) =>
          d.id === 'xx-gdp' ? { ...d, temporalResolution: 'quarterly' as const } : d,
        ),
      })),
    );
  }
}

/** Municipalities without boundaries in the catalog: a scatter needs no map, so they can still be correlated. */
class NoBoundaryLevelsDataSource extends LevelsDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          levels: c.levels.map((l) => (l.id === 'lau' ? { ...l, hasBoundaries: false } : l)),
        })),
      })),
    );
  }
}

/** Testland whose population carries the resident-population concept (ADR-0057): the dots can be sized by it. */
class ConceptDataSource extends AnalyticsDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        datasets: catalog.datasets.map((d) =>
          d.id === 'xx-population'
            ? {
                ...d,
                indicators: d.indicators.map((i) => ({
                  ...i,
                  concept: 'population.resident' as const,
                })),
              }
            : d,
        ),
      })),
    );
  }
}

async function open(url: string, source: LocatrixDataSource = new AnalyticsDataSource()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      // Charts never load in tests (jsdom has no canvas); the URL state does not depend on them.
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      provideRouter(
        [{ path: 'analytics', component: AnalyticsComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, AnalyticsComponent);
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await stable();
  const router = TestBed.inject(Router);
  const el = harness.routeNativeElement as HTMLElement;
  return {
    el,
    router,
    stable,
    param: (name: string) => router.parseUrl(router.url).queryParamMap.get(name),
    chips: () => [...el.querySelectorAll('mat-chip-row')].map((c) => c.textContent?.trim() ?? ''),
    notice: () => el.querySelector('.link-notice')?.textContent ?? '',
    navigate: async (to: string) => {
      await router.navigateByUrl(to);
      await stable();
    },
    pickIndicator: async (index: number, key: string) => {
      const select = harness.fixture.debugElement.queryAll(By.directive(IndicatorSelectComponent))[
        index
      ].componentInstance as IndicatorSelectComponent;
      select.valueChange.emit(key);
      await stable();
    },
  };
}

/** Opens the correlation panel's examples gallery (its cards are drawn only while it is open). */
async function openGallery(el: HTMLElement, stable: () => Promise<void>): Promise<void> {
  const details = el.querySelector<HTMLDetailsElement>('lx-correlation-panel details.examples')!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  await stable();
}

/** Presses the summary of the examples gallery, as a reader opens it again. */
async function pressGallery(el: HTMLElement, stable: () => Promise<void>): Promise<void> {
  el.querySelector<HTMLElement>('lx-correlation-panel details.examples > summary')!.click();
  await stable();
}

/** Clicks a panel's CSV button and returns the downloaded file's lines. */
async function csvOf(el: HTMLElement, panel: string): Promise<string[]> {
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    el.querySelector<HTMLButtonElement>(`${panel} .table-head button`)!.click();
    return (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
  } finally {
    vi.restoreAllMocks();
  }
}

describe('Analytics page URL state', () => {
  // jsdom has no ResizeObserver; the chart directive asks for one even though the charts never load here.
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

  it('writes the default view to the URL', async () => {
    const { param, chips, notice } = await open('/analytics');
    expect(param('tab')).toBe('compare');
    expect(param('indicator')).toBe('xx-population/population');
    expect(param('places')).toBe('XX');
    expect(param('x')).toBeNull();
    expect(chips()).toEqual([expect.stringContaining('Testland')]);
    expect(notice()).toBe('');
  });

  it('restores compared places and the indicator from a link', async () => {
    const { param, chips, el } = await open('/analytics?indicator=xx-gdp/gdp&places=XX3,XX1');
    expect(chips()).toEqual([
      expect.stringContaining('Region 3'),
      expect.stringContaining('Region 1'),
    ]);
    expect(param('places')).toBe('XX3,XX1');
    expect(param('indicator')).toBe('xx-gdp/gdp');
    expect(el.querySelector('lx-compare-panel thead')?.textContent).toContain('Region 3');
  });

  it('drops unknown places and indicators with a short message', async () => {
    const { param, chips, notice } = await open('/analytics?indicator=nope/x&places=NOPE,XX2');
    expect(param('indicator')).toBe('xx-population/population');
    expect(param('places')).toBe('XX2');
    expect(chips()).toEqual([expect.stringContaining('Region 2')]);
    expect(notice()).toContain('Parts of this link could not be used.');
    expect(notice()).toContain('“nope/x” is not an available indicator; showing Population');
    expect(notice()).toContain('Unknown place id left out: NOPE.');
  });

  it('falls back to the country when no requested place is usable', async () => {
    const { param, notice } = await open('/analytics?places=NOPE');
    expect(param('places')).toBe('XX');
    expect(notice()).toContain('NOPE');
  });

  it('keeps the first six places of a longer list and says so', async () => {
    const ids = REGIONS.map((r) => r.id).join(',');
    const { param, chips, notice } = await open(`/analytics?places=${ids}`);
    expect(chips()).toHaveLength(6);
    expect(param('places')).toBe('XX1,XX2,XX3,XX4,XX5,XX6');
    expect(notice()).toContain('At most 6 places can be compared; left out: Region 7, Region 8.');
  });

  it('compares a place linked by a former id and rewrites the link to its current id', async () => {
    const { param, chips, notice } = await open('/analytics?places=XX1,XX__11');
    expect(chips()).toEqual([
      expect.stringContaining('Region 1'),
      expect.stringContaining('Alpha'),
    ]);
    expect(param('places')).toBe('XX1,XX_11');
    expect(notice()).toBe('');
  });

  it('names a place that has no data for the indicator', async () => {
    const { param, notice } = await open('/analytics?indicator=xx-gdp/gdp&places=XX1,XX_11');
    expect(param('places')).toBe('XX1');
    expect(notice()).toContain('No data for this indicator, left out: Alpha.');
  });

  it('says that a chosen place has no value instead of asking for places', async () => {
    // GDP has no values for the country and Region 1, whatever its dataset's levels say.
    class NoValues extends AnalyticsDataSource {
      override catalog(): Observable<Catalog> {
        return super.catalog().pipe(
          map((c) => ({
            ...c,
            datasets: c.datasets.map((d) => ({ ...d, geoLevels: ['country', 'nuts3', 'lau'] })),
          })),
        );
      }
      override observations(datasetId: string): Observable<ObservationsArtifact> {
        return super
          .observations(datasetId)
          .pipe(map((a) => ({ ...a, rows: a.rows.filter(([, geo]) => geo !== 'XX1') })));
      }
    }
    const { el, navigate } = await open('/analytics?indicator=xx-gdp/gdp', new NoValues());
    expect(el.textContent).toContain('None of the places chosen has a value for this indicator.');
    expect(el.textContent).not.toContain('Select one or more places to compare.');
    await navigate('/analytics?tab=compare&indicator=xx-gdp/gdp&places=XX1,XX2');
    expect(el.querySelector('.without-values')?.textContent).toBe(
      'No data for this indicator, left out: Region 1.',
    );
    await navigate('/analytics?tab=compare&indicator=xx-gdp/gdp&places=XX2');
    expect(el.querySelector('.without-values')).toBeNull();
    await navigate('/analytics?tab=compare&indicator=xx-gdp/gdp&places=');
    expect(el.textContent).toContain('Select one or more places to compare.');
  });

  it('does not report places left behind by the user’s own change of indicator', async () => {
    const { param, notice, pickIndicator } = await open(
      '/analytics?indicator=xx-population/population&places=XX1,XX_11',
    );
    expect(param('places')).toBe('XX1,XX_11');
    await pickIndicator(0, 'xx-gdp/gdp');
    expect(param('indicator')).toBe('xx-gdp/gdp');
    expect(param('places')).toBe('XX1');
    expect(notice()).toBe('');
  });

  it('falls back from an unknown tab with a message', async () => {
    const { param, el, notice } = await open('/analytics?tab=map&places=XX1');
    expect(param('tab')).toBe('compare');
    expect(param('places')).toBe('XX1');
    expect(el.querySelector('lx-compare-panel')).not.toBeNull();
    expect(notice()).toContain('“map” is not a tab of this page; showing Over time.');
  });

  it('restores a correlation and replaces a period without data by the latest one', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-gdp/gdp&xperiod=1999&y=xx-population/population&yperiod=2023',
    );
    expect(el.querySelector('lx-correlation-panel')).not.toBeNull();
    expect(param('x')).toBe('xx-gdp/gdp');
    expect(param('xperiod')).toBe('2023');
    expect(param('y')).toBe('xx-population/population');
    expect(param('yperiod')).toBe('2023');
    expect(el.textContent).toContain('GDP (2023)');
    expect(el.textContent).toContain('Population (2023)');
    expect(el.textContent).toContain('Pearson r');
    // The level's name comes from the catalog ("Region" in Testland), never a hard-coded "county".
    expect(notice()).toContain('GDP has no region values for “1999”; showing 2023 instead.');
    expect(param('level')).toBe('nuts3');
  });

  it('defaults the correlation axes and periods when they are missing', async () => {
    const { param, notice } = await open('/analytics?tab=correlation');
    expect(param('x')).toBe('xx-population/population');
    // Population goes on to 2024, GDP ends in 2023: the newest year both have (ADR-0101).
    expect(param('xperiod')).toBe('2023');
    expect(param('y')).toBe('xx-gdp/gdp');
    expect(param('yperiod')).toBe('2023');
    expect(param('level')).toBe('nuts3');
    expect(notice()).toBe('');
  });

  it('reports an unknown axis indicator', async () => {
    const { param, notice } = await open('/analytics?tab=correlation&x=xx-population/nope');
    expect(param('x')).toBe('xx-population/population');
    expect(notice()).toContain('“xx-population/nope” is not an available indicator for the X axis');
  });

  it('keeps each tab’s parameters when switching tabs', async () => {
    const { param, el, stable } = await open('/analytics?places=XX1,XX2');
    const tabs = el.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs[1].click();
    await stable();
    expect(param('tab')).toBe('correlation');
    expect(param('places')).toBe('XX1,XX2');
    expect(param('x')).toBe('xx-population/population');

    tabs[0].click();
    await stable();
    expect(param('tab')).toBe('compare');
    expect(param('places')).toBe('XX1,XX2');
    expect(param('x')).toBe('xx-population/population');
  });

  it('rewrites the URL in place and follows a navigation to another state (back / forward)', async () => {
    const { router, chips, param, el, stable, navigate } = await open('/analytics?places=XX1,XX2');
    const navigateSpy = vi.spyOn(router, 'navigate');
    const remove = el.querySelector<HTMLButtonElement>('button[aria-label="Remove Region 1"]')!;
    remove.click();
    await stable();
    expect(param('places')).toBe('XX2');
    expect(navigateSpy).toHaveBeenCalledWith([], expect.objectContaining({ replaceUrl: true }));

    await navigate('/analytics?places=XX4&tab=compare');
    expect(chips()).toEqual([expect.stringContaining('Region 4')]);
    await navigate('/analytics?tab=correlation&x=xx-gdp/gdp');
    expect(el.querySelector('lx-correlation-panel')).not.toBeNull();
    expect(param('x')).toBe('xx-gdp/gdp');
    expect(param('places')).toBeNull();

    // Back to a compare link while the correlation tab is shown: the old compare state must not win.
    await navigate('/analytics?places=XX5,XX6&x=xx-gdp/gdp');
    expect(el.querySelector('lx-compare-panel')).not.toBeNull();
    expect(chips()).toEqual([
      expect.stringContaining('Region 5'),
      expect.stringContaining('Region 6'),
    ]);
    expect(param('tab')).toBe('compare');
    expect(param('places')).toBe('XX5,XX6');
    expect(param('x')).toBe('xx-gdp/gdp');
  });

  it('follows a new link on the same tab instead of restoring the previous places', async () => {
    const { chips, param, navigate } = await open('/analytics?tab=compare&places=XX1');
    await navigate('/analytics?places=XX4&utm=ignored');
    expect(chips()).toEqual([expect.stringContaining('Region 4')]);
    expect(param('places')).toBe('XX4');
    expect(param('tab')).toBe('compare');
    expect(param('utm')).toBeNull();
  });

  it('keeps an empty comparison when the user removes every place', async () => {
    const { el, param, chips, stable, navigate } = await open('/analytics?places=XX1');
    el.querySelector<HTMLButtonElement>('button[aria-label="Remove Region 1"]')!.click();
    await stable();
    expect(chips()).toEqual([]);
    expect(param('places')).toBe('');
    expect(el.textContent).toContain('Select one or more places to compare.');

    await navigate('/analytics?places=');
    expect(chips()).toEqual([]);
  });

  it('correlates the places of a level both indicators share, from the link', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors&level=lau',
      new LevelsDataSource(),
    );
    expect(param('level')).toBe('lau');
    expect(el.querySelector('lx-correlation-panel th')?.textContent).toContain('Municipality');
    expect(el.textContent).toContain('across 3 places, by municipality');
    expect(notice()).toBe('');
  });

  it('offers example questions as links that set the view, and shows the example’s notes', async () => {
    const { param, el, stable, navigate, notice } = await open(
      '/analytics?tab=correlation',
      new LevelsDataSource(),
    );
    const links = () => [
      ...el.querySelectorAll<HTMLAnchorElement>('lx-correlation-panel a.example'),
    ];
    const lookFor = () => el.querySelector('lx-correlation-panel .look-for');
    await openGallery(el, stable);
    // The example whose dataset is not in the catalog is not offered.
    expect(links()).toHaveLength(1);
    expect(links()[0].textContent).toContain('Doctors where people live');
    expect(links()[0].textContent).toContain('Do towns with more people have more doctors?');
    expect(links()[0].textContent).toContain('Municipality');
    expect(lookFor()).toBeNull();
    const places = param('places');

    links()[0].click();
    await stable();
    expect(param('tab')).toBe('correlation');
    expect(param('x')).toBe('xx-population/population');
    expect(param('xperiod')).toBe('2023');
    expect(param('y')).toBe('xx-doctors/doctors');
    expect(param('yperiod')).toBe('2024');
    expect(param('level')).toBe('lau');
    // The compare tab's parameters are kept.
    expect(param('places')).toBe(places);
    expect(notice()).toBe('');
    expect(el.textContent).toContain('across 3 places, by municipality');
    expect(lookFor()?.textContent).toContain('Doctors where people live');
    expect(lookFor()?.textContent).toContain('The towns far from the line.');
    expect(lookFor()?.textContent).toContain('Doctors are counted where they work.');
    // The list closes on the choice; opened again, it marks the example, whose name was said.
    expect(el.querySelector('lx-correlation-panel details.unfolded')).toBeNull();
    expect(el.querySelector('lx-correlation-panel .chosen')?.textContent).toBe(
      'Doctors where people live',
    );
    await pressGallery(el, stable);
    expect(links()[0].getAttribute('aria-current')).toBe('true');

    // Any change to the view leaves the example: its notes go.
    await navigate(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2023&level=lau',
    );
    expect(lookFor()).toBeNull();
    expect(links()[0].getAttribute('aria-current')).toBeNull();
  });

  it('reads the chart in words, with the rank correlation, from the values shown', async () => {
    const { el } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors&level=lau',
      new LevelsDataSource(),
    );
    const panel = el.querySelector('lx-correlation-panel')!;
    expect(panel.textContent).toContain('Spearman ρ (ranks)');
    const lines = [...panel.querySelectorAll('.reading-lines li')].map((li) =>
      li.textContent?.trim(),
    );
    // Doctors = 3/7 of the population in every town (fake data): a rising trend that accounts for all differences.
    expect(lines[0]).toMatch(
      /^Along the trend line, Population higher by .+ goes with Doctors higher by/,
    );
    expect(lines[1]).toContain('accounts for 100%');
    expect(panel.querySelector('details.explainer summary')?.textContent).toContain(
      'How to read this chart',
    );
    // "How sure is this pattern?" (ADR-0091): the evidence ladder; three towns are too few, and this build has no
    // relations file, so the controls cannot run.
    const evidence = panel.querySelector('.evidence-block')!;
    expect(evidence.querySelector('h3')?.textContent).toContain('How sure is this pattern?');
    expect(evidence.querySelector('lx-evidence-ladder .grade')?.textContent?.trim()).toBe(
      'Too few places',
    );
    expect(evidence.textContent).toContain('were not published for this level');
    const notes = (await csvOf(el, 'lx-correlation-panel')).filter((l) => l.startsWith('#,'));
    expect(notes.join('\n')).toMatch(/Spearman rho = 1\.0000/);
    expect(notes.join('\n')).toContain('Trend line (least squares): Y = ');
  });

  it('correlates three indicators on the 3D tab, keeping X, Y and the level of the 2D tab', async () => {
    // jsdom draws no WebGL: the chart says so and the table carries the values.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { param, el, notice, navigate, stable } = await open(
      '/analytics?tab=correlation3d&x=xx-population/population&y=xx-doctors/doctors&level=nuts3',
      new LevelsDataSource(),
    );
    vi.restoreAllMocks();
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Correlation (3D)',
    );
    // Z defaults to an indicator of a third dataset that shares the level.
    expect(param('z')).toBe('xx-gdp/gdp');
    // The evidence ladder is on the 2D tab only (relations wave).
    expect(el.querySelector('.evidence-block')).toBeNull();
    expect(param('zperiod')).toBe('2023');
    expect(notice()).toBe('');
    const panel = el.querySelector('lx-correlation-panel')!;
    expect(panel.textContent).toContain('Z axis (third indicator)');
    expect(panel.textContent).toContain('Pearson r (X, Y)');
    expect(panel.textContent).toContain('R² from X');
    expect(panel.querySelector('lx-scatter3d-chart')?.textContent).toContain(
      'This browser cannot draw 3D charts',
    );
    expect(panel.querySelectorAll('th')).toHaveLength(4);
    // Only the examples with a third indicator are offered here.
    await openGallery(el, stable);
    const examples = [...panel.querySelectorAll('a.example')].map((a) => a.textContent ?? '');
    expect(examples).toEqual([expect.stringContaining('Doctors, people and GDP')]);
    const lines = await csvOf(el, 'lx-correlation-panel');
    expect(lines[0]).toBe(
      'geo_id,region,Population (2024) [persons],Doctors (2024) [persons],GDP (2023) [persons]',
    );
    expect(lines.join('\n')).toContain('R² of Y on X = ');

    // The 2D tab keeps X, Y and the level, and passes Z through for the way back.
    await navigate(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2024&level=nuts3&z=xx-gdp/gdp&zperiod=2023',
    );
    expect(param('x')).toBe('xx-population/population');
    expect(param('z')).toBe('xx-gdp/gdp');
    expect(param('zperiod')).toBe('2023');
    expect(el.querySelector('lx-scatter3d-chart')).toBeNull();
  });

  it('falls back from an unknown third indicator on the 3D tab, saying so', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { param, notice } = await open(
      '/analytics?tab=correlation3d&x=xx-population/population&y=xx-doctors/doctors&z=nope/z',
      new LevelsDataSource(),
    );
    vi.restoreAllMocks();
    expect(param('z')).toBe('xx-gdp/gdp');
    expect(notice()).toContain('“nope/z” is not an available indicator for the Z axis');
  });

  it('switches the level with the toggle; a level the indicators do not share is disabled', async () => {
    const { param, el, stable, pickIndicator } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors',
      new LevelsDataSource(),
    );
    expect(param('level')).toBe('nuts3');
    const toggle = (name: string) =>
      [...el.querySelectorAll<HTMLElement>('lx-correlation-panel mat-button-toggle')].find((t) =>
        t.textContent?.includes(name),
      )!;
    toggle('Municipality').querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    expect(param('level')).toBe('lau');
    expect(el.textContent).toContain('by municipality');

    // GDP is published by region only: the level falls back without a message (the user's own change).
    await pickIndicator(0, 'xx-gdp/gdp');
    expect(param('level')).toBe('nuts3');
    expect(toggle('Municipality').querySelector('button')!.disabled).toBe(true);
    // Why, in words next to the toggle (not in a hover-only title on the disabled option).
    const group = el.querySelector<HTMLElement>(
      'lx-correlation-panel mat-button-toggle-group.level-toggle',
    )!;
    expect(group.querySelector('[title]')).toBeNull();
    expect(
      el.querySelector(`#${group.getAttribute('aria-describedby')}`)?.textContent?.trim(),
    ).toBe('The two indicators are not both published by municipality.');
    expect(el.querySelector('.link-notice')?.textContent ?? '').toBe('');
  });

  it('opens at a level where the indicator itself has values, not only its dataset', async () => {
    class NoRegions extends LevelsDataSource {
      override observations(datasetId: string): Observable<ObservationsArtifact> {
        return super
          .observations(datasetId)
          .pipe(
            map((a) =>
              datasetId === 'xx-doctors'
                ? { ...a, rows: a.rows.filter(([, geo]) => geo.startsWith('XX_')) }
                : a,
            ),
          );
      }
    }
    const pair = '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors';
    const { el, param, notice } = await open(pair, new NoRegions());
    expect(param('level')).toBe('lau');
    expect(notice()).toBe('');
    expect(el.querySelector('.level-hint')?.textContent).toContain('region');
    expect(el.querySelectorAll('lx-correlation-table tbody tr').length).toBe(3);
    TestBed.resetTestingModule();
    const asked = await open(`${pair}&level=nuts3`, new NoRegions());
    expect(asked.param('level')).toBe('lau');
    expect(asked.notice()).toContain('not both published by region; showing municipality instead');
  });

  it('sorts the table by name in the country’s order', async () => {
    class Accented extends AnalyticsDataSource {
      override geography(countryCode: string): Observable<GeographyArtifact> {
        const names: Record<string, string> = { XX1: 'Zalău', XX2: 'Șona', XX3: 'Sebeș' };
        return super.geography(countryCode).pipe(
          map((g) => ({
            ...g,
            entities: g.entities.map((e) => ({ ...e, name: names[e.id] ?? e.name })),
          })),
        );
      }
    }
    const { el } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-gdp/gdp&level=nuts3',
      new Accented(),
    );
    const names = [...el.querySelectorAll('lx-correlation-table tbody a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(names.slice(-3)).toEqual(['Sebeș', 'Șona', 'Zalău']);
  });

  it('falls back from a level that is not shared or not known, saying which', async () => {
    const shared = await open(
      '/analytics?tab=correlation&x=xx-gdp/gdp&y=xx-population/population&level=lau',
      new LevelsDataSource(),
    );
    expect(shared.param('level')).toBe('nuts3');
    expect(shared.notice()).toContain(
      'The two indicators are not both published by municipality; showing region instead.',
    );
    TestBed.resetTestingModule();

    const unknown = await open('/analytics?tab=correlation&level=planet');
    expect(unknown.param('level')).toBe('nuts3');
    expect(unknown.notice()).toContain(
      '“planet” is not an available level of places; showing region instead.',
    );
  });

  it('ends the correlation CSV with r, the level and both datasets’ sources and licences', async () => {
    const { el } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors&level=lau',
      new LevelsDataSource(),
    );
    const lines = await csvOf(el, 'lx-correlation-panel');
    expect(lines[0]).toBe(
      'geo_id,municipality,Population (2024) [persons],Doctors (2024) [persons]',
    );
    expect(lines.filter((l) => !l.startsWith('#,'))).toHaveLength(4);
    const notes = lines.filter((l) => l.startsWith('#,')).join('\n');
    expect(notes).toMatch(/Pearson r = [-\d.]+; n = 3; places: by municipality/);
    expect(notes).toContain('Dataset “Population by region” (xx-population)');
    // The owner's rule (2026-12-03): a CSV mixing an ODbL dataset names the ODbL.
    expect(notes).toContain(
      'Dataset “Doctors” (xx-doctors); licence of this data: Open Database License 1.0',
    );
    expect(notes).toContain('not affiliated with or endorsed by the data publishers');
  });

  it('ends the comparison CSV with the dataset’s sources and its own licence', async () => {
    const { el } = await open(
      '/analytics?indicator=xx-doctors/doctors&places=XX1,XX2',
      new LevelsDataSource(),
    );
    const lines = await csvOf(el, 'lx-compare-panel');
    expect(lines[0]).toBe('period,Region 1 (XX1),Region 2 (XX2)');
    const notes = lines.filter((l) => l.startsWith('#,'));
    expect(notes[0]).toBe('#,"Doctors; Doctors (persons)",'); // as wide as the table
    expect(notes.join('\n')).toContain('licence of this data: Open Database License 1.0');
    expect(notes.join('\n')).toContain('attribution: “Source: Test office”');
  });

  it('plots a % change between two periods, marked as computed everywhere it shows', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xfrom=2023&xperiod=2024&y=xx-gdp/gdp&yperiod=2023',
    );
    expect(param('xfrom')).toBe('2023');
    expect(param('xperiod')).toBe('2024');
    expect(notice()).toBe('');
    const panel = el.querySelector('lx-correlation-panel')!;
    expect(panel.querySelector('th')?.parentElement?.textContent).toContain(
      'Population, % change 2023–2024 (computed)',
    );
    const lines = [...panel.querySelectorAll('.reading-lines li')].map(
      (li) => li.textContent ?? '',
    );
    expect(lines[0]).toBe(
      'X axis: the % change of Population from 2023 to 2024, computed by Clar from the published values of both periods as (b − a) / a × 100 (a = 2023, b = 2024). It is not a value the source publishes.',
    );
    // Region 1 grew from 20 to 21: +5 %.
    expect(panel.querySelector('tbody')?.textContent).toContain('5.0 %');
    const csv = await csvOf(el, 'lx-correlation-panel');
    expect(csv[0]).toBe(
      'geo_id,region,"Population, % change 2023–2024 (computed) [percent]",GDP (2023) [EUR],Population (2023) [persons],Population (2024) [persons],x_input_flags',
    );
    expect(csv.find((l) => l.startsWith('XX1,'))).toBe('XX1,Region 1,5,10,20,21,');
    expect(csv.join('\n')).toContain(
      'X axis: computed by Clar from published values, not published by the source: % change of Population (xx-population/population) from 2023 (a) to 2024 (b) = (b − a) / a × 100; left out: 0 places with a value in only one period, 0 places with a 2023 value of 0 or below',
    );
  });

  it('says how many places a % change leaves out, and why', async () => {
    const { el } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xfrom=2023&xperiod=2024&y=xx-gdp/gdp&yperiod=2023',
      new ChangeDataSource(),
    );
    const caveats = el.querySelector('lx-correlation-panel .caveats')?.textContent ?? '';
    expect(caveats).toContain(
      'Left out of the % change of Population: 1 place with a value in only one of the two periods.',
    );
    expect(caveats).toContain(
      'Left out of the % change of Population: 1 place whose 2023 value is 0 or below (a % change needs a base above 0).',
    );
    expect(el.textContent).toContain('across 6 places, by region');
  });

  it('falls back from a start period that is not before the end, saying so', async () => {
    const { param, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xfrom=2024&xperiod=2024',
    );
    expect(param('xfrom')).toBe('2023');
    expect(notice()).toContain(
      'The % change of Population needs a start period before 2024 with region values; “2024” is not one, showing the change from 2023 instead.',
    );
  });

  it('switches an axis to a % change and back with its controls', async () => {
    const { param, el, stable } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023',
    );
    const changeOption = el.querySelectorAll<HTMLElement>(
      'lx-correlation-panel fieldset.axis mat-button-toggle',
    )[1];
    expect(changeOption.textContent).toContain('% change (computed)');
    changeOption.querySelector('button')!.click();
    await stable();
    // The earliest period is the start; the end moves to the latest so the change spans two periods.
    expect(param('xfrom')).toBe('2023');
    expect(param('xperiod')).toBe('2024');
    el.querySelectorAll<HTMLElement>('lx-correlation-panel fieldset.axis mat-button-toggle')[0]
      .querySelector('button')!
      .click();
    await stable();
    expect(param('xfrom')).toBeNull();
  });

  it('draws a log axis when every value is above 0, and r is of the logarithms', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-gdp/gdp&logx=1&logy=1',
    );
    expect(param('logx')).toBe('1');
    expect(param('logy')).toBe('1');
    expect(notice()).toBe('');
    expect(el.querySelector('lx-correlation-panel .reading-lines')?.textContent).toContain(
      'On the log scale of X and Y, r, R², the trend line and the places named are computed on the logarithms',
    );
    const csv = await csvOf(el, 'lx-correlation-panel');
    expect(csv.join('\n')).toContain('Log scale on X and Y: r, R², the trend line');
  });

  it('turns a log axis off where a value is 0 or below, or the setting is unknown, saying why', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xfrom=2023&xperiod=2024&y=xx-gdp/gdp&logx=1&logy=yes',
      new ChangeDataSource(),
    );
    expect(param('logx')).toBeNull();
    expect(param('logy')).toBeNull();
    expect(notice()).toContain(
      'A log scale on the X axis needs every value above 0 (0 or less at 1 place). Showing a linear axis instead.',
    );
    expect(notice()).toContain(
      '“yes” is not an available log scale setting for the Y axis; showing a linear axis instead.',
    );
    const box = el.querySelectorAll<HTMLElement>(
      'lx-correlation-panel fieldset.axis mat-checkbox',
    )[0];
    expect(box.querySelector('input')!.disabled).toBe(true);
    expect(el.querySelector('#correlation-log-hint-x')?.textContent).toContain(
      '(0 or less at 1 place)',
    );
  });

  it('shifts Y’s period by a lag and shows r for every feasible lag', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2024&y=xx-gdp/gdp&lag=-1',
    );
    expect(param('lag')).toBe('-1');
    expect(param('yperiod')).toBe('2023');
    expect(notice()).toBe('');
    const rows = [...el.querySelectorAll('lx-correlation-panel .lag-table tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()),
    );
    expect(rows.map((r) => r.slice(0, 3))).toEqual([
      ['−2 years', '2022', '8'],
      ['−1 year', '2023', '8'],
    ]);
    expect(
      el
        .querySelector('lx-correlation-panel .lag-table tr.chosen button')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    const csv = await csvOf(el, 'lx-correlation-panel');
    expect(csv.join('\n')).toContain("Lag: Y's period = X's period −1 year");
    expect(csv.join('\n')).toMatch(/k = -2; 2022; n = 8; r = /);
  });

  it('falls back from a lag Y has no period for, and refuses one where the periods are not years', async () => {
    const far = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2024&y=xx-gdp/gdp&lag=5',
    );
    expect(far.param('lag')).toBe('-1');
    expect(far.notice()).toContain(
      '“5” is not an available lag between the periods of X and Y; showing −1 year instead.',
    );
    TestBed.resetTestingModule();

    const quarterly = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-gdp/gdp&lag=1',
      new QuarterlyDataSource(),
    );
    expect(quarterly.param('lag')).toBeNull();
    expect(quarterly.notice()).toContain(
      "The link's lag (“1”) is not used. A lag needs both indicators published per year.",
    );
  });

  it('sizes dots by the population the catalog marks as one, with a key', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-gdp/gdp&y=xx-population/population&size=1',
      new ConceptDataSource(),
    );
    expect(param('size')).toBe('1');
    expect(notice()).toBe('');
    const key = el.querySelector('lx-correlation-panel .size-key');
    // X is GDP of 2023: the population of 2023 sizes the dots.
    expect(key?.textContent).toContain('Dot area: Population (2023)');
    expect(key?.querySelectorAll('circle').length).toBeGreaterThan(0);
    const csv = await csvOf(el, 'lx-correlation-panel');
    expect(csv[0]).toContain('Population (2023) [persons]');
  });

  it('says why dots cannot be sized when no indicator carries a population concept', async () => {
    const { param, notice, el } = await open(
      '/analytics?tab=correlation&x=xx-gdp/gdp&y=xx-population/population&size=1',
    );
    expect(param('size')).toBeNull();
    expect(notice()).toContain(
      'Dots cannot be sized by population. No population indicator is published by region.',
    );
    expect(el.querySelector('#correlation-size-hint')?.textContent).toContain(
      'No population indicator is published by region.',
    );
  });

  it('correlates a level without boundaries, and never one with fewer than three places', async () => {
    const { param, el, notice } = await open(
      '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors&level=lau',
      new NoBoundaryLevelsDataSource(),
    );
    expect(param('level')).toBe('lau');
    expect(notice()).toBe('');
    expect(el.textContent).toContain('across 3 places, by municipality');
    const toggles = [
      ...el.querySelectorAll('lx-correlation-panel .level-toggle mat-button-toggle'),
    ];
    expect(toggles.map((t) => t.textContent?.trim())).toEqual(['Region', 'Municipality']);
  });

  it('keeps the 2D-only options in the link on the 3D tab and applies log scales there', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { param, el, notice } = await open(
      '/analytics?tab=correlation3d&x=xx-population/population&y=xx-doctors/doctors&level=nuts3&logx=1&lag=1&size=1&zfrom=2022',
      new LevelsDataSource(),
    );
    vi.restoreAllMocks();
    expect(param('lag')).toBe('1');
    expect(param('size')).toBe('1');
    expect(param('logx')).toBe('1');
    expect(param('zfrom')).toBe('2022');
    expect(notice()).toBe('');
    const panel = el.querySelector('lx-correlation-panel')!;
    expect(panel.textContent).toContain('on the Correlation (2D) tab only');
    expect(panel.querySelector('.reading-lines')?.textContent).toContain(
      'Z axis: the % change of GDP from 2022 to 2023, computed by Clar',
    );
  });

  it('dismisses the message', async () => {
    const { el, notice, stable } = await open('/analytics?places=NOPE');
    el.querySelector<HTMLButtonElement>('.link-notice button')!.click();
    await stable();
    expect(notice()).toBe('');
  });
});
