import { boxCentre, polygonCentroid } from '../../../shared/map/geometry';
import { OverlayCollection, OverlayFeature, SourceInfo } from '../../../interfaces/catalog';
import { BoundaryFeature } from '../../../interfaces/geography';
import {
  compareAnswer,
  computedFrom,
  countAnswer,
  kmText,
  layerNotCounted,
  nearestAnswer,
  noPeriod,
  notAtLevel,
  pointCount,
  rankAnswer,
  valueAnswer,
} from './analyst-answer';
import { countPoints, nearestPoints, pickPeriod, rankedPlaces } from './analyst-geometry';

// Answers of the command box's analyst questions (wave C, ADR-0075), computed in the browser from loaded files.

const SOURCE: SourceInfo = {
  id: 'src',
  name: 'Test statistics',
  publisher: 'Test office',
  url: 'https://example.org',
  licence: {
    id: 'cc-by-4.0',
    name: 'CC BY 4.0',
    url: 'https://example.org/l',
    commercialUse: 'allowed',
  },
  attribution: 'Source: Test office',
};
const BOUNDARIES: SourceInfo = { ...SOURCE, id: 'geo', name: 'Test boundaries' };

function point(
  id: string,
  lng: number,
  lat: number,
  extra: Record<string, string> = {},
): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: `Point ${id}`, ...extra },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
}

const FILE: OverlayCollection = {
  type: 'FeatureCollection',
  features: [
    point('a', 0.5, 0.5, { date: '2019-05-01' }),
    point('b', 0.2, 0.2, { date: '2020-01-01' }),
    point('c', 1.5, 0.5, { date: '2019-07-01' }),
    // In the hole of the square with a hole.
    point('d', 0.75, 0.75, { date: '2019-01-01' }),
    {
      type: 'Feature',
      id: 'e',
      properties: { id: 'e', name: 'No position' },
      geometry: { type: 'Point', coordinates: [Number.NaN, 1] },
    },
  ],
};

const ring = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];

/** The unit square with a hole at 0.7–0.8. */
const SQUARE: BoundaryFeature = {
  type: 'Feature',
  id: 'XX1',
  properties: { id: 'XX1', name: 'North' },
  geometry: { type: 'Polygon', coordinates: [ring(0, 0, 1, 1), ring(0.7, 0.7, 0.8, 0.8)] },
};

describe('analyst answers: geometry', () => {
  it('counts points inside a polygon (holes excluded) or a box, leaving out those without coordinates', () => {
    expect(countPoints(FILE, { kind: 'polygon', feature: SQUARE })).toEqual({
      count: 2,
      unplaced: 1,
    });
    expect(countPoints(FILE, { kind: 'box', box: [0, 0, 1, 1] })).toEqual({
      count: 3,
      unplaced: 1,
    });
    expect(countPoints(FILE, { kind: 'box', box: [0, 0, 2, 1] })).toEqual({
      count: 4,
      unplaced: 1,
    });
  });

  it('counts only the year shown of a layer by year', () => {
    const filter = { property: 'date', prefix: '2019' };
    expect(countPoints(FILE, { kind: 'box', box: [0, 0, 2, 1] }, filter)).toEqual({
      count: 3,
      unplaced: 0,
    });
  });

  it('finds a centroid by area, and the centre of a box', () => {
    const square: BoundaryFeature = {
      ...SQUARE,
      geometry: { type: 'Polygon', coordinates: [ring(0, 0, 2, 2)] },
    };
    expect(polygonCentroid(square)).toEqual([1, 1]);
    // Two squares of the same size: the middle between them.
    const two: BoundaryFeature = {
      ...SQUARE,
      geometry: { type: 'MultiPolygon', coordinates: [[ring(0, 0, 1, 1)], [ring(2, 0, 3, 1)]] },
    };
    expect(polygonCentroid(two)).toEqual([1.5, 0.5]);
    // An L of three unit squares: (0..2 × 0..1) and (0..1 × 1..2) → centroid (5/6, 5/6).
    const l: BoundaryFeature = {
      ...SQUARE,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [2, 0],
            [2, 1],
            [1, 1],
            [1, 2],
            [0, 2],
            [0, 0],
          ],
        ],
      },
    };
    const [x, y] = polygonCentroid(l)!;
    expect(x).toBeCloseTo(5 / 6, 10);
    expect(y).toBeCloseTo(5 / 6, 10);
    expect(
      polygonCentroid({ ...SQUARE, geometry: { type: 'Polygon', coordinates: [] } }),
    ).toBeNull();
    expect(boxCentre([20, 44, 22, 46])).toEqual([21, 45]);
  });

  it('lists the nearest points by great-circle distance, nearest first', () => {
    const { points, unplaced } = nearestPoints(FILE, [0.5, 0.5]);
    expect(unplaced).toBe(1);
    expect(points.map((p) => p.id)).toEqual(['a', 'd', 'b']);
    expect(points[0].km).toBe(0);
    // 0.25° of latitude and longitude near the equator: about 39.3 km.
    expect(points[1].km).toBeCloseTo(39.31, 1);
    // One degree of longitude at the equator: 111.2 km.
    const far = nearestPoints(FILE, [0.5, 0.5], undefined, 5).points.find((p) => p.id === 'c')!;
    expect(far.km).toBeCloseTo(111.19, 1);
  });
});

describe('analyst answers: periods and ranks', () => {
  it('picks the latest period of the year asked, or the latest', () => {
    expect(pickPeriod(['2020-11', '2019-12', '2020-12', '2021-01'], '2020', undefined)).toBe(
      '2020-12',
    );
    expect(pickPeriod(['2019', '2021', '2020'], null, undefined)).toBe('2021');
    expect(pickPeriod(['2019', '2020'], '2015', undefined)).toBeNull();
    expect(pickPeriod([], null, undefined)).toBeNull();
  });

  it('picks a modelled indicator’s period holding this year (ADR-0041)', () => {
    const year = new Date().getFullYear();
    const periods = [`${year - 10}-${year + 10}`, `${year + 20}-${year + 40}`];
    expect(pickPeriod(periods, null, { kind: 'modelled' })).toBe(periods[0]);
  });

  it('ranks as the app does: best first with a direction, ties sharing the better rank', () => {
    const values = new Map([
      ['A', 5],
      ['B', 9],
      ['C', 9],
      ['D', 1],
      ['E', Number.NaN],
    ]);
    expect(rankedPlaces(values, undefined, 'top', 3)).toEqual([
      { id: 'B', value: 9, rank: 1 },
      { id: 'C', value: 9, rank: 1 },
      { id: 'A', value: 5, rank: 3 },
    ]);
    expect(rankedPlaces(values, 'lower-is-better', 'top', 1)).toEqual([
      { id: 'D', value: 1, rank: 1 },
    ]);
    expect(rankedPlaces(values, undefined, 'bottom', 2)).toEqual([
      { id: 'D', value: 1, rank: 4 },
      { id: 'A', value: 5, rank: 3 },
    ]);
  });
});

describe('analyst answers: words', () => {
  it('counts in a place, by box, in view, saying what was computed from what', () => {
    const answer = countAnswer({
      layer: { id: 'xx-stations', title: 'Weather stations' },
      count: 3,
      unplaced: 1,
      where: { kind: 'place', id: 'XX1', name: 'North', byBox: false },
      year: '2019',
      sources: [SOURCE, BOUNDARIES],
      switchedOn: true,
    });
    expect(answer.answered).toBe(true);
    expect(answer.sentence).toBe('3 points of Weather stations in North.');
    expect(answer.rows).toEqual([{ label: 'North', value: '3', detail: '2019' }]);
    expect(answer.notes).toEqual([
      'Points of 2019 only.',
      '1 without coordinates left out.',
      'The layer Weather stations was switched on to load it.',
    ]);
    expect(answer.computed).toBe(
      'Computed in the browser from Test statistics and Test boundaries.',
    );
    expect(answer.show).toEqual({ kind: 'place', placeId: 'XX1', overlayId: 'xx-stations' });

    const byBox = countAnswer({
      layer: { id: 'x', title: 'Fires' },
      count: 1,
      unplaced: 0,
      where: { kind: 'place', id: 'XX_1', name: 'Northam', byBox: true },
      year: null,
      sources: [SOURCE],
      switchedOn: false,
    });
    expect(byBox.sentence).toBe('1 point of Fires in Northam.');
    expect(byBox.notes[0]).toContain('rectangle around Northam');
    const view = countAnswer({
      layer: { id: 'x', title: 'Fires' },
      count: 0,
      unplaced: 0,
      where: { kind: 'view' },
      year: null,
      sources: [SOURCE],
      switchedOn: false,
    });
    expect(view.sentence).toBe('0 points of Fires in view.');
    expect(view.rows[0].label).toBe('In view');
    expect(view.show).toEqual({ kind: 'overlay', overlayId: 'x' });
  });

  it('says a tiled layer is not counted (never 0), and only points are counted', () => {
    const tiled = layerNotCounted({ title: 'Protected areas' }, 'tiles', [SOURCE]);
    expect(tiled.answered).toBe(false);
    expect(tiled.sentence).toContain('cannot be counted');
    expect(tiled.rows).toEqual([]);
    expect(layerNotCounted({ title: 'Rivers' }, 'notPoints', []).sentence).toContain(
      'only point layers',
    );
  });

  it('names one place in the singular', () => {
    const one = (end: 'top' | 'bottom') =>
      rankAnswer({
        key: 'xx-population/population',
        datasetId: 'xx-population',
        indicator: { id: 'population', name: 'Population' },
        period: '2024',
        format: String,
        sources: [SOURCE],
        end,
        n: 1,
        direction: undefined,
        place: 'region',
        places: 'regions',
        values: new Map([
          ['North', 100],
          ['South', 200],
        ]),
        gaps: 0,
        gapLabels: [],
        name: (id) => id,
      }).sentence;
    expect(one('top')).toBe('The first region by Population, 2024 (rank 1 = highest): South.');
    expect(one('bottom')).toBe('The last region by Population, 2024 (rank 1 = highest): North.');
  });

  it('says that every value is of too few people, instead of that there is none (ADR-0103)', () => {
    const answer = rankAnswer({
      key: 'xx-deaths/rate',
      datasetId: 'xx-deaths',
      indicator: { id: 'rate', name: 'Infant mortality' },
      period: '2024',
      format: String,
      sources: [SOURCE],
      end: 'top',
      n: 3,
      direction: undefined,
      place: 'region',
      places: 'regions',
      values: new Map(),
      small: 12,
      gaps: 0,
      gapLabels: [],
      name: (id) => id,
    });
    expect(answer.answered).toBe(false);
    expect(answer.sentence).toBe(
      'The values of Infant mortality for regions in 2024 are each about too few people or firms to be ranked.',
    );
  });

  it('ranks with its order, the gaps left out and the source', () => {
    const answer = rankAnswer({
      key: 'xx-population/population',
      datasetId: 'xx-population',
      indicator: { id: 'population', name: 'Population' },
      period: '2024',
      format: (v) => `${v} people`,
      sources: [SOURCE],
      end: 'top',
      n: 2,
      direction: undefined,
      place: 'region',
      places: 'regions',
      values: new Map([
        ['XX1', 100],
        ['XX2', 200],
        ['XX3', 150],
      ]),
      gaps: 1,
      gapLabels: ['none mapped'],
      name: (id) => ({ XX1: 'North', XX2: 'South', XX3: 'East' })[id] ?? id,
    });
    expect(answer.sentence).toBe(
      'The first 2 regions by Population, 2024 (rank 1 = highest): South and East.',
    );
    expect(answer.rows).toEqual([
      { label: 'South', value: '200 people', detail: 'rank 1' },
      { label: 'East', value: '150 people', detail: 'rank 2' },
    ]);
    expect(answer.notes).toEqual([
      'Ranked among 3 regions with a value, ties sharing the better rank.',
      'Left out, data missing at the source: 1 (none mapped).',
    ]);
    expect(answer.computed).toBe('Computed in the browser from Test statistics.');
    expect(answer.show).toEqual({
      kind: 'place',
      placeId: 'XX2',
      indicatorKey: 'xx-population/population',
      period: '2024',
    });
  });

  it('gives a published value without "computed", and says a missing one', () => {
    const base = {
      key: 'k/i',
      datasetId: 'k',
      indicator: { id: 'i', name: 'Population' },
      period: '2024',
      format: (v: number) => `${v}`,
      sources: [SOURCE],
      place: { id: 'XX1', name: 'North' },
      flag: 'provisional',
    };
    const answer = valueAnswer({ ...base, value: 102 });
    expect(answer.sentence).toBe('Population of North, 2024: 102.');
    expect(answer.computed).toBeNull();
    expect(answer.notes).toEqual(['provisional']);
    const missing = valueAnswer({ ...base, value: undefined });
    expect(missing.answered).toBe(false);
    expect(missing.sentence).toBe('North has no value of Population in 2024.');
  });

  it('compares two values, the difference computed in the browser', () => {
    const base = {
      key: 'k/i',
      datasetId: 'k',
      indicator: { id: 'i', name: 'Population' },
      period: '2024',
      format: (v: number) => `${v}`,
      sources: [SOURCE],
    };
    const answer = compareAnswer({
      ...base,
      places: [
        { id: 'XX1', name: 'North', value: 102, flag: null },
        { id: 'XX2', name: 'South', value: 202, flag: null },
      ],
      difference: (v) => `${v}`,
    });
    expect(answer.sentence).toBe('Population, 2024: North 102, South 202.');
    expect(answer.rows.at(-1)).toEqual({
      label: 'Difference',
      value: '-100',
      detail: 'North − South',
    });
    expect(answer.computed).toBe('Computed in the browser from Test statistics.');
    const categorical = compareAnswer({
      ...base,
      places: [
        { id: 'XX1', name: 'North', value: 1, flag: null },
        { id: 'XX2', name: 'South', value: undefined, flag: null },
      ],
      difference: null,
    });
    expect(categorical.sentence).toBe('Population, 2024: North 1, South no value.');
    expect(categorical.computed).toBeNull();
  });

  it('names the nearest point with a straight-line distance', () => {
    const answer = nearestAnswer({
      layer: { id: 'xx-stations', title: 'Weather stations' },
      from: { kind: 'place', name: 'North', how: 'area' },
      points: [
        { id: 's1', name: 'Hilltop', km: 3.21, position: [0.2, 0.8] },
        { id: 's2', name: 'Valley', km: 45.6, position: [0.6, 0.3] },
      ],
      unplaced: 0,
      year: null,
      sources: [SOURCE],
      switchedOn: false,
    });
    expect(answer.sentence).toBe(
      'The nearest point of Weather stations to North is Hilltop, 3.2 km in a straight line.',
    );
    expect(answer.rows).toEqual([
      { label: 'Hilltop', value: '3.2 km' },
      { label: 'Valley', value: '46 km' },
    ]);
    expect(answer.notes).toEqual(['Straight-line distances from the middle of the area of North.']);
    expect(answer.show).toEqual({
      kind: 'feature',
      layerId: 'xx-stations',
      featureId: 's1',
      position: [0.2, 0.8],
    });
  });

  it('says that a distance starts where the people of a place live', () => {
    const answer = nearestAnswer({
      layer: { id: 'xx-stations', title: 'Weather stations' },
      from: { kind: 'place', name: 'Alpha', how: 'people' },
      points: [{ id: 's1', name: 'Hilltop', km: 3.21, position: [0.2, 0.8] }],
      unplaced: 0,
      year: null,
      sources: [SOURCE],
      switchedOn: false,
    });
    expect(answer.notes).toEqual([
      'Straight-line distances from where people live in Alpha: the inhabited square kilometre closest, on average, to all its residents, from the census population grid.',
    ]);
  });

  it('says why a period or a level is missing', () => {
    expect(noPeriod('Population', '2015', ['2019', '2024', '2020'], []).sentence).toBe(
      'Population has no values in 2015; it has 2019–2024.',
    );
    expect(notAtLevel('Population', 'Municipality', ['County', 'Region'], []).sentence).toBe(
      'Population is not published by municipality; it is published by county and region.',
    );
  });

  it('words counts and distances in the build’s language', () => {
    expect(pointCount(1)).toBe('1 point');
    expect(pointCount(1234)).toBe('1,234 points');
    expect(kmText(0.04)).toBe('0.0 km');
    expect(kmText(12.6)).toBe('13 km');
    expect(computedFrom([SOURCE, SOURCE])).toBe('Computed in the browser from Test statistics.');
  });
});
