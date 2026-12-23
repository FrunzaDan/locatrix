import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { transitCatalog } from '../../../testing/test-transit';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeComponent } from '../gods-eye.component';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyeTransit } from './gods-eye-transit.service';
import { TRANSIT_SEGMENTS_LAYER, TRANSIT_VEHICLES_LAYER } from './transit-map';

// Scheduled city transit on God's Eye (wave B, ADR-0074): the link, the files loaded by the box in view, the layers.

describe('GodsEyeTransit', () => {
  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(transitCatalog()),
        provideRouter(
          [{ path: 'gods-eye', component: GodsEyeComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const feedSpy = vi.spyOn(TestBed.inject(LocatrixDataSource), 'transitFeed');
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
    const injector = harness.routeDebugElement!.injector;
    return {
      el: harness.routeNativeElement as HTMLElement,
      stable,
      feedSpy,
      clock: TestBed.inject(TimetableClock),
      transit: injector.get(GodsEyeTransit),
      viewport: injector.get(GodsEyeViewport),
      param: (key: string) => router.parseUrl(router.url).queryParamMap.get(key),
    };
  }

  const layer = (transit: GodsEyeTransit, id: string) => transit.layers().find((l) => l.id === id);
  const features = (transit: GodsEyeTransit, id: string) => {
    const data = layer(transit, id)?.data;
    return data && 'features' in data ? data.features : [];
  };

  it('switches on from the link, loads a city only once it is in view, and draws its vehicles at the clock', async () => {
    const { stable, feedSpy, clock, transit, viewport, param } = await open('/gods-eye?transit=1');
    expect(transit.enabled()).toBe(true);
    expect(param('transit')).toBe('1');
    // The index is loaded, the shared clock's timetable is wanted, but no city is in view yet.
    expect(transit.index()?.feeds.length).toBe(1);
    expect(clock.timetable()).not.toBeNull();
    expect(feedSpy).not.toHaveBeenCalled();

    viewport.box.set([10, 10, 11, 11]);
    await stable();
    expect(feedSpy).not.toHaveBeenCalled();
    expect(transit.cities().map((c) => c.inView)).toEqual([false]);

    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(29100);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(feedSpy).toHaveBeenCalledTimes(1);
    expect(features(transit, TRANSIT_VEHICLES_LAYER).map((f) => f.properties['name'])).toEqual([
      'Bus 1',
      'Tram T2',
    ]);
    expect(features(transit, TRANSIT_SEGMENTS_LAYER).length).toBe(1);
    // The clock's ticks keep the icons' object, as the colours'.
    const { icon, headingBy } = layer(transit, TRANSIT_VEHICLES_LAYER)!;
    expect(headingBy).toBe('bearing');
    expect(icon).toEqual(expect.objectContaining({ property: 'mode', fallback: null }));
    clock.chosenSeconds.set(29110);
    expect(layer(transit, TRANSIT_VEHICLES_LAYER)!.icon).toBe(icon);
    // … and the dashed lines, while no vehicle comes to its next stop: only the points move.
    const lines = layer(transit, TRANSIT_SEGMENTS_LAYER)!.data;
    clock.chosenSeconds.set(29120);
    expect(layer(transit, TRANSIT_SEGMENTS_LAYER)!.data).toBe(lines);
    clock.chosenSeconds.set(29100);
    // Clickable vehicles (the follow card), segments only show a tooltip.
    expect(layer(transit, TRANSIT_VEHICLES_LAYER)?.noCard).toBeUndefined();
    expect(layer(transit, TRANSIT_SEGMENTS_LAYER)?.noCard).toBe(true);
    expect(transit.vehicles().map((v) => [v.label, v.kind, v.operator])).toEqual([
      ['Bus 1', 'transit', 'Northtown · NT'],
      ['Tram T2', 'transit', 'Northtown · NT'],
    ]);
    expect(transit.vehicle('gtfs-xx-northtown|0|2026-12-14')?.destination).toBe('Park');
    expect(transit.cities()[0]).toEqual(expect.objectContaining({ inView: true, vehicles: 2 }));
    expect(viewport.featureLayers().map((l) => l.id)).toContain(TRANSIT_VEHICLES_LAYER);

    // Saturday: the weekday tram does not run. Moving away keeps the file but draws nothing.
    clock.chosenDate.set('2027-01-02');
    await stable();
    expect(features(transit, TRANSIT_VEHICLES_LAYER).length).toBe(1);
    viewport.box.set([10, 10, 11, 11]);
    await stable();
    expect(features(transit, TRANSIT_VEHICLES_LAYER)).toEqual([]);
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(feedSpy).toHaveBeenCalledTimes(1);
    expect(features(transit, TRANSIT_VEHICLES_LAYER).length).toBe(1);
  });

  it('writes the switch and the clock to the link, and keeps the time in it while the clock plays', async () => {
    const { el, stable, clock, transit, param } = await open('/gods-eye');
    expect(transit.enabled()).toBe(false);
    el.querySelector<HTMLButtonElement>('lx-gods-eye-transit mat-slide-toggle button')!.click();
    await stable();
    expect(transit.enabled()).toBe(true);
    expect(param('transit')).toBe('1');
    expect(param('trains')).toBeNull();

    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(29100);
    await stable();
    expect([param('tdate'), param('ttime')]).toEqual(['2026-12-14', '0805']);

    // Playing: the link keeps 08:05 however the clock moves; written once on pause.
    clock.speed.set(60);
    await stable();
    clock.chosenSeconds.set(29400);
    await stable();
    expect(param('ttime')).toBe('0805');
    clock.pause();
    await stable();
    expect(param('ttime')).toBe('0810');

    el.querySelector<HTMLButtonElement>('lx-gods-eye-transit mat-slide-toggle button')!.click();
    await stable();
    expect(transit.enabled()).toBe(false);
    expect(transit.layers()).toEqual([]);
    expect([param('transit'), param('tdate'), param('ttime')]).toEqual([null, null, null]);
  });

  it('follows a link that switches it off', async () => {
    const { stable, transit } = await open('/gods-eye?transit=1');
    expect(transit.enabled()).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/gods-eye?transit=0');
    await stable();
    expect(transit.enabled()).toBe(false);
  });

  it('keeps the shared clock playing until the trains and the transit are both off', async () => {
    const { stable, clock, transit } = await open('/gods-eye?trains=1&transit=1');
    clock.play(60);
    clock.setEnabled(false);
    await stable();
    expect(clock.playing()).toBe(true);
    transit.setEnabled(false);
    expect(clock.playing()).toBe(false);
  });
});
