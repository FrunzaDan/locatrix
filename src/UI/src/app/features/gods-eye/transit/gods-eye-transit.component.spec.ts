import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { readTransitFeed } from '../../../core/data/transit-feed';
import { provideFakeData, testCatalog } from '../../../testing/fake-data-source';
import type { TransitFeedArtifact } from '../../../interfaces/transit';
import { TEST_ROUTED_FILE, TEST_TRANSIT_FILE, transitCatalog } from '../../../testing/test-transit';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeComponent } from '../gods-eye.component';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';

// The "Scheduled city transit" panel and table (wave B, ADR-0074), in the page that provides their service.

async function render(url: string, published = true, file: TransitFeedArtifact | null = null) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(published ? transitCatalog() : testCatalog()),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  if (file) {
    vi.spyOn(TestBed.inject(LocatrixDataSource), 'transitFeed').mockReturnValue(
      of(readTransitFeed(file)),
    );
  }
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await stable();
  const injector = harness.routeDebugElement!.injector;
  return {
    el: harness.routeNativeElement as HTMLElement,
    stable,
    clock: TestBed.inject(TimetableClock),
    viewport: injector.get(GodsEyeViewport),
    panels: injector.get(GodsEyePanels),
  };
}

describe('GodsEyeTransitComponent', () => {
  it('shows the not-live chip, the clock, the cities in view with their vehicles, the legend and the credits', async () => {
    const { el, stable, clock, viewport } = await render('/gods-eye?transit=1');
    const panel = () => el.querySelector('lx-gods-eye-transit')!;
    expect(panel().textContent).toContain('Scheduled, not live');
    expect(panel().querySelector('[data-testid="transit-none-in-view"]')?.textContent).toContain(
      'No city with a timetable is in view',
    );

    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(29100);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(panel().querySelector('[data-testid="transit-when"]')?.textContent).toContain('08:05');
    const cities = panel().querySelector('[data-testid="transit-cities"]')!;
    expect(cities.textContent).toContain('Northtown · NT');
    expect(cities.textContent).toContain('2 vehicles under way');
    expect(panel().querySelector('[data-testid="transit-loaded"]')?.textContent).toContain(
      'City timetables loaded: 1 of 1',
    );
    const legend = [...panel().querySelectorAll('.legend li')].map((li) => li.textContent?.trim());
    expect(legend.slice(0, 2)).toEqual(['Bus', 'Tram']);
    expect(legend.at(-1)).toContain('Straight line between its two stops, not the route');
    expect(panel().querySelector('lx-source-attribution')).not.toBeNull();

    // A date outside the feed's validity is said.
    clock.chosenDate.set('2027-07-05');
    await stable();
    expect(cities.textContent).toContain('no timetable on this date');
  });

  it('counts the last day’s vehicles still under way after its midnight', async () => {
    const late = { ...TEST_TRANSIT_FILE, trips: [[0, 0, 0, 86_100]] } as TransitFeedArtifact;
    const { el, stable, clock, viewport } = await render('/gods-eye?transit=1', true, late);
    clock.chosenDate.set('2027-07-01');
    clock.chosenSeconds.set(300);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    const cities = () => el.querySelector('[data-testid="transit-cities"]')!.textContent;
    expect(cities()).toContain('1 vehicle under way');
    clock.chosenSeconds.set(3600);
    await stable();
    expect(cities()).toContain('no timetable on this date');
  });

  it('says that the dashed line is the published route in a city that has them', async () => {
    const { el, stable, clock, viewport } = await render(
      '/gods-eye?transit=1',
      true,
      TEST_ROUTED_FILE,
    );
    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(29100);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(el.querySelector('lx-gods-eye-transit .legend li:last-child')?.textContent).toContain(
      'Route between its two stops, as published with the timetable',
    );
  });

  it('lists the vehicles in the table view', async () => {
    const { el, stable, clock, viewport, panels } = await render('/gods-eye?transit=1&table=1');
    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(29100);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(panels.tableOpen()).toBe(true);
    const table = el.querySelector('lx-gods-eye-transit-table')!;
    expect(table.textContent).toContain('Scheduled city transit');
    expect(table.textContent).toContain('Between Market and Station');
    expect(table.textContent).toContain('2 vehicles');
  });

  it('is absent where no city transit is published', async () => {
    const { el } = await render('/gods-eye', false);
    expect(el.querySelector('lx-gods-eye-transit mat-slide-toggle')).toBeNull();
  });
});
