import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { readTransitFeed } from '../../../core/data/transit-feed';
import { provideFakeData } from '../../../testing/fake-data-source';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { TEST_ROUTED_FILE } from '../../../testing/test-transit';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeVehicleCardComponent } from '../follow/gods-eye-vehicle-card.component';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeTrainDay } from '../timetable/train-day/gods-eye-train-day.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from './gods-eye-transit.service';
import { TRANSIT_VEHICLES_LAYER, transitVehicle, vehicleId } from './transit-map';
import { prepareFeed, runningTrips } from './transit-schedule';

// A picked city vehicle on its published route (ADR-0111): its card and its trail.

describe('a city vehicle followed on its route', () => {
  async function open(seconds: number) {
    const prepared = prepareFeed(readTransitFeed(TEST_ROUTED_FILE));
    const transit = {
      enabled: () => true,
      vehicles: () => [],
      modes: () => ['bus', 'tram'],
      layers: () => [],
      vehicle: (id: string) => {
        const run = runningTrips(prepared, '2026-12-14', TestBed.inject(TimetableClock).seconds());
        const found = run.find((r) => vehicleId(prepared.feed, r) === id);
        return found ? transitVehicle(prepared, 'Northtown · NT', 'src', found) : null;
      },
    };
    const map = { centerOn: () => true, flyToView: () => true };
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(timetableCatalog(true)),
        provideRouter([]),
        GodsEyeFollow,
        { provide: GodsEyeTransit, useValue: transit },
        { provide: GodsEyeCamera, useValue: { map: () => map } },
        { provide: GodsEyeLevels, useValue: { currentView: signal(null) } },
        { provide: GodsEyePanels, useValue: { narrow: () => false } },
        { provide: GodsEyeTrainDay, useValue: { byHour: () => false, speedShown: () => 60 } },
      ],
    });
    const clock = TestBed.inject(TimetableClock);
    clock.setEnabled(true);
    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(seconds);
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    const follow = TestBed.inject(GodsEyeFollow);
    follow.select({
      layerId: TRANSIT_VEHICLES_LAYER,
      featureId: 'gtfs-xx-northtown|0|2026-12-14',
    });
    const fixture = TestBed.createComponent(GodsEyeVehicleCardComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, follow };
  }

  it('is placed by its share of the route, and its card says so without the railway’s credit', async () => {
    const { el } = await open(29100);
    expect(el.querySelector('h2')?.textContent).toContain('Bus 1');
    expect(el.querySelector<HTMLElement>('li .mark')?.style.transform).toBe('translateY(50%)');
    expect(el.textContent).toContain('on the route published with the timetable');
    expect(el.textContent).not.toContain('OpenStreetMap');
    expect(el.textContent).not.toContain('Track mappers');
  });

  it('leaves its trail along the route', async () => {
    const { follow } = await open(29500);
    follow.following.set(true);
    TestBed.tick();
    const [trail] = follow.layers();
    const [feature] = 'features' in trail.data ? trail.data.features : [];
    // From Market round the corners to Station, not straight across.
    expect(feature.geometry.coordinates).toHaveLength(6);
    expect(trail.describe(feature.properties)[0]).toBe(
      'Stops passed, along the route published with the timetable',
    );
  });
});
