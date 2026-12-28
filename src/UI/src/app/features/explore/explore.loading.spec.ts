import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, Subject, switchMap, take } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  ObservationPart,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../interfaces/observations';
import { provideFakeData } from '../../testing/fake-data-source';
import { PerYearDataSource } from '../../testing/per-year-data';
import { ExploreComponent } from './explore.component';
import { ExploreSelection } from './explore-selection.service';

/** Each year's file arrives only when the test says so. */
class SlowYears extends PerYearDataSource {
  readonly arrive = new Subject<void>();

  override observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    return this.arrive.pipe(
      take(1),
      switchMap(() => super.observationPart(manifest, part)),
    );
  }
}

async function open() {
  const source = new SlowYears();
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
  await harness.navigateByUrl(
    '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2023&place=XX2',
    ExploreComponent,
  );
  // A year on its way keeps the page unstable: turns of the event loop instead of `whenStable`.
  const turns = async () => {
    for (let i = 0; i < 5; i++) {
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    harness.detectChanges();
  };
  await turns();
  const el = harness.routeNativeElement as HTMLElement;
  const text = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return {
    text,
    busy: () => el.querySelector('lx-geo-value-table .table-scroll')?.getAttribute('aria-busy'),
    arrive: async () => {
      source.arrive.next();
      await turns();
    },
    choose: async (period: string) => {
      harness.routeDebugElement!.injector.get(ExploreSelection).selectPeriod(period);
      await turns();
    },
  };
}

describe('Explore while a year loads', () => {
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

  it('says the first values are loading, not that there are none', async () => {
    const { text, arrive } = await open();
    expect(text('lx-geo-value-table')).toContain('Loading the values…');
    expect(text('lx-geo-value-table')).not.toContain('No values for this selection');
    await arrive();
    expect(text('lx-geo-value-table tbody')).toContain('195 people');
  });

  it('keeps the place’s panel, the bars and the table of the year before until the next is there', async () => {
    const { text, busy, arrive, choose } = await open();
    await arrive();
    expect(text('lx-entity-panel h2')).toBe('South');
    expect(busy()).toBeNull();

    await choose('2022');
    expect(busy()).toBe('true');
    expect(text('lx-geo-value-table tbody')).toContain('195 people');
    expect(text('lx-explore-top-bottom')).toContain('2 regions ranked, 2023');
    // Its own year stays beside the value.
    expect(text('lx-entity-panel')).toContain('· 2023');
    expect(text('lx-entity-panel .value')).toContain('195');

    await arrive();
    expect(busy()).toBeNull();
    expect(text('lx-geo-value-table tbody')).toContain('190 people');
    expect(text('lx-explore-top-bottom')).toContain('2 regions ranked, 2022');
    expect(text('lx-entity-panel')).toContain('· 2022');
  });
});
