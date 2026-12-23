import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { BrokenSeries, FROST } from '../../testing/broken-series';
import { provideFakeData } from '../../testing/fake-data-source';
import { ExploreSelection } from './explore-selection.service';
import { ExploreComponent } from './explore.component';

/** A change over time across a break in the series on the Explore page (ADR-0106). */
describe('Explore across a break in the series', () => {
  async function open(query: string, source = new BrokenSeries(), key = 'xx-frost/frost') {
    const [dataset, indicator] = key.split('/');
    const base = `/explore?dataset=${dataset}&indicator=${indicator}&level=nuts3&period=2025`;
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'explore', component: ExploreComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`${base}${query}`, ExploreComponent);
    const stable = async () => {
      for (let i = 0; i < 4; i++) {
        harness.detectChanges();
        await harness.fixture.whenStable();
      }
    };
    await stable();
    const el = harness.routeNativeElement as HTMLElement;
    return {
      el,
      stable,
      show: async (period: string) => {
        harness.routeDebugElement!.injector.get(ExploreSelection).selectPeriod(period);
        await stable();
      },
      text: () => el.textContent!.replace(/\s+/g, ' '),
      maps: () =>
        harness.fixture.debugElement
          .queryAll(By.directive(ChoroplethMapComponent))
          .map((d) => d.componentInstance as ChoroplethMapComponent),
      url: () => TestBed.inject(Router).url,
      pick: () =>
        [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
          b.textContent?.includes('Compare from 2023'),
        ),
    };
  }

  it('maps the published values instead of the change, says why, and compares from the new method', async () => {
    const page = await open('&values=change&from=2022');
    expect(page.maps()[0].values().get('XX1')).toBe(91.85);
    expect(page.text()).toContain('No change from 2022 to 2025 is given');
    page.pick()!.click();
    await page.stable();
    expect(page.url()).toContain('from=2023');
    expect(page.maps()[0].values().get('XX1')).toBeCloseTo((91.85 / 93.74 - 1) * 100, 10);
    expect(page.pick()).toBeUndefined();
    expect(page.text()).not.toContain('the method changed in 2023');
  });

  it('leaves the broken places out of the map and names how many, with the others shown', async () => {
    const page = await open('&values=diff&from=2022', new BrokenSeries(['XX1', 'XX2']));
    expect([...page.maps()[0].values().keys()].sort()).toEqual(['XX1', 'XX2']);
    expect(page.maps()[0].values().get('XX2')).toBeCloseTo(119.69 - 140.7, 10);
    expect(page.text()).toContain('Left out for a change of method: 3 places.');
    expect(page.pick()).toBeDefined();
  });

  it('counts no ranks moved across the break, and says why; within one method it counts them', async () => {
    const page = await open('');
    const race = () =>
      page.el.querySelector('lx-explore-top-bottom')!.textContent!.replace(/\s+/g, ' ');
    await page.show('2024');
    expect(race()).toContain('arrows show ranks moved since 2025');
    await page.show('2022');
    expect(race()).not.toContain('arrows');
    expect(page.el.querySelector('lx-explore-top-bottom .move')).toBeNull();
    expect(race()).toContain('ranks moved since 2024 are not shown: the method changed in 2023');
    await page.show('2021');
    expect(race()).toContain('arrows show ranks moved since 2022');
  });

  it('says beside two periods that share a scale that the method changed between them', async () => {
    const page = await open('&swipe=2021');
    const bar = () => page.el.querySelector('lx-explore-swipe-bar')!.textContent!;
    expect(bar()).toContain(
      'The method changed in 2023, so the values of 2021 and 2025 cannot be compared',
    );
    page.pick()!.click();
    await page.stable();
    expect(page.url()).toContain('swipe=2023');
    expect(bar()).not.toContain('The method changed');
    TestBed.resetTestingModule();
    const population = await open('&swipe=2021', new BrokenSeries(), 'xx-population/population');
    expect(population.el.querySelector('lx-explore-swipe-bar')!.textContent).not.toContain(
      'The method changed',
    );
  });

  it('draws no published values beside a change while two periods are compared', async () => {
    // Both sides across the break: both show their published values.
    const both = await open('&values=change&from=2022&swipe=2023');
    expect(both.maps()[1].values().get('XX1')).toBe(FROST['XX1'][2]);
    TestBed.resetTestingModule();
    // 2021 to 2022 is one method, 2021 to 2025 is not: percentages on the left and days on the right share no scale.
    const one = await open('&values=change&from=2021&swipe=2022');
    expect(one.maps()[0].values().get('XX1')).toBe(91.85);
    expect(one.maps()[1].values().size).toBe(0);
  });
});
