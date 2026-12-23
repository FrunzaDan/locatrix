import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { TimetableArtifact, TimetableTrain } from '../../../../interfaces/timetable';
import { TEST_TIMETABLE } from '../../../../testing/test-timetable';
import {
  hasMoreJobs,
  Ride,
  ridesByPlace,
  trainPlan,
  trainSettings,
  TrainSettings,
  usualWorkday,
} from './train-to-work';

/** 6.3 → 06:18 in seconds. */
const at = (hour: number) => Math.round(hour * 3600);
const SETTINGS: TrainSettings = {
  jobs: { datasetId: 'xx-jobs', indicatorId: 'jobs' },
  enough: 1,
  more: 0.25,
  there: { from: at(6), to: at(9), maxRide: 90 * 60 },
  back: { from: at(14), to: at(20), maxRide: 90 * 60 },
};
const WEDNESDAY = '2027-01-13';

let next = 0;
/** A train by its stops: [station, arrival, departure] in hours, null for none. */
function train(
  stops: readonly (readonly [string, number | null, number | null])[],
  days = 127,
  from = '2026-12-13',
  to = '2027-12-11',
): TimetableTrain {
  return {
    operator: 'Rail One',
    number: String(++next),
    category: 'R',
    calendars: [{ from, to, days }],
    stops: stops.map(([station, arrival, departure]) => ({
      station,
      ...(arrival === null ? {} : { arrival: at(arrival) }),
      ...(departure === null ? {} : { departure: at(departure) }),
    })),
  };
}

/** Village (v), Town with a main station (t) and a halt before it (h), City (c), a station abroad (x). */
function timetable(...trains: TimetableTrain[]): TimetableArtifact {
  return {
    ...TEST_TIMETABLE,
    stations: [
      { code: 'v', name: 'Village', placeId: 'V' },
      { code: 't', name: 'Town', placeId: 'T' },
      { code: 'h', name: 'Town halt', placeId: 'T' },
      { code: 'c', name: 'City', placeId: 'C' },
      { code: 'x', name: 'Abroad' },
    ],
    trains,
  };
}
const text = (rides: readonly Ride[] | undefined) =>
  (rides ?? []).map((r) => `${r.from.code} ${r.departs / 3600} ${r.to.code} ${r.arrives / 3600}`);

describe('ridesByPlace', () => {
  it('takes the trains arriving there in the morning and leaving for here in the afternoon', () => {
    const rides = ridesByPlace(
      timetable(
        train([
          ['v', null, 6],
          ['t', 7, 7.1],
          ['c', 9, null],
        ]),
        train([
          ['v', null, 8.5],
          ['t', 9.5, null],
        ]),
        train([
          ['t', null, 14],
          ['v', 15, null],
        ]),
        train([
          ['t', null, 20.5],
          ['v', 21, null],
        ]),
      ),
      'V',
      WEDNESDAY,
      SETTINGS,
    );
    expect(text(rides.get('T')?.there)).toEqual(['v 6 t 7']);
    expect(text(rides.get('T')?.back)).toEqual(['t 14 v 15']);
    // Arrives in time, but the ride takes three hours.
    expect(rides.has('C')).toBe(false);
  });

  it('shows a train once per place, at the station where most trains stop', () => {
    const rides = ridesByPlace(
      timetable(
        train([
          ['v', null, 6],
          ['h', 6.9, 6.95],
          ['t', 7, null],
        ]),
        train([
          ['t', null, 15],
          ['h', 15.1, 15.15],
          ['v', 16, null],
        ]),
        train([
          ['v', null, 7],
          ['h', 8, null],
        ]),
        train([
          ['t', null, 1],
          ['c', 2, null],
        ]),
        train([
          ['c', null, 1],
          ['t', 2, null],
        ]),
      ),
      'V',
      WEDNESDAY,
      SETTINGS,
    );
    expect(text(rides.get('T')?.there)).toEqual(['v 6 t 7', 'v 7 h 8']);
    expect(text(rides.get('T')?.back)).toEqual(['t 15 v 16']);
  });

  it('reads the day of the calendar, and a train that started the day before', () => {
    const night = train(
      [
        ['v', null, 29.5],
        ['t', 30.5, null],
      ],
      1 << 1,
    );
    const mondays = train(
      [
        ['v', null, 6],
        ['t', 7, null],
      ],
      1,
    );
    const over = train(
      [
        ['v', null, 6.5],
        ['t', 7.5, null],
      ],
      127,
      '2026-12-13',
      '2027-01-12',
    );
    const t = timetable(night, mondays, over);
    expect(text(ridesByPlace(t, 'V', WEDNESDAY, SETTINGS).get('T')?.there)).toEqual([
      'v 5.5 t 6.5',
    ]);
    expect(text(ridesByPlace(t, 'V', '2027-01-11', SETTINGS).get('T')?.there)).toEqual([
      'v 6 t 7',
      'v 6.5 t 7.5',
    ]);
  });

  it('lists the same train under two numbers once', () => {
    const stops = [
      ['v', null, 6],
      ['t', 7, null],
    ] as const;
    const rides = ridesByPlace(timetable(train(stops), train(stops)), 'V', WEDNESDAY, SETTINGS);
    expect(rides.get('T')?.there).toHaveLength(1);
  });
});

describe('trainPlan', () => {
  const both = (code: string, out = 7) => [
    train([
      ['v', null, out - 1],
      [code, out, null],
    ]),
    train([
      [code, null, 15],
      ['v', 16, null],
    ]),
  ];
  const plan = (t: TimetableArtifact, jobs: Record<string, number>) =>
    trainPlan(t, 'V', WEDNESDAY, SETTINGS, (id) => jobs[id]);

  it('puts the place with the most trains first', () => {
    const result = plan(timetable(...both('t'), ...both('c'), ...both('c', 8)), {
      V: 0.2,
      T: 1.3,
      C: 0.5,
    });
    expect(result.destinations.map((d) => [d.placeId, d.jobs])).toEqual([
      ['C', 0.5],
      ['T', 1.3],
    ]);
    expect(result.count).toBe(2);
  });

  it('leaves out places without clearly more jobs or without a published value', () => {
    expect(plan(timetable(...both('t'), ...both('c')), { V: 0.5, T: 0.6 }).count).toBe(0);
  });

  it('names apart a place with no train back', () => {
    const result = plan(timetable(both('t')[0], both('c')[1]), { V: 0.2, T: 1, C: 1 });
    expect(result.destinations).toEqual([]);
    expect(result.noTrainBack).toEqual(['T']);
  });
});

describe('hasMoreJobs', () => {
  it('needs enough by itself, or clearly more than here', () => {
    expect(hasMoreJobs(1, 1.5, SETTINGS)).toBe(true);
    expect(hasMoreJobs(0.45, 0.2, SETTINGS)).toBe(true);
    expect(hasMoreJobs(0.44, 0.2, SETTINGS)).toBe(false);
    expect(hasMoreJobs(0.9, undefined, SETTINGS)).toBe(false);
    expect(hasMoreJobs(1, undefined, SETTINGS)).toBe(true);
    expect(hasMoreJobs(undefined, 0.2, SETTINGS)).toBe(false);
  });
});

describe('usualWorkday', () => {
  const daily = (count: number, days: number, from?: string, to?: string) =>
    Array.from({ length: count }, () => train([['v', null, 6]], days, from, to));

  it('is today on a working day, and the Monday after a weekend', () => {
    const t = timetable(...daily(10, 31), ...daily(8, 96));
    expect(usualWorkday(t, WEDNESDAY)).toBe(WEDNESDAY);
    expect(usualWorkday(t, '2027-01-16')).toBe('2027-01-18');
  });

  it('passes over a working day with fewer trains, as on a public holiday', () => {
    const t = timetable(
      ...daily(8, 127),
      ...daily(2, 127, '2026-12-13', '2027-01-05'),
      ...daily(2, 127, '2027-01-08', '2027-12-11'),
    );
    expect(usualWorkday(t, '2027-01-06')).toBe('2027-01-08');
  });

  it('stays within the timetable', () => {
    const t = timetable(...daily(10, 127));
    expect(usualWorkday(t, '2026-11-01')).toBe('2026-12-14');
    // Its last day is a Saturday.
    expect(usualWorkday(t, '2028-01-01')).toBe('2027-12-10');
  });
});

describe('trainSettings', () => {
  const figure = (id: string, more: Partial<WrittenFigure>): WrittenFigure => ({
    id,
    refs: [SETTINGS.jobs],
    label: null,
    text: () => '',
    ...more,
  });
  const figures = [
    figure('jobs', { number: 1 }),
    figure('jobs-more', { number: 0.25 }),
    figure('there', { from: 6, to: 9, number: 90 }),
    figure('back', { from: 14, to: 20, number: 90 }),
  ];
  const view = (list: readonly WrittenFigure[]): WrittenView => ({ figures: list, text: () => '' });

  it('reads hours and minutes as seconds, and is null when the content lacks a setting', () => {
    expect(trainSettings(view(figures))).toEqual(SETTINGS);
    expect(trainSettings(view(figures.slice(1)))).toBeNull();
    expect(trainSettings(view(figures.slice(0, 3)))).toBeNull();
    expect(trainSettings(undefined)).toBeNull();
  });
});
