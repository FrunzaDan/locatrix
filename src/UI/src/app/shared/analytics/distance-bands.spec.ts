import { MeasuredValues } from './coverage-gaps';
import {
  bandOf,
  bandPlaces,
  bandSpreads,
  DISTANCE_BANDS,
  Distances,
  placeChanges,
} from './distance-bands';
import { NO_BREAKS, SpanBreaks } from './series-breaks';

const measured = (values: Record<string, number>, gaps: string[] = []): MeasuredValues => ({
  measured: new Map(Object.entries(values)),
  gaps: new Set(gaps),
  labels: [],
});

describe('distance bands (ADR-0146)', () => {
  it('has bands that touch, from 0 on, the last one open', () => {
    expect(DISTANCE_BANDS[0].from).toBe(0);
    DISTANCE_BANDS.slice(1).forEach((b, i) => expect(b.from).toBe(DISTANCE_BANDS[i].to));
    expect(DISTANCE_BANDS.at(-1)!.to).toBeNull();
  });

  it('puts a distance on an edge in the farther band', () => {
    expect([0, 9.9, 10, 15, 24.9, 30, 59.9, 60, 300].map(bandOf)).toEqual([
      0, 0, 1, 2, 3, 5, 6, 7, 7,
    ]);
    expect([undefined, NaN, -1].map(bandOf)).toEqual([null, null, null]);
  });

  const distances: Distances = {
    km: new Map([
      ['city0', 0],
      ['near', 4],
      ['town', 12],
      ['far', 70],
    ]),
    city: new Map([
      ['city0', 1],
      ['city1', 2],
      ['near', 1],
      ['town', 1],
      ['far', 2],
    ]),
  };
  const ids = ['city0', 'city1', 'near', 'town', 'far', 'unknown'];
  const isTown = (id: string) => id.startsWith('town') || id.startsWith('city');

  it('never puts a large city in a band, with 0 km or without a distance, towns on or off', () => {
    for (const towns of [true, false]) {
      const banded = bandPlaces(ids, distances, { city: null, towns, isTown });
      expect(banded.large).toEqual(['city0', 'city1']);
      expect(banded.unplaced).toEqual(['unknown']);
      expect(banded.towns).toEqual(towns ? [] : ['town']);
      expect(banded.bands[0]).toEqual(['near']);
      expect(banded.bands[1]).toEqual(towns ? ['town'] : []);
      expect(banded.bands[7]).toEqual(['far']);
    }
  });

  it('keeps only the places of one city', () => {
    const banded = bandPlaces(ids, distances, { city: 2, towns: false, isTown });
    expect(banded.large).toEqual(['city1']);
    expect(banded.bands.flat()).toEqual(['far']);
    expect(banded.unplaced).toEqual([]);
  });

  it('gives the median and the middle half of a band of 5 places, nothing of one with 4 values', () => {
    const five = ['a', 'b', 'c', 'd', 'e'];
    const values = new Map(five.map((id, i) => [id, i + 1] as const));
    const [full, thin] = bandSpreads([five, ['a', 'b', 'c', 'd', 'x']], values);
    expect(full).toMatchObject({ places: 5, n: 5, stats: { q1: 2, median: 3, q3: 4 } });
    expect(thin).toEqual({ places: 5, n: 4, stats: null });
  });

  it('leaves out, and counts once each, a missing end, a base of 0, a gap and a break', () => {
    const crossed: SpanBreaks = {
      breaks: [
        { period: '2020', flag: { code: 'b', label: 'break', described: true, seriesBreak: true } },
      ],
      of: (id) => (id === 'broken' ? crossed.breaks[0] : null),
    };
    const all = ['up', 'zero', 'gone', 'none', 'gap', 'broken'];
    const from = measured({ up: 100, zero: 0, gone: 5, broken: 10, other: 1 }, ['gap']);
    const to = measured({ up: 150, zero: 3, gap: 4, broken: 20, other: 2 });
    const changes = placeChanges(all, from, to, crossed);
    expect([...changes.values]).toEqual([['up', 50]]);
    expect(changes).toMatchObject({ missing: 2, nonPositiveBase: 1, gaps: 1, broken: 1 });
    expect(placeChanges(['broken'], from, to, NO_BREAKS).values.get('broken')).toBe(100);
  });
});
