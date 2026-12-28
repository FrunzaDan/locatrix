import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { readTransitFeed } from '../../../../core/data/transit-feed';
import type { TransitFeed, TransitFeedArtifact } from '../../../../interfaces/transit';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { TEST_TRANSIT_FILE, transitCatalog } from '../../../../testing/test-transit';
import { GodsEyeFollow } from '../../follow/gods-eye-follow.service';
import { GodsEyeCards } from '../../gods-eye-cards.service';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { GodsEyeViewport } from '../../gods-eye-viewport.service';
import { GodsEyeComponent } from '../../gods-eye.component';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../gods-eye-transit.service';
import { GodsEyeStop } from './gods-eye-stop.service';

// The card of a city stop and the ways to it (ADR-0116), in the page that provides their services.

const STATION = '/gods-eye?stop=gtfs-xx-northtown/s';

async function render(
  url: string,
  change: Partial<TransitFeedArtifact> = {},
  time = 28800,
  date = '2026-12-14',
  file: Observable<TransitFeed> | null = null,
) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(transitCatalog()),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  vi.spyOn(TestBed.inject(LocatrixDataSource), 'transitFeed').mockReturnValue(
    file ?? of(readTransitFeed({ ...TEST_TRANSIT_FILE, ...change })),
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
  const stable = async () => {
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await stable();
  const clock = TestBed.inject(TimetableClock);
  clock.chosenDate.set(date);
  clock.chosenSeconds.set(time);
  await stable();
  const injector = harness.routeDebugElement!.injector;
  const el = harness.routeNativeElement as HTMLElement;
  const card = () => el.querySelector('lx-gods-eye-stop');
  const text = (id: string) =>
    card()
      ?.querySelector(`[data-testid="city-stop-${id}"]`)
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();
  const rows = () =>
    [...(card()?.querySelectorAll('[data-testid="city-stop-rows"] li') ?? [])].map((li) =>
      li.textContent.replace(/\s+/g, ' ').trim(),
    );
  const press = async (label: string) => {
    const button = [...el.querySelectorAll<HTMLButtonElement>('lx-gods-eye-stop button')].find(
      (b) => b.textContent.includes(label),
    );
    button!.click();
    await stable();
  };
  return {
    el,
    card,
    text,
    rows,
    press,
    stable,
    clock,
    stop: injector.get(GodsEyeStop),
    transit: injector.get(GodsEyeTransit),
    follow: injector.get(GodsEyeFollow),
    viewport: injector.get(GodsEyeViewport),
    panels: injector.get(GodsEyePanels),
  };
}

describe('GodsEyeStopComponent', () => {
  it('opens from a link wherever the map is, with the next departures of the clock’s time', async () => {
    const { card, text, rows } = await render(STATION);
    expect(card()?.querySelector('h2')?.textContent).toBe('Station');
    expect(card()?.textContent).toContain('Northtown · NT');
    expect(card()?.textContent).toContain('Scheduled, not live');
    expect(text('lines')).toBe('Bus 1');
    expect(text('when')).toBe('Scheduled from 08:00 on 14 Dec 2026, not live.');
    // The bus of 08:00 is on its way; tomorrow's is dated, and tells no minutes.
    expect(rows()).toHaveLength(7);
    expect(rows()[0]).toBe('08:10 Bus 1 → Park under way in 10 min');
    expect(rows()[1]).toBe('08:10 Bus 1 → Park 15 Dec 2026 · starts at 08:00');
    expect(text('day')).toContain('Departures: 1, the first at 08:10, the last at 08:10.');
    expect(text('about')).toBeUndefined();
    expect(card()?.querySelector('lx-source-attribution')).not.toBeNull();
  });

  it('marks a time that the publisher did not give, and says why in one sentence', async () => {
    const { rows, card, text } = await render(STATION, {
      timeKinds: ['gig', 'ag'],
      profileTimeKinds: [0, 1],
    });
    expect(rows()[0]).toContain('about 08:10');
    expect(card()?.querySelectorAll('[data-testid="city-stop-about"]')).toHaveLength(1);
    expect(text('about')).toContain('We worked it out from the nearest stops with a time');
    expect(text('day')).toContain('the first at about 08:10');
  });

  it('keeps the mark on the card of the vehicle followed from a row', async () => {
    const { el, press } = await render(STATION, {
      timeKinds: ['gig', 'gg'],
      profileTimeKinds: [0, 1],
    });
    await press('under way');
    const vehicle = el.querySelector('lx-gods-eye-vehicle-card')!;
    expect([...vehicle.querySelectorAll('time')].map((t) => t.textContent)).toEqual([
      '08:00',
      'about 08:10',
      '08:20',
    ]);
    expect(vehicle.textContent).toContain('We worked it out from the nearest stops with a time');
  });

  it('says that the publisher itself marks a time as approximate', async () => {
    const { rows, text } = await render(STATION, {
      timeKinds: ['gag', 'gg'],
      profileTimeKinds: [0, 1],
    });
    expect(rows()[0]).toContain('about 08:10');
    expect(text('about')).toContain('the publisher itself marks these times as approximate');
  });

  it('marks a trip whose published times jump by hours, in its row and as the last of the day', async () => {
    const { card, rows, text } = await render(STATION, {
      profiles: [[600, 600], [600], [7 * 3600, 600]],
      trips: [
        [0, 0, 0, 28800],
        [1, 1, 1, 29100],
        [0, 2, 0, 50400],
      ],
    });
    expect(rows()[0]).toBe('08:10 Bus 1 → Park under way in 10 min');
    expect(rows()[1]).toBe('21:00 Bus 1 → Park starts at 14:00 time may be wrong in 13 h');
    const button = card()!.querySelectorAll('[data-testid="city-stop-rows"] button')[1];
    expect(button.querySelector('[data-testid="city-stop-row-doubt"] lx-icon')).not.toBeNull();
    expect(text('day')).toContain('the first at 08:10, the last at 21:00 (time may be wrong).');
    expect(card()!.querySelectorAll('[data-testid="city-stop-doubt"]')).toHaveLength(1);
    expect(text('doubt')).toBe(
      '“Time may be wrong”: the timetable has this trip taking more than 3 hours from one stop to the next, so one of its times is probably wrong. Check with the operator.',
    );
  });

  it('says nothing of wrong times where none is in doubt', async () => {
    const { card } = await render(STATION);
    expect(card()!.textContent).not.toContain('may be wrong');
  });

  it('lists one line alone when asked, and all of them again', async () => {
    const { rows, press, text } = await render('/gods-eye?stop=gtfs-xx-northtown/p', {
      patterns: [
        { route: 0, headsign: 'Market', stops: [2, 1, 0] },
        { route: 1, headsign: 'Market', stops: [2, 0] },
      ],
    });
    expect(rows().slice(0, 2)).toEqual([
      '08:00 Bus 1 → Market starts here now',
      '08:05 Tram T2 → Market starts here in 5 min',
    ]);
    expect(text('day')).toBeUndefined();
    await press('Tram T2');
    expect(rows().every((r) => r.includes('Tram T2'))).toBe(true);
    expect(text('day')).toContain('Tram T2: from here between 03:00 on 14 Dec 2026');
    await press('All');
    expect(rows()[0]).toContain('Bus 1');
  });

  it('says that nothing departs where every trip ends', async () => {
    const { rows, text } = await render('/gods-eye?stop=gtfs-xx-northtown/m/1', {
      patterns: [
        { route: 0, headsign: 'Market', stops: [2, 1, 0] },
        { route: 1, headsign: 'Market', stops: [2, 0] },
      ],
    });
    expect(rows()).toEqual([]);
    expect(text('none')).toBe('Every trip ends here, so nothing departs from this stop.');
    expect(text('ending')).toBe('Only ending here: Bus 1 and Tram T2');
    expect(text('lines')).toBeUndefined();
  });

  it('names the lines that only end here beside those that leave', async () => {
    const { text } = await render(STATION, {
      patterns: [
        { route: 0, headsign: 'Park', stops: [0, 1, 2] },
        { route: 1, headsign: 'Station', stops: [2, 1] },
      ],
    });
    expect(text('lines')).toBe('Bus 1');
    expect(text('ending')).toBe('Only ending here: Tram T2');
    expect(text('without-times')).toBeUndefined();
  });

  it('says of a stop only left-out trips serve that its times are missing, not that trips end', async () => {
    const { rows, text } = await render('/gods-eye?stop=gtfs-xx-northtown/z', {
      stops: [...TEST_TRANSIT_FILE.stops, { name: 'Zoo', longitude: 0.35, latitude: 0.7, id: 'z' }],
      leftOut: [{ line: 'G', mode: 'cable', reason: 'headway', trips: 1, stops: [3] }],
    });
    expect(rows()).toEqual([]);
    expect(text('without-times')).toMatch(/^Without departure times: .* G$/);
    expect(text('ending')).toBeUndefined();
    expect(text('none')).toBe('We have no departure times for this stop.');
    expect(text('left-out')).toContain('Trips missing here:');
  });

  it('says that the timetable ends when the days looked at run past its last one', async () => {
    const short = await render(STATION, {}, 28800, '2027-06-28');
    expect(short.rows()).toHaveLength(3);
    expect(short.text('ends')).toBe(
      'This timetable ends on 30 Jun 2027. What runs after that is not in it.',
    );
    TestBed.resetTestingModule();
    const none = await render(STATION, {}, 40000, '2027-06-30');
    expect(none.rows()).toEqual([]);
    expect(none.text('none')).toBe(
      'No more departures are listed from here: this timetable ends on 30 Jun 2027. What runs after that is not in it.',
    );
    TestBed.resetTestingModule();
    // Seven days all inside it, and a day outside it, which has its own sentence.
    const inside = await render(STATION, {}, 28800, '2027-06-24');
    expect(inside.text('ends')).toBeUndefined();
    TestBed.resetTestingModule();
    const outside = await render(STATION, {}, 28800, '2027-07-05');
    expect(outside.text('ends')).toBeUndefined();
  });

  it('gives a line that runs through the night no first or last departure, and says the rule', async () => {
    // On weekdays only: Monday has no night before it, Friday none after it.
    const night: Partial<TransitFeedArtifact> = {
      trips: [
        [0, 0, 1, 26 * 3600],
        [0, 0, 1, 4 * 3600],
      ],
    };
    const { text } = await render(STATION, night, 28800, '2026-12-15');
    expect(text('day')).toBe(
      'Bus 1: runs through the night here, so it has no first or last departure. Departures between 03:00 on 15 Dec 2026 and 03:00 on 16 Dec 2026: 2.',
    );
    expect(text('night')).toBe(
      'We say that a line runs through the night when its departures around 03:00 are at most 2 hours apart.',
    );
    TestBed.resetTestingModule();
    const first = await render(STATION, night, 28800, '2026-12-14');
    expect(first.text('day')).toContain('the first at 04:10. It then runs through the night');
    TestBed.resetTestingModule();
    const last = await render(STATION, night, 28800, '2026-12-18');
    expect(last.text('day')).toContain('It ran through the night before');
    expect(last.text('day')).toContain('Departures: 2, the last at 02:10.');
  });

  it('takes on a phone only the days that the railway timetable has too, and says so', async () => {
    const { el, card, clock, panels, stable, text } = await render(STATION);
    const trains = clock.timetable()!;
    vi.spyOn(panels, 'narrow').mockReturnValue(true);
    // Any change that has the card drawn again.
    clock.chosenSeconds.set(28860);
    await stable();
    const field = card()!.querySelector<HTMLInputElement>('[data-testid="city-stop-date"]')!;
    expect([field.min, field.max]).toEqual([
      trains.validFrom > '2026-12-01' ? trains.validFrom : '2026-12-01',
      trains.validTo < '2027-06-30' ? trains.validTo : '2027-06-30',
    ]);
    expect(text('dates')).toContain('the days that are also in the railway timetable');
    const type = async (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await stable();
    };
    await type('2026-12-05'); // in the city's timetable, before the trains'
    expect(clock.chosenDate()).toBe('2026-12-14');
    await type('2026-12-15');
    expect(clock.chosenDate()).toBe('2026-12-15');
    expect(el).toBeTruthy();
  });

  it('says from when to when the timetable is valid when the clock is outside it', async () => {
    const { rows, text } = await render(STATION, {}, 28800, '2027-07-05');
    expect(rows()).toEqual([]);
    expect(text('outside')).toBe(
      'This timetable is valid from 1 Dec 2026 to 30 Jun 2027. It has nothing for 5 Jul 2027.',
    );
    expect(text('none')).toBeUndefined();
  });

  it('names the lines whose trips are missing, and why', async () => {
    const { card } = await render(STATION, {
      leftOut: [
        { line: '9', mode: 'bus', reason: 'headway', trips: 3, stops: [1] },
        { line: 'T2', mode: 'tram', reason: 'times', trips: 1, stops: [1] },
        { line: '7', mode: 'bus', reason: 'times', trips: 1, stops: [0] },
      ],
    });
    const notes = [...card()!.querySelectorAll('[data-testid="city-stop-left-out"]')].map(
      (p) => p.textContent,
    );
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('Trips missing here: Bus 9.');
    expect(notes[0]).toContain('how often they run, not when');
    expect(notes[1]).toContain('Trips missing here: Tram T2.');
  });

  it('goes to another pole of the same name', async () => {
    const { card, press, stop } = await render(STATION, {
      stops: [
        TEST_TRANSIT_FILE.stops[0],
        TEST_TRANSIT_FILE.stops[1],
        { name: 'Station', longitude: 0.3, latitude: 0.501, id: 's2', platform: '2' },
      ],
    });
    const poles = card()!.querySelector('ul[data-testid="city-stop-poles"]')!;
    expect(poles.textContent).toContain('111 m');
    expect(poles.textContent).toContain('Lines: 1, T2');
    expect(card()!.textContent).toContain('Within 300 m in a straight line.');
    await press('Station, platform 2');
    expect(stop.chosen()).toBe('gtfs-xx-northtown/s2');
    expect(card()!.querySelector('h2')?.textContent).toBe('Station, platform 2');
  });

  it('follows the vehicle of a row: at once when under way, else from its start', async () => {
    const { el, press, follow, clock, stop, stable } = await render(STATION, {}, 28900);
    await press('under way');
    expect(follow.picked()).toEqual({
      layerId: 'transit-vehicles',
      featureId: 'gtfs-xx-northtown|0|2026-12-14',
    });
    expect(clock.seconds()).toBe(28900);
    expect(el.querySelector('lx-gods-eye-vehicle-card')?.textContent).toContain('Bus 1');
    // The stop waits under the vehicle's card.
    follow.clear();
    await stable();
    expect(stop.chosen()).toBe('gtfs-xx-northtown/s');
    await press('15 Dec 2026');
    expect([clock.date(), clock.seconds()]).toEqual(['2026-12-15', 28800]);
    expect(follow.picked()?.featureId).toBe('gtfs-xx-northtown|0|2026-12-15');
    // The link keeps the time the board was asked for.
    expect(stop.params()).toMatchObject({ tdate: '2026-12-14', ttime: '0801' });
  });

  it('has the clock back where it was when the vehicle’s card closes, unless the reader moved it', async () => {
    const { press, follow, clock, stable, transit } = await render(STATION, {}, 28900);
    await press('15 Dec 2026');
    expect(clock.date()).toBe('2026-12-15');
    follow.clear();
    await stable();
    expect([clock.date(), clock.seconds()]).toEqual(['2026-12-14', 28900]);
    expect(transit.enabled()).toBe(true);
    await press('15 Dec 2026');
    clock.chosenSeconds.set(50000);
    await stable();
    follow.clear();
    await stable();
    expect([clock.date(), clock.seconds()]).toEqual(['2026-12-15', 50000]);
  });

  it('is read from its name on when another stop is chosen, however far the last one was scrolled', async () => {
    const { card, stop, stable } = await render(STATION);
    const panel = card()!.closest('aside')!;
    panel.scrollTop = 300;
    stop.goTo('gtfs-xx-northtown/p');
    await stable();
    expect(card()!.closest('aside')).toBe(panel);
    expect(panel.scrollTop).toBe(0);
  });

  it('is the only card on the right: a stop closes the others and closes for them', async () => {
    const { stop, follow, stable, press } = await render(STATION, {}, 28900);
    const cards = TestBed.inject(GodsEyeCards);
    await press('under way');
    stop.goTo('gtfs-xx-northtown/p');
    await stable();
    expect(follow.picked()).toBeNull();
    expect(stop.chosen()).toBe('gtfs-xx-northtown/p');
    cards.opening('trip');
    await stable();
    expect(stop.chosen()).toBeNull();
  });

  it('warns on the followed vehicle’s card too when its times jump by hours', async () => {
    const { el, press, stable } = await render(STATION, {
      profiles: [[600, 600], [600], [7 * 3600, 600]],
      trips: [
        [0, 0, 0, 28800],
        [0, 2, 0, 50400],
      ],
    });
    const doubt = () => el.querySelector('lx-gods-eye-vehicle-card [data-testid="vehicle-doubt"]');
    await press('under way');
    expect(el.querySelector('lx-gods-eye-vehicle-card')).not.toBeNull();
    expect(doubt()).toBeNull();
    TestBed.inject(GodsEyeCards).opening('stop');
    await stable();
    await press('21:00');
    expect(doubt()?.textContent).toContain(
      '“Time may be wrong”: the timetable has this trip taking more than 3 hours',
    );
    expect(doubt()?.querySelector('lx-icon')).not.toBeNull();
  });

  it('is written in the link, and closed by its button and with the city transit', async () => {
    const { card, stop, stable, el } = await render(STATION);
    expect(stop.params()).toEqual({ stop: 'gtfs-xx-northtown/s' });
    card()!.querySelector<HTMLButtonElement>('button[aria-label="Close stop details"]')!.click();
    await stable();
    expect(card()).toBeNull();
    expect(TestBed.inject(Router).url).not.toContain('stop=');
    stop.select('gtfs-xx-northtown/s');
    await stable();
    expect(card()).not.toBeNull();
    el.querySelector<HTMLButtonElement>('lx-gods-eye-transit button[role="switch"]')!.click();
    await stable();
    expect(stop.chosen()).toBeNull();
  });

  it('says that the stop of a link is in no timetable', async () => {
    for (const id of ['gtfs-xx-northtown/nowhere', 'gtfs-xx-elsewhere/s', 'nonsense']) {
      TestBed.resetTestingModule();
      const { card, el, stop } = await render(`/gods-eye?stop=${id}`);
      expect(card()).toBeNull();
      expect(stop.chosen()).toBeNull();
      expect(el.textContent).toContain(`“${id}” is not a stop of a city timetable on this map.`);
    }
  });
});

describe('the city stops on the map', () => {
  it('are drawn from close in only, below the vehicles, and the panel says so before', async () => {
    const { el, viewport, stable } = await render('/gods-eye?transit=1', {}, 28900);
    const hint = () =>
      el.querySelector('lx-gods-eye-transit [data-testid="transit-stops"]')?.textContent?.trim();
    const ids = () => viewport.featureLayers().map((l) => l.id);
    viewport.box.set([0, 0, 1, 1]);
    viewport.zoom.set(12);
    await stable();
    expect(hint()).toBe('Zoom in to see the stops and their next departures.');
    expect(ids()).not.toContain('transit-stops');
    viewport.zoom.set(14);
    await stable();
    expect(hint()).toBe('Choose a stop on the map for its next scheduled departures.');
    expect(ids().indexOf('transit-stops')).toBeGreaterThanOrEqual(0);
    expect(ids().indexOf('transit-stops')).toBeLessThan(ids().indexOf('transit-vehicles'));
    expect(el.querySelector('lx-gods-eye-transit .legend')?.textContent).toContain('City stop');
  });

  it('are found by name in the table, without the map', async () => {
    const { el, viewport, stable, stop } = await render('/gods-eye?transit=1&table=1');
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    const finder = el.querySelector('lx-gods-eye-transit-table lx-stop-finder')!;
    const input = finder.querySelector('input')!;
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await stable();
    };
    await type('zoo');
    expect(finder.querySelector('[role="status"]')?.textContent).toBe(
      'No stop of the cities in view has this name.',
    );
    await type('stat');
    expect(finder.querySelector('[role="status"]')?.textContent).toBe('Stops found: 1');
    finder.querySelector<HTMLButtonElement>('li button')!.click();
    await stable();
    expect(stop.chosen()).toBe('gtfs-xx-northtown/s');
    expect(el.querySelector('lx-gods-eye-stop h2')?.textContent).toBe('Station');
  });

  describe('finding one by name', () => {
    /** What the finder answers to a name no stop has, and to one that a stop has. */
    async function answers(
      box: [number, number, number, number] | null,
      change: Partial<TransitFeedArtifact> = {},
      file: Observable<TransitFeed> | null = null,
    ) {
      const { el, viewport, stable } = await render(
        '/gods-eye?transit=1&table=1',
        change,
        28800,
        '2026-12-14',
        file,
      );
      viewport.box.set(box);
      await stable();
      const finder = el.querySelector('lx-gods-eye-transit-table lx-stop-finder')!;
      const input = finder.querySelector('input')!;
      const said: string[] = [];
      for (const name of ['zoo', 'stat']) {
        input.value = name;
        input.dispatchEvent(new Event('input'));
        await stable();
        said.push(finder.querySelector('[role="status"]')!.textContent);
      }
      expect(finder.querySelectorAll('li').length > 0).toBe(said[1].startsWith('Stops found'));
      return said;
    }
    const HERE: [number, number, number, number] = [0, 0, 1, 1];
    const both = (text: string) => [text, text];

    it('says that no city is in view, or that the map still loads', async () => {
      expect(await answers([20, 20, 21, 21])).toEqual(
        both('No city with a timetable is in view. Move the map to one to find its stops.'),
      );
      TestBed.resetTestingModule();
      expect(await answers(null)).toEqual(
        both('The map is still loading. Stops can be found after that.'),
      );
    });

    it('names the city whose file loads or failed', async () => {
      expect(await answers(HERE, {}, NEVER)).toEqual(both('Still loading: Northtown · NT.'));
      TestBed.resetTestingModule();
      expect(
        await answers(
          HERE,
          {},
          throwError(() => new Error('offline')),
        ),
      ).toEqual(both('Not searched, because the timetable could not be loaded: Northtown · NT.'));
    });

    it('says that an older file has no stops to choose', async () => {
      const stops = TEST_TRANSIT_FILE.stops.map(({ name, longitude, latitude }) => ({
        name,
        longitude,
        latitude,
      }));
      expect(await answers(HERE, { stops })).toEqual(
        both('Not searched, because the timetable file here is an older one: Northtown · NT.'),
      );
    });
  });
});
