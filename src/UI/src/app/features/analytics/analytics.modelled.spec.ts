import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { ModelledDataSource } from '../../testing/modelled-data';
import { modelledDefaultPeriod } from '../../core/data/indicator-kind';
import { AnalyticsComponent } from './analytics.component';

/** The modelled Testland with a third region, so a correlation has the three places it needs. */
class ThreeRegions extends ModelledDataSource {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...['North', 'South', 'East'].map((name, i) => ({
          id: `XX${i + 1}`,
          countryCode,
          name,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: [],
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return new Observable<ObservationsArtifact>((subscriber) =>
      super.observations(datasetId).subscribe({
        next: (artifact) => {
          // East: one more than South in every row of South.
          const east = artifact.rows
            .filter((r) => r[1] === 'XX2')
            .map((r) => [r[0], 'XX3', r[2], Number(r[3]) + 1] as const);
          subscriber.next({ ...artifact, rows: [...artifact.rows, ...east] });
        },
        error: (e: unknown) => subscriber.error(e),
        complete: () => subscriber.complete(),
      }),
    );
  }
}

/** The period a modelled indicator opens on this year: the one that contains it (ADR-0041). */
const DEFAULT = modelledDefaultPeriod(['2021-2050', '2071-2100'], new Date().getFullYear());

/** Analytics opens a modelled indicator on its default period, as Explore does (ADR-0041), never simply the last. */
describe('Analytics with a modelled indicator', () => {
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

  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new ThreeRegions() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
    const router = TestBed.inject(Router);
    return {
      param: (name: string) => router.parseUrl(router.url).queryParamMap.get(name),
      notice: () =>
        (harness.routeNativeElement as HTMLElement).querySelector('.link-notice')?.textContent ??
        '',
    };
  }

  it('opens a modelled axis of the correlation on the period of this year, an observed one on its latest', async () => {
    expect(DEFAULT).toBe(new Date().getFullYear() <= 2050 ? '2021-2050' : '2071-2100');
    const { param, notice } = await open(
      '/analytics?tab=correlation&x=xx-climate/hot_days_rcp45&y=xx-population/population',
    );
    expect(param('xperiod')).toBe(DEFAULT);
    expect(param('yperiod')).toBe('2024');
    expect(notice()).toBe('');
  });

  it('opens a modelled third axis of the 3D correlation on its default period', async () => {
    const { param } = await open(
      '/analytics?tab=correlation3d&x=xx-population/population&y=xx-climate/hot_days_rcp45&z=xx-climate/hot_days_rcp85',
    );
    expect(param('xperiod')).toBe('2024');
    expect(param('yperiod')).toBe(DEFAULT);
    expect(param('zperiod')).toBe(DEFAULT);
  });

  it('keeps the period a link names, even the last one', async () => {
    const { param } = await open(
      '/analytics?tab=correlation&x=xx-climate/hot_days_rcp85&xperiod=2071-2100&y=xx-population/population',
    );
    expect(param('xperiod')).toBe('2071-2100');
  });

  it('replaces a period without values by the default period, and says so', async () => {
    const { param, notice } = await open(
      '/analytics?tab=correlation&x=xx-climate/hot_days_rcp45&xperiod=1999&y=xx-population/population',
    );
    expect(param('xperiod')).toBe(DEFAULT);
    expect(notice()).toContain('“1999”');
  });
});
