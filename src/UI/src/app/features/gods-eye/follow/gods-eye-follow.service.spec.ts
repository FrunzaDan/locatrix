import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MapPosition, MapView } from '../../../shared/map/choropleth-map/map-types';
import { provideFakeData } from '../../../testing/fake-data-source';
import { TEST_TRACKS } from '../../../testing/test-timetable';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable/timetable-clock.service';
import { FOLLOW_TRAIL_LAYER, GodsEyeFollow } from './gods-eye-follow.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';

/** City transit off: these specs follow trains (the transit service has its own specs). */
const NO_TRANSIT = {
  enabled: () => false,
  vehicles: () => [],
  vehicle: () => null,
  layers: () => [],
};

const VIEW: MapView = { center: [0, 0], zoom: 8, pitch: 0, bearing: 0 };

class FakeMap {
  readonly centred: MapPosition[] = [];
  readonly flown: MapView[] = [];
  centerOn(p: MapPosition): boolean {
    this.centred.push(p);
    return true;
  }
  flyToView(v: MapView): boolean {
    this.flown.push(v);
    return true;
  }
}

async function setup(tracks = false, narrow = false) {
  const map = new FakeMap();
  const currentView = signal<MapView | null>(VIEW);
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(timetableCatalog(tracks)),
      GodsEyeFollow,
      { provide: GodsEyeTransit, useValue: NO_TRANSIT },
      { provide: GodsEyeCamera, useValue: { map: () => map } },
      { provide: GodsEyeLevels, useValue: { currentView } },
      {
        provide: GodsEyePanels,
        useValue: { narrow: () => narrow, fitPadding: () => ({ top: 64, bottom: 464 }) },
      },
    ],
  });
  const clock = TestBed.inject(TimetableClock);
  clock.setEnabled(true);
  clock.chosenDate.set('2026-12-14');
  clock.chosenSeconds.set(5400);
  TestBed.tick();
  await new Promise((r) => setTimeout(r));
  TestBed.tick();
  return { map, currentView, clock, follow: TestBed.inject(GodsEyeFollow) };
}

const REF = { layerId: TIMETABLE_TRAINS_LAYER, featureId: 'Rail One|100|2026-12-14' };

describe('GodsEyeFollow', () => {
  it('lists the trains as vehicles with their stops read from the timetable', async () => {
    const { clock } = await setup();
    const [v] = clock.vehicles();
    expect([v.id, v.kind, v.label, v.operator, v.destination, v.sourceId]).toEqual([
      'Rail One|100|2026-12-14',
      'train',
      'R 100',
      'Rail One',
      'Gamma',
      'src',
    ]);
    expect(v.position).toEqual([0.4, 0.4]);
    expect(v.stops.map((s) => [s.name, s.time, s.position])).toEqual([
      ['Alpha', 3600, [0.2, 0.2]],
      ['Beta', 7200, [0.6, 0.6]],
      ['Gamma', 9000, null],
    ]);
  });

  it('owns the trains layer only, and selects and clears', async () => {
    const { follow } = await setup();
    expect(follow.owns(TIMETABLE_TRAINS_LAYER)).toBe(true);
    expect(follow.owns('some-overlay')).toBe(false);
    expect(follow.selected()).toBeNull();
    follow.select(REF);
    expect(follow.selected()?.label).toBe('R 100');
    expect(follow.running()).toBe(true);
    follow.clear();
    expect(follow.selected()).toBeNull();
  });

  it('keeps the card, saying it does not run, once the clock leaves the vehicle', async () => {
    const { follow, clock } = await setup();
    follow.select(REF);
    expect(follow.selected()).not.toBeNull(); // the page reads it, so it has seen the vehicle
    clock.chosenSeconds.set(80000);
    TestBed.tick();
    expect(follow.running()).toBe(false);
    expect(follow.selected()?.label).toBe('R 100');
    expect(follow.progress()).toBeNull();
  });

  it('flies to the vehicle first and then centres it on every clock change', async () => {
    const { follow, clock, map, currentView } = await setup();
    follow.select(REF);
    follow.toggleFollow();
    TestBed.tick();
    expect(map.flown.map((v) => v.center)).toEqual([[0.4, 0.4]]);
    expect(map.centred).toEqual([]);
    // The flight ends at the vehicle: following goes on with jumps.
    currentView.set({ ...VIEW, center: [0.4, 0.4] });
    TestBed.tick();
    clock.chosenSeconds.set(5700);
    TestBed.tick();
    clock.chosenSeconds.set(6000);
    TestBed.tick();
    expect(map.centred.length).toBe(2);
    expect(follow.following()).toBe(true);
    expect(map.centred[1][0]).toBeGreaterThan(map.centred[0][0]);
  });

  it('keeps the vehicle above its card on a narrow screen, and goes on following', async () => {
    const { follow, clock, map, currentView } = await setup(false, true);
    follow.select(REF);
    follow.toggleFollow();
    TestBed.tick();
    const { center } = map.flown[0];
    // 200 px below the vehicle at zoom 8.
    expect(center[0]).toBeCloseTo(0.4, 5);
    expect(center[1]).toBeCloseTo(0.4 - (200 * 360) / (512 * 2 ** 8), 3);
    currentView.set({ ...VIEW, center });
    TestBed.tick();
    clock.chosenSeconds.set(5700);
    TestBed.tick();
    expect(follow.following()).toBe(true);
    expect(map.centred[0][0]).toBeGreaterThan(center[0]);
  });

  it('stops following when the reader moves the map away, and when the card closes', async () => {
    const { follow, clock, map, currentView } = await setup();
    follow.select(REF);
    follow.toggleFollow();
    TestBed.tick();
    currentView.set({ ...VIEW, center: [0.4, 0.4] });
    TestBed.tick();
    clock.chosenSeconds.set(5700);
    TestBed.tick();
    currentView.set({ ...VIEW, center: [3, 3] });
    TestBed.tick();
    expect(follow.following()).toBe(false);
    const sent = map.centred.length;
    clock.chosenSeconds.set(6000);
    TestBed.tick();
    expect(map.centred.length).toBe(sent);
    follow.toggleFollow();
    follow.clear();
    expect(follow.following()).toBe(false);
  });

  it('closes the card when the vehicle’s layer is switched off', async () => {
    const { follow, clock } = await setup();
    follow.select(REF);
    follow.toggleFollow();
    TestBed.tick();
    expect(follow.selected()).not.toBeNull();
    clock.setEnabled(false);
    TestBed.tick();
    expect(follow.selected()).toBeNull();
    expect(follow.following()).toBe(false);
  });

  describe('from a card', () => {
    const at = (clock: TimetableClock) => [
      clock.enabled(),
      clock.chosenDate(),
      clock.chosenSeconds(),
    ];

    /** The trains off, 07:00 asked for, and a train followed from 09:00 on. */
    async function lend() {
      const { follow, clock } = await setup();
      clock.setEnabled(false);
      clock.chosenSeconds.set(7 * 3600);
      TestBed.tick();
      follow.followFrom(REF, () => {
        clock.setEnabled(true);
        clock.chosenSeconds.set(9 * 3600);
      });
      TestBed.tick();
      expect([follow.picked(), follow.following()]).toEqual([REF, true]);
      expect(at(clock)).toEqual([true, '2026-12-14', 9 * 3600]);
      expect(follow.askedClock()?.seconds).toBe(7 * 3600);
      return { follow, clock };
    }

    it('puts the clock and the switch back when the card closes', async () => {
      const { follow, clock } = await lend();
      follow.clear();
      expect(at(clock)).toEqual([false, '2026-12-14', 7 * 3600]);
      expect(follow.askedClock()).toBeNull();
    });

    it('puts them back after the clock has run', async () => {
      const { follow, clock } = await lend();
      clock.speed.set(60);
      TestBed.tick();
      clock.advance(30);
      TestBed.tick();
      clock.advance(30);
      clock.pause();
      TestBed.tick();
      expect(follow.askedClock()).not.toBeNull();
      follow.clear();
      expect(at(clock)).toEqual([false, '2026-12-14', 7 * 3600]);
    });

    it('keeps a time the reader set meanwhile, also "now" and one set just before closing', async () => {
      for (const seconds of [10 * 3600, null]) {
        const { follow, clock } = await lend();
        clock.chosenSeconds.set(seconds);
        expect(at(clock)[2]).toBe(seconds);
        follow.clear();
        expect(at(clock)).toEqual([false, '2026-12-14', seconds]);
        TestBed.resetTestingModule();
      }
    });

    it('keeps the trains the reader switched on or off meanwhile', async () => {
      const on = await lend();
      on.follow.keepTrains();
      on.follow.clear();
      expect(at(on.clock)).toEqual([true, '2026-12-14', 7 * 3600]);
      TestBed.resetTestingModule();
      const off = await lend();
      off.clock.setEnabled(false);
      TestBed.tick();
      expect(off.follow.picked()).toBeNull();
      expect(at(off.clock)).toEqual([false, '2026-12-14', 7 * 3600]);
    });

    it('leaves trains that were on, and a clock that ran before and was not moved', async () => {
      const { follow, clock } = await setup();
      clock.speed.set(60);
      follow.followFrom(REF, () => clock.setEnabled(true));
      clock.advance(60);
      follow.clear();
      expect(at(clock)).toEqual([true, '2026-12-14', 5460]);
    });
  });

  it('waits while the pointer is down on the map, and goes on after a click', async () => {
    const { follow, clock, map, currentView } = await setup();
    follow.select(REF);
    follow.toggleFollow();
    TestBed.tick();
    currentView.set({ ...VIEW, center: [0.4, 0.4] });
    TestBed.tick();
    follow.held.set(true);
    clock.chosenSeconds.set(5700);
    TestBed.tick();
    expect(map.centred).toEqual([]);
    follow.held.set(false);
    TestBed.tick();
    expect(map.centred.length).toBe(1);
  });

  it('leads the trail along the railway once the tracks are there, building it only at a stop', async () => {
    const { follow, clock } = await setup(true);
    follow.select(REF);
    follow.toggleFollow();
    clock.chosenSeconds.set(7300);
    TestBed.tick();
    const [trail] = follow.layers();
    const feature = ('features' in trail.data ? trail.data.features[0] : null)!;
    expect(feature.geometry.coordinates).toEqual(TEST_TRACKS.legs[0].line);
    expect(trail.describe(feature.properties)[0]).toBe(
      'Stops passed, along the railway line as mapped in OpenStreetMap',
    );
    clock.chosenSeconds.set(7301);
    TestBed.tick();
    expect(follow.layers()[0].data).toBe(trail.data);
  });

  it('draws a dashed trail through the stops passed only while following', async () => {
    const { follow, clock } = await setup();
    follow.select(REF);
    expect(follow.layers()).toEqual([]);
    follow.toggleFollow();
    clock.chosenSeconds.set(7300);
    TestBed.tick();
    const [trail] = follow.layers();
    expect([trail.id, trail.kind, trail.dashed]).toEqual([FOLLOW_TRAIL_LAYER, 'line', true]);
    expect('features' in trail.data && trail.data.features[0].geometry.coordinates).toEqual([
      [0.2, 0.2],
      [0.6, 0.6],
    ]);
    expect(trail.describe({ id: 'x', name: 'x' }).join(' ')).toContain('not live');
    // The next tick keeps every option of the layer, so the map does not draw it again.
    clock.chosenSeconds.set(7301);
    TestBed.tick();
    expect(follow.layers()[0].describe).toBe(trail.describe);
  });
});
