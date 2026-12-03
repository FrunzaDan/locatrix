import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        ...REGIONS.map((r) => ({
          ...r,
          countryCode,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: {},
        })),
        { id: 'XX_11', countryCode, name: 'Alpha', level: 'lau', parentId: 'XX1', codes: {} },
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

async function open(url: string) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: new AnalyticsDataSource() },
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

  it('names a place that has no data for the indicator', async () => {
    const { param, notice } = await open('/analytics?indicator=xx-gdp/gdp&places=XX1,XX_11');
    expect(param('places')).toBe('XX1');
    expect(notice()).toContain('No data for this indicator, left out: Alpha.');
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
    expect(notice()).toContain('“map” is not a tab of this page; showing Compare over time.');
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
    expect(notice()).toContain('GDP has no county values for “1999”; showing 2023 instead.');
  });

  it('defaults the correlation axes and periods when they are missing', async () => {
    const { param, notice } = await open('/analytics?tab=correlation');
    expect(param('x')).toBe('xx-population/population');
    expect(param('xperiod')).toBe('2024');
    expect(param('y')).toBe('xx-gdp/gdp');
    expect(param('yperiod')).toBe('2023');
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

  it('dismisses the message', async () => {
    const { el, notice, stable } = await open('/analytics?places=NOPE');
    el.querySelector<HTMLButtonElement>('.link-notice button')!.click();
    await stable();
    expect(notice()).toBe('');
  });
});
