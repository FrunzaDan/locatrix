import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type { TimetableArtifact } from '../../../interfaces/timetable';
import { FakeDataSource, testOverlay } from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { timetable, train } from '../../../testing/timetable-builder';
import { GodsEyeArea } from '../area/gods-eye-area.service';
import type { CoordinatePoint } from '../command/coordinates';
import { LayerShortcuts } from '../finder/layer-shortcuts.service';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTrip } from './gods-eye-trip.service';
import { TRIP_STATIONS_LAYER, TRIP_STRAIGHT_LAYER } from './trip-map';

const NAMES: Readonly<Record<string, string>> = {
  A: 'Ștefănești Nord',
  B: 'Mijloc',
  C: 'Capăt',
  D: 'Departe',
};

/** Trains every hour from A to B, two on to C, and one from C to D on Saturdays only. */
const TIMETABLE: TimetableArtifact = (() => {
  const hours = [6, 7, 8, 9, 10, 11, 12, 13];
  const t = timetable(
    ...hours.map((h) => train(`${h}`, `A ${h}:00 | B ${h}:30`)),
    train('20', 'B 08:40 | C 09:40'),
    train('22', 'B 23:30 | C 24:30'),
    train('30', 'C 12:00 | D 13:00', 32),
  );
  return {
    ...t,
    operators: [{ name: 'Rail', sourceId: 'src', url: 'https://example.org', trains: 1 }],
    stations: t.stations.map((s, i) => ({
      ...s,
      name: NAMES[s.code],
      placeId: s.code === 'A' ? 'XX1' : 'XX2',
      longitude: 0.2 * (i + 1),
      latitude: 0.2,
    })),
  };
})();

class TripDataSource extends FakeDataSource {
  constructor(private readonly longitudes: Readonly<Record<string, number>> = {}) {
    super({
      ...timetableCatalog(),
      overlays: [
        testOverlay({
          id: 'xx-rail-stations',
          title: 'Stations',
          geometry: 'point',
          properties: [{ id: 'code', name: 'Code', kind: 'text' }],
          style: {},
        }),
      ],
    });
  }
  override timetable(): Observable<TimetableArtifact> {
    return of({
      ...TIMETABLE,
      stations: TIMETABLE.stations.map((s) => ({
        ...s,
        longitude: this.longitudes[s.code] ?? s.longitude,
      })),
    });
  }
  override overlay(): Observable<OverlayCollection> {
    return of({
      type: 'FeatureCollection',
      features: Object.entries(NAMES).map(([code, name], i): OverlayFeature => ({
        type: 'Feature',
        id: code,
        properties: { id: code, name, code },
        geometry: { type: 'Point', coordinates: [0.2 * (i + 1), 0.2] },
      })),
    });
  }
}

const open = (query: string, longitudes: Readonly<Record<string, number>> = {}) =>
  openGodsEye(`/gods-eye?${query}`, new TripDataSource(longitudes));
const at = (time: string, more = '') => `tdate=2026-12-14&ttime=${time}${more}`;
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const get = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const rows = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLButtonElement>('[data-testid="trip-list"] .row')].map(text);
const card = (el: HTMLElement) => el.querySelector<HTMLElement>('lx-gods-eye-trip');

describe('a trip by train on God’s Eye', () => {
  it('opens from its link with the next trips, the first one opened, and says what it counts on', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=C'));
    expect(text(get(page.el, 'trip-status'))).toBe(
      'Next trips that leave from 07:00 on 14 Dec 2026.',
    );
    expect(rows(page.el)).toEqual([
      '08:00 → 09:40 1 h 40 min · 1 change R 8, R 20',
      '13:00 → 00:30 11 h 30 min · 1 change arrives on 15 Dec 2026 · R 13, R 22',
    ]);
    const list = text(get(page.el, 'trip-list'));
    expect(list).toContain('08:00 Ștefănești Nord → 08:30 Mijloc R 8 · Rail');
    expect(list).toContain('Change at Mijloc, 10 min between trains');
    expect(text(get(page.el, 'trip-line'))).toContain('they are not the track');
    const all = text(card(page.el));
    for (const said of [
      'Scheduled, not live',
      'at least 5 minutes',
      'no walking from one station of a city to another',
      'no prices and no free seats',
      'check with the operator',
    ]) {
      expect(all).toContain(said);
    }
    const trip = page.state(GodsEyeTrip);
    expect(trip.layers().map((l) => l.id)).toEqual([TRIP_STRAIGHT_LAYER, TRIP_STATIONS_LAYER]);
    page.detect();
    await page.stable();
    expect(page.router.url).toContain('tfrom=A');
    expect(page.router.url).toContain('tto=C');
    expect(page.router.url).toContain('ttime=0700');
  });

  it('opens and closes a trip of the list', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=C'));
    const buttons = page.el.querySelectorAll<HTMLButtonElement>('[data-testid="trip-list"] .row');
    buttons[1].click();
    await page.stable();
    expect([...buttons].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    buttons[1].click();
    await page.stable();
    expect(page.state(GodsEyeTrip).chosen()).toBeNull();
    // Both stations stay on the map.
    expect(page.state(GodsEyeTrip).drawing()?.stations.features.length).toBe(2);
  });

  it('lists the last trips that arrive by a time, swaps the stations, and has both in the link', async () => {
    const page = await open(at('0930', '&tfrom=A&tto=B'));
    page.state(GodsEyeTrip).setBy('arrival');
    await page.stable();
    expect(text(get(page.el, 'trip-status'))).toBe(
      'Last trips that arrive by 09:30 on 14 Dec 2026.',
    );
    expect(rows(page.el).map((r) => r.slice(0, 13))).toEqual([
      '13:00 → 13:30',
      '06:00 → 06:30',
      '07:00 → 07:30',
      '08:00 → 08:30',
      '09:00 → 09:30',
    ]);
    expect(page.state(GodsEyeTrip).chosen()?.rides[0].train.number).toBe('9');
    get(page.el, 'trip-swap')!.click();
    await page.stable();
    page.detect();
    await page.stable();
    expect(page.router.url).toContain('tfrom=B');
    expect(page.router.url).toContain('tto=A');
    expect(page.router.url).toContain('tby=arrival');
    // Nothing goes back.
    expect(rows(page.el)).toEqual([]);
    expect(text(get(page.el, 'trip-status'))).toContain('no trip that arrives in the 24 hours');
  });

  it('goes to later and earlier trips by moving the one clock', async () => {
    const page = await open(at('0600', '&tfrom=A&tto=B'));
    const clock = page.state(TimetableClock);
    expect(rows(page.el)[4]).toContain('10:00 →');
    get(page.el, 'trip-later')!.click();
    await page.stable();
    expect(clock.timeText()).toBe('11:00');
    expect(rows(page.el).map((r) => r.slice(0, 5))).toEqual([
      '11:00',
      '12:00',
      '13:00',
      '06:00',
      '07:00',
    ]);
    expect(rows(page.el)[3]).toContain('leaves on 15 Dec 2026');
    get(page.el, 'trip-earlier')!.click();
    await page.stable();
    expect([clock.date(), clock.timeText()]).toEqual(['2026-12-14', '06:00']);
  });

  it('says that there are no earlier trips before the timetable starts', async () => {
    const page = await open('tdate=2026-12-13&ttime=0600&tfrom=A&tto=B');
    get(page.el, 'trip-earlier')!.click();
    await page.stable();
    expect(text(get(page.el, 'trip-status'))).toBe(
      'The timetable has no trip in the 24 hours before these.',
    );
    expect(text(get(page.el, 'trip-validity'))).toContain('13 Dec 2026 – 11 Dec 2027');
  });

  it('without a trip in 24 hours says so and offers the next day that has one', async () => {
    const page = await open(at('0600', '&tfrom=C&tto=D'));
    expect(text(get(page.el, 'trip-status'))).toBe(
      'The timetable has no trip that leaves in the 24 hours after 06:00 on 14 Dec 2026.',
    );
    const next = get(page.el, 'trip-nearest')!;
    expect(text(next)).toBe('Next trip: 19 Dec 2026, 12:00');
    next.click();
    await page.stable();
    expect(rows(page.el)).toEqual(['12:00 → 13:00 1 h · direct R 30']);
  });

  it('says so when the days after have no trip either', async () => {
    const page = await open(at('0600', '&tfrom=D&tto=C'));
    expect(get(page.el, 'trip-nearest')).toBeNull();
    expect(text(get(page.el, 'trip-none-near'))).toBe(
      'There is none in the 7 days after that either.',
    );
  });

  it('finds a station by a part of its name without diacritics, and by its place', async () => {
    const page = await open(at('0700', '&tto=B'));
    expect(text(get(page.el, 'trip-status'))).toContain('Choose the station you leave from');
    const field = get(page.el, 'trip-from')!.querySelector('input')!;
    for (const [typed, found] of [
      ['stefan', 'Ștefănești Nord North, Testland'],
      ['nothing', 'No station of the timetable has this name'],
      ['north', 'Ștefănești Nord North, Testland'],
    ]) {
      field.focus();
      field.value = typed;
      field.dispatchEvent(new Event('input'));
      await page.stable();
      expect([...document.querySelectorAll('mat-option')].map(text)).toEqual([found]);
    }
    document.querySelector<HTMLElement>('mat-option')!.click();
    await page.stable();
    expect(field.value).toBe('Ștefănești Nord');
    expect(rows(page.el)[0]).toContain('07:00 → 07:30');
    // The other field's station swaps the two.
    page.state(GodsEyeTrip).choose('to', 'A');
    expect([page.state(GodsEyeTrip).from()?.code, page.state(GodsEyeTrip).to()?.code]).toEqual([
      'B',
      'A',
    ]);
  });

  it('drops a code the timetable does not have, and an unknown setting, and says so', async () => {
    const page = await open(at('0700', '&tfrom=nope&tto=B&tby=maybe'));
    page.detect();
    await page.stable();
    const notices = text(page.el.querySelector('lx-link-notice'));
    expect(notices).toContain('“nope” is not the code of a station');
    expect(notices).toContain('“maybe” is not a setting of the trip');
    expect(page.router.url).not.toContain('tfrom');
    expect(page.router.url).toContain('tto=B');
  });

  it('follows a train from where the traveller gets on, and is back as it was', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=C'));
    const clock = page.state(TimetableClock);
    const follow = page.state(GodsEyeFollow);
    const before = rows(page.el);
    const trains = page.el.querySelectorAll<HTMLButtonElement>('lx-trip-rides button');
    trains[1].click();
    await page.stable();
    expect([follow.selected()?.label, follow.running(), clock.timeText()]).toEqual([
      'R 20',
      true,
      '08:40',
    ]);
    expect(card(page.el)).toBeNull();
    page.detect();
    await page.stable();
    // A link copied now opens the same trips.
    expect(page.router.url).toContain('ttime=0700');
    expect(page.router.url).not.toContain('trains=1');
    follow.clear();
    await page.stable();
    expect([clock.enabled(), clock.timeText()]).toEqual([false, '07:00']);
    expect(rows(page.el)).toEqual(before);
    expect(document.activeElement?.id).toBe('train-trip-title');
  });

  it('starts from a station’s card with that station, and closes back to it', async () => {
    const page = await open(
      `overlays=xx-rail-stations&feature=xx-rail-stations/A&reach=1&${at('0700')}`,
    );
    get(page.el, 'trip-from-here')!.click();
    await page.stable();
    const trip = page.state(GodsEyeTrip);
    expect([trip.from()?.code, trip.to()]).toEqual(['A', null]);
    // The colours of the reach go with their legend, which the trip's card covers.
    expect(
      page
        .map()
        .featureLayers()
        .map((l) => l.id),
    ).not.toContain('station-reach');
    card(page.el)!.querySelector<HTMLButtonElement>('header button')!.click();
    await page.stable();
    expect(card(page.el)).toBeNull();
    expect(get(page.el, 'station-day')).not.toBeNull();
    expect(document.activeElement?.id).toBe('station-board-title');
    // The start is kept for the station chosen next on the map.
    page
      .map()
      .featureSelected.emit({ layerId: 'xx-rail-stations', featureId: 'C', properties: {} });
    await page.stable();
    get(page.el, 'trip-to-here')!.click();
    await page.stable();
    expect(rows(page.el)[0]).toContain('08:00 → 09:40');
  });

  it('opens from the layer panel, and a place selected closes it', async () => {
    const page = await open(at('0700'));
    get(page.el, 'trip-entry')!.click();
    await page.stable();
    expect(card(page.el)).not.toBeNull();
    page.map().entitySelected.emit('XX1');
    await page.stable();
    expect(card(page.el)).toBeNull();
    expect(page.state(GodsEyeTrip).layers()).toEqual([]);
  });

  it('holds its list while the clock plays', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=B'));
    const clock = page.state(TimetableClock);
    const trip = page.state(GodsEyeTrip);
    clock.speed.set(60);
    clock.advance(3600);
    expect(trip.time()?.seconds).toBe(7 * 3600);
    clock.pause();
    expect(trip.time()?.seconds).toBe(8 * 3600);
  });
});

describe('one card at a time', () => {
  const openTrip = async () => {
    const page = await open(at('0700', '&tfrom=A&tto=C'));
    expect(card(page.el)).not.toBeNull();
    return page;
  };

  it('closes the trip for what is around a point, and for coordinates typed', async () => {
    const page = await openTrip();
    const area = page.state(GodsEyeArea);
    area.start('around');
    area.mapClick([0.3, 0.2]);
    await page.stable();
    expect([area.aroundOpen(), page.state(GodsEyeTrip).open()]).toEqual([true, false]);

    page.state(GodsEyeTrip).plan();
    await page.stable();
    expect([area.aroundOpen(), page.state(GodsEyeTrip).open()]).toEqual([false, true]);

    page.page()['commands'].goToPoint({ lng: 0.3, lat: 0.2 } as CoordinatePoint);
    await page.stable();
    expect(page.state(GodsEyeTrip).open()).toBe(false);
  });

  it('closes what is around a point for a trip opened by a link', async () => {
    const page = await openTrip();
    page.state(GodsEyeTrip).close();
    page.state(GodsEyeArea).start('around');
    page.state(GodsEyeArea).mapClick([0.3, 0.2]);
    await page.stable();
    await page.router.navigateByUrl(`/gods-eye?${at('0700', '&tfrom=B&tto=C')}`);
    await page.stable();
    expect(page.state(GodsEyeTrip).open()).toBe(true);
    expect(page.state(GodsEyeArea).cardOpen()).toBe(false);
  });
});

describe('the trains switched on by a key or a typed time', () => {
  beforeEach(() => localStorage.clear());

  it('are remembered by the layer finder, and stay when a followed train’s card closes', async () => {
    const page = await open(at('0700'));
    const recent = () => TestBed.inject(LayerShortcuts).recent();
    const clock = page.state(TimetableClock);
    page.map().extraKey.emit('t');
    expect([clock.enabled(), recent()]).toEqual([true, ['scheduled:trains']]);
    page.map().extraKey.emit('t');
    TestBed.inject(LayerShortcuts).clearRecent();
    page.page()['commands'].run(
      { kind: 'trainsTime', seconds: 9 * 3600 },
      () => undefined,
      () => undefined,
    );
    expect([clock.enabled(), clock.timeText(), recent()]).toEqual([
      true,
      '09:00',
      ['scheduled:trains'],
    ]);
  });

  it('stay with the time typed when the card of a train followed from a trip closes', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=C'));
    page.el.querySelectorAll<HTMLButtonElement>('lx-trip-rides button')[1].click();
    await page.stable();
    page.page()['commands'].run(
      { kind: 'trainsTime', seconds: 9 * 3600 },
      () => undefined,
      () => undefined,
    );
    await page.stable();
    page.state(GodsEyeFollow).clear();
    const clock = page.state(TimetableClock);
    expect([clock.enabled(), clock.timeText()]).toEqual([true, '09:00']);
  });
});

describe('stations close to the two of a trip', () => {
  it('are named with their distance, and one press takes them', async () => {
    // Departe is 0.004° (about 440 m) east of Ștefănești Nord.
    const page = await open(at('0700', '&tfrom=A&tto=B'), { D: 0.204 });
    const near = () => [...page.el.querySelectorAll<HTMLElement>('[data-testid="trip-near"]')];
    expect(near().map(text)).toEqual([
      'Departe is about 440 m from Ștefănești Nord, in a straight line. Leave from Departe',
    ]);
    expect(text(card(page.el))).toContain('another station lies within 1,000 m');
    near()[0].querySelector('button')!.click();
    await page.stable();
    expect(page.state(GodsEyeTrip).from()?.code).toBe('D');
    expect(near().map(text)[0]).toContain('Leave from Ștefănești Nord');
    // At the other end too; never the station already chosen there.
    page.state(GodsEyeTrip).swap();
    await page.stable();
    expect(near().map(text)[0]).toContain('Go to Ștefănești Nord');
    page.state(GodsEyeTrip).choose('from', 'A');
    await page.stable();
    expect(near()).toEqual([]);
  });

  it('says that one ticket may not cover two operators', async () => {
    const page = await open(at('0700', '&tfrom=A&tto=B'));
    expect(text(card(page.el))).toContain('one ticket may not cover such a trip');
  });
});

describe('a station’s day on its card', () => {
  const station = (code: string, time = '0700') =>
    `overlays=xx-rail-stations&feature=xx-rail-stations/${code}&${at(time)}`;

  it('is still the evening’s before 03:00, and the same after a train of it was followed', async () => {
    const page = await open(station('B', '0010'));
    const title = () => text(page.el.querySelector('#station-day-title'));
    const last = () => get(page.el, 'station-day')!.querySelectorAll('button')[1];
    expect(title()).toBe('Trains on 13 Dec 2026');
    expect(text(last())).toBe('23:30 R 22 → Capăt');
    last().click();
    await page.stable();
    const clock = page.state(TimetableClock);
    expect([clock.date(), clock.timeText()]).toEqual(['2026-12-13', '23:30']);
    page.state(GodsEyeFollow).clear();
    await page.stable();
    expect([clock.date(), clock.timeText()]).toEqual(['2026-12-14', '00:10']);
    expect(title()).toBe('Trains on 13 Dec 2026');
  });

  it('goes to the next day with a train also from the small hours', async () => {
    const page = await open(station('C', '0100'));
    get(page.el, 'station-day-none')!.querySelector('button')!.click();
    await page.stable();
    expect(text(page.el.querySelector('#station-day-title'))).toBe('Trains on 19 Dec 2026');
    expect(text(get(page.el, 'station-day'))).toContain('12:00 R 30');
  });

  it('gives the first and last train, the count and the longest gap, and follows a train', async () => {
    const page = await open(station('B'));
    expect(text(page.el.querySelector('#station-day-title'))).toBe('Trains on 14 Dec 2026');
    expect(text(get(page.el, 'station-day'))).toBe(
      'First train 08:40 R 20 → Capăt Last train 23:30 R 22 → Capăt Departures 2 ' +
        'Longest time without a departure 14 h 50 min, 08:40–23:30',
    );
    expect(text(page.el.querySelector('lx-station-day'))).toContain('from 03:00 to 03:00');
    get(page.el, 'station-day')!.querySelectorAll('button')[1].click();
    await page.stable();
    expect(page.state(TimetableClock).timeText()).toBe('23:30');
    expect(page.state(GodsEyeFollow).running()).toBe(true);
  });

  it('without a train gives the next day with one', async () => {
    const page = await open(station('C'));
    const none = get(page.el, 'station-day-none')!;
    expect(text(none)).toBe(
      'No train leaves from here on this day. Next day with a train: 19 Dec 2026',
    );
    none.querySelector('button')!.click();
    await page.stable();
    expect(text(get(page.el, 'station-day'))).toContain('only one train leaves');
  });
});
