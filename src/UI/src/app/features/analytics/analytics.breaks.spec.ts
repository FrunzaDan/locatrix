import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { BrokenSeries } from '../../testing/broken-series';
import { provideFakeData } from '../../testing/fake-data-source';
import { AnalyticsComponent } from './analytics.component';

/** A % change on an axis across a break in the series (ADR-0106). */
describe('Correlation change axis across a break in the series', () => {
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

  async function open(from: string, source = new BrokenSeries()) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      `/analytics?tab=correlation&x=xx-frost/frost&xperiod=2025&xfrom=${from}` +
        '&y=xx-population/population&yperiod=2025&level=nuts3',
      AnalyticsComponent,
    );
    const stable = async () => {
      for (let i = 0; i < 4; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const el = harness.routeNativeElement as HTMLElement;
    return {
      el,
      stable,
      text: () => el.textContent!.replace(/\s+/g, ' '),
      rows: () => el.querySelectorAll('lx-correlation-panel table tbody tr').length,
      pick: () =>
        [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
          b.textContent?.includes('Compare from 2023'),
        ),
    };
  }

  it('leaves every place out, says why, and offers the first year of the new method', async () => {
    const page = await open('2022');
    expect(page.rows()).toBe(0);
    expect(page.text()).toContain('the method changed in 2023');
    page.pick()!.click();
    await page.stable();
    expect(page.rows()).toBe(5);
    expect(page.pick()).toBeUndefined();
    expect(page.text()).not.toContain('the method changed in 2023');
  });

  it('keeps the places measured as before, and counts the others under the chart', async () => {
    const page = await open('2022', new BrokenSeries(['XX1', 'XX2', 'XX3', 'XX4']));
    expect(page.rows()).toBe(4);
    expect(page.text()).toContain('Left out of the % change of Frost days: 1 place.');
  });
});
