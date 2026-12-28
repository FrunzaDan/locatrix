import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { TEST_TRACKS } from '../../../testing/test-timetable';
import { provideFakeData } from '../../../testing/fake-data-source';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import {
  TIMETABLE_SEGMENTS_LAYER,
  TIMETABLE_TRAINS_LAYER,
  TimetableClock,
} from './timetable-clock.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';

async function clock(published = true, tracks = false): Promise<TimetableClock> {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(published ? timetableCatalog(tracks) : undefined)],
  });
  const store = TestBed.inject(CatalogStore);
  const service = TestBed.inject(TimetableClock);
  TestBed.tick();
  expect(store.country()?.code).toBe('XX');
  return service;
}

describe('TimetableClock', () => {
  it('loads nothing until asked and nothing where no timetable is published', async () => {
    const none = await clock(false);
    none.setEnabled(true);
    TestBed.tick();
    expect(none.available()).toBe(false);
    expect(none.timetable()).toBeNull();
    expect(none.layers()).toEqual([]);
  });

  it('starts today in the timetable zone, kept within its validity', async () => {
    const c = await clock();
    c.now.set(new Date('2026-12-05T10:00:00Z'));
    c.want();
    TestBed.tick();
    expect(c.timetable()?.period).toBe('2026-2027');
    expect(c.date()).toBe('2026-12-13');
    expect(c.todayOutside()).toBe(true);
    expect(c.timeText()).toBe('12:00');
  });

  it('draws the trains under way as a dashed segment layer and a point layer, and lists them', async () => {
    const c = await clock();
    c.setEnabled(true);
    c.chosenDate.set('2026-12-14');
    c.chosenSeconds.set(5400);
    TestBed.tick();
    const [segments, points] = c.layers();
    expect([segments.id, segments.kind, segments.dashed, segments.noCard]).toEqual([
      TIMETABLE_SEGMENTS_LAYER,
      'line',
      true,
      true,
    ]);
    expect(points.id).toBe(TIMETABLE_TRAINS_LAYER);
    expect([points.icon, points.headingBy]).toEqual(['train', 'bearing']);
    // The train points are clickable (the follow card), the segments are not.
    expect(points.noCard).toBeUndefined();
    expect('features' in points.data && points.data.features.length).toBe(1);
    expect(
      points.describe(('features' in points.data ? points.data.features[0] : null)!.properties),
    ).toContain('Scheduled position from the timetable, not live');
    expect(c.rows().map((r) => [r.name, ...r.cells])).toEqual([
      ['R 100', 'Rail One', 'Between Alpha and Beta', 'Gamma', 'Yes'],
    ]);
    c.setEnabled(false);
    expect(c.layers()).toEqual([]);
    expect(c.rows()).toEqual([]);
  });

  describe('the tracks', () => {
    const lines = (c: TimetableClock) => {
      const [segments] = c.layers();
      return 'features' in segments.data
        ? segments.data.features.map((f) => f.geometry.coordinates)
        : [];
    };
    const STRAIGHT = [
      [
        [0.2, 0.2],
        [0.6, 0.6],
      ],
    ];

    it('are read once the trains are on the map, credited, and drawn under them', async () => {
      const c = await clock(true, true);
      const read = vi.spyOn(TestBed.inject(LocatrixDataSource), 'timetableTracks');
      c.want();
      TestBed.tick();
      expect(c.timetable()).not.toBeNull();
      expect(read).not.toHaveBeenCalled();
      expect(c.sources().map((s) => s.id)).not.toContain('rails');
      c.setEnabled(true);
      c.chosenDate.set('2026-12-14');
      c.chosenSeconds.set(5400);
      TestBed.tick();
      expect(read).toHaveBeenCalledTimes(1);
      expect(lines(c)).toEqual([TEST_TRACKS.legs[0].line]);
      const [segments] = c.layers();
      expect(segments.attribution).toContain('© Track mappers');
      expect(segments.attribution).toContain('Open Database License 1.0');
      const data = segments.data;
      expect(segments.describe(('features' in data ? data.features[0] : null)!.properties)[0]).toBe(
        'Railway line between Alpha and Beta, as mapped in OpenStreetMap',
      );
      expect(c.sources().map((s) => s.id)).toContain('rails');
      // The next tick moves the train on the same line: the map keeps it.
      const points = c.layers()[1].data;
      c.chosenSeconds.set(5401);
      expect(c.layers()[0].data).toBe(data);
      expect(c.layers()[1].data).not.toBe(points);
    });

    it.each([
      ['fail to load', () => throwError(() => new Error('404'))],
      ['are of another timetable', () => of({ ...TEST_TRACKS, timetable: '20250101-00000000' })],
    ])('leave the straight lines when they %s', async (_, answer) => {
      const c = await clock(true, true);
      vi.spyOn(TestBed.inject(LocatrixDataSource), 'timetableTracks').mockImplementation(answer);
      c.setEnabled(true);
      c.chosenDate.set('2026-12-14');
      c.chosenSeconds.set(5400);
      TestBed.tick();
      expect(c.failed()).toBe(false);
      expect(c.tracks()).toBeNull();
      expect(lines(c)).toEqual(STRAIGHT);
      expect(c.layers()[0].attribution).toBe('');
      expect(c.sources().map((s) => s.id)).not.toContain('rails');
    });
  });

  it('goes back to now', async () => {
    const c = await clock();
    c.want();
    c.chosenDate.set('2027-01-04');
    c.chosenSeconds.set(100);
    c.resetToNow();
    expect([c.chosenDate(), c.chosenSeconds()]).toEqual([null, null]);
  });

  it('plays across midnight into the next date and stops at the validity end (wave B)', async () => {
    const c = await clock();
    c.want();
    TestBed.tick();
    c.chosenDate.set('2026-12-13');
    c.chosenSeconds.set(86000);
    c.advance(800);
    expect(c.date()).toBe('2026-12-14');
    expect(c.seconds()).toBe(400);
    c.chosenDate.set('2027-12-11');
    c.chosenSeconds.set(86000);
    c.speed.set(60);
    c.advance(1000);
    expect(c.date()).toBe('2027-12-11');
    expect(c.seconds()).toBe(86399);
    expect(c.playing()).toBe(false);
  });

  it('plays from the time shown and pauses (stepped under reduced motion)', async () => {
    vi.useFakeTimers();
    try {
      const c = await clock();
      c.want();
      TestBed.tick();
      c.stepped.set(true);
      c.chosenDate.set('2026-12-13');
      c.chosenSeconds.set(3600);
      c.play(60);
      expect(c.playing()).toBe(true);
      vi.advanceTimersByTime(2000);
      expect(c.seconds()).toBeGreaterThanOrEqual(3600 + 60);
      c.pause();
      const at = c.seconds();
      vi.advanceTimersByTime(5000);
      expect(c.seconds()).toBe(at);
      expect(c.playing()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes on playing when the trains are switched off while the city transit uses it', async () => {
    const c = await clock();
    c.setEnabled(true);
    c.shared.set(true);
    TestBed.tick();
    c.play(60);
    c.setEnabled(false);
    expect(c.playing()).toBe(true);
    c.setEnabled(true);
    c.shared.set(false);
    c.setEnabled(false);
    expect(c.playing()).toBe(false);
  });

  it('goes on where it was after the page was hidden, instead of skipping hours', async () => {
    let next: FrameRequestCallback | null = null;
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => ((next = f), 1));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    try {
      const c = await clock();
      c.want();
      TestBed.tick();
      c.stepped.set(false);
      c.chosenDate.set('2026-12-14');
      c.chosenSeconds.set(8 * 3600);
      c.play(60);
      next!(1000);
      expect(c.seconds()).toBe(8 * 3600 + 60);
      // No frames for five minutes: a hidden tab.
      next!(301_000);
      expect(c.seconds()).toBeLessThan(8 * 3600 + 180);
      c.pause();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('takes a date of a field only once it is whole and within the timetable', async () => {
    const c = await clock();
    c.want();
    TestBed.tick();
    c.chosenDate.set('2026-12-28');
    // What Chrome's field gives while 5 January 2027 is typed.
    for (const typed of ['2026-12-05', '2026-01-05', '0002-01-05', '0202-01-05', '']) {
      c.chooseDate(typed);
      expect(c.date()).toBe('2026-12-28');
      expect(c.chosenDate()).toBe('2026-12-28');
    }
    c.chooseDate('2027-01-05');
    expect(c.date()).toBe('2027-01-05');
  });

  it('refreshes "now" for a list just opened, but never a time the reader chose or a clock that plays', async () => {
    const c = await clock();
    const opened = new Date('2026-12-14T06:00:00Z');
    c.now.set(opened);
    c.chosenSeconds.set(3600);
    c.refreshNow();
    expect(c.now()).toBe(opened);
    c.chosenSeconds.set(null);
    c.speed.set(60);
    c.refreshNow();
    expect(c.now()).toBe(opened);
    c.speed.set(0);
    c.refreshNow();
    expect(c.now()).not.toBe(opened);
  });
});
