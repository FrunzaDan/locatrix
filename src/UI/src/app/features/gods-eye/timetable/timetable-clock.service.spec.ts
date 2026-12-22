import { TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../../testing/fake-data-source';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import {
  TIMETABLE_SEGMENTS_LAYER,
  TIMETABLE_TRAINS_LAYER,
  TimetableClock,
} from './timetable-clock.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';

async function clock(published = true): Promise<TimetableClock> {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(published ? timetableCatalog() : undefined)],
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
});
