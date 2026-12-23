import { ObservationIndex } from './observation-index';
import {
  moverColor,
  offersRanks,
  placesRankedVary,
  rankHistory,
  rankMovers,
  rankPeriods,
  revealPeriods,
} from './rank-history';
import { ratingColor } from '../../core/theme/palette';

// Four regions over three years; D has no value in 2021, C is a coverage gap (flag "g") in 2023.
const index = new ObservationIndex({
  datasetId: 'xx-test',
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value', 'flag'],
  rows: [
    ['rate', 'A', '2021', 10],
    ['rate', 'B', '2021', 20],
    ['rate', 'C', '2021', 30],
    ['rate', 'A', '2022', 25],
    ['rate', 'B', '2022', 20],
    ['rate', 'C', '2022', 20],
    ['rate', 'D', '2022', 5],
    ['rate', 'A', '2023', 40],
    ['rate', 'B', '2023', 20],
    ['rate', 'C', '2023', 0, 'g'],
    ['rate', 'D', '2023', 5],
  ],
});
const peers = ['A', 'B', 'C', 'D'];
const places = [
  { id: 'A', peers },
  { id: 'C', peers },
];

describe('rankHistory', () => {
  it('ranks the highest value first without a direction, ties sharing the better rank', () => {
    const [a, c] = rankHistory(index, 'rate', places);
    expect(a.points.map((p) => [p.period, p.rank, p.of])).toEqual([
      ['2021', 3, 3],
      ['2022', 1, 4],
      ['2023', 1, 4],
    ]);
    // B and C tie at 20 in 2022: both are 2nd.
    expect(c.points.map((p) => [p.period, p.rank])).toEqual([
      ['2021', 1],
      ['2022', 2],
      ['2023', 4],
    ]);
  });

  it('ranks the lowest value first when lower is better', () => {
    const [a] = rankHistory(index, 'rate', places, 'lower-is-better');
    expect(a.points.map((p) => p.rank)).toEqual([1, 4, 4]);
  });

  it('gives a coverage gap no rank and leaves it out of the places ranked', () => {
    const [, c] = rankHistory(index, 'rate', places, undefined, new Set(['g']));
    expect(c.points.map((p) => p.period)).toEqual(['2021', '2022']);
    const [a] = rankHistory(index, 'rate', places, undefined, new Set(['g']));
    expect(a.points.at(-1)).toMatchObject({ period: '2023', rank: 1, of: 3 });
  });

  it('keeps only real values: the points carry the published value', () => {
    const [a] = rankHistory(index, 'rate', places);
    expect(a.points.map((p) => p.value)).toEqual([10, 25, 40]);
  });
});

describe('rank movers', () => {
  it('says places gained between the first and last ranked period, biggest riser first', () => {
    const { movers, skipped } = rankMovers(rankHistory(index, 'rate', places), undefined);
    expect(skipped).toBe(0);
    expect(movers.map((m) => [m.id, m.places, m.word])).toEqual([
      ['A', 2, 'up'],
      ['C', -3, 'down'],
    ]);
  });

  it('calls a rise better and a fall worse only with a direction', () => {
    const { movers } = rankMovers(
      rankHistory(index, 'rate', places, 'higher-is-better'),
      'higher-is-better',
    );
    expect(movers.map((m) => m.word)).toEqual(['better', 'worse']);
  });

  it('skips a place with a single ranked period', () => {
    // Cut to the first period: each place has a single ranked point.
    const history = revealPeriods(rankHistory(index, 'rate', places), 1);
    expect(rankMovers(history, undefined)).toEqual({ movers: [], skipped: 2 });
  });
});

describe('ranks across a break in the series', () => {
  const broken = new ObservationIndex({
    datasetId: 'd',
    version: 'v',
    columns: ['indicator', 'geo', 'period', 'value', 'flag'],
    rows: [
      ['frost', 'A', '2022', 114.07, null],
      ['frost', 'A', '2023', 93.74, 'b'],
      ['frost', 'A', '2025', 91.85, null],
      ['frost', 'B', '2022', 110.38, null],
      ['frost', 'B', '2023', 68.83, 'b'],
      ['frost', 'B', '2025', 119.69, null],
      ['frost', 'C', '2022', 90, null],
      ['frost', 'C', '2023', 91, 'b'],
    ],
  });
  const three = ['A', 'B', 'C'].map((id) => ({ id, peers }));

  it('marks the first period of the new method, and counts the places gained from there', () => {
    const history = rankHistory(broken, 'frost', three, undefined, new Set(), new Set(['b']));
    expect(history[0].points.map((p) => p.changed ?? null)).toEqual([null, '2023', null]);
    const { movers, skipped } = rankMovers(history, undefined);
    expect(movers.map((m) => [m.id, m.places, m.from.period, m.changed])).toEqual([
      ['B', 2, '2023', '2023'],
      ['A', -1, '2023', '2023'],
    ]);
    // C has one value since the method changed.
    expect(skipped).toBe(1);
  });
});

describe('rank view helpers', () => {
  it('lists the periods once and cuts the play to the first periods', () => {
    const history = rankHistory(index, 'rate', places);
    expect(rankPeriods(history)).toEqual(['2021', '2022', '2023']);
    const cut = revealPeriods(history, 2);
    expect(cut[0].points.map((p) => p.period)).toEqual(['2021', '2022']);
    expect(revealPeriods(history, null)).toBe(history);
  });

  it('notices that the number of places ranked changes', () => {
    expect(placesRankedVary(rankHistory(index, 'rate', places))).toBe(true);
    expect(placesRankedVary(rankHistory(index, 'rate', [{ id: 'A', peers: ['A', 'B'] }]))).toBe(
      false,
    );
  });

  it('offers ranks for observed, rankable indicators only', () => {
    expect(offersRanks({})).toBe(true);
    expect(offersRanks({ sensitivity: 'civic' })).toBe(false);
    expect(offersRanks({ categories: [{ code: 1, label: 'x' }] })).toBe(false);
    expect(offersRanks({ kind: 'modelled' })).toBe(false);
    expect(offersRanks(null)).toBe(false);
  });

  it('colours better and worse from the rating scale, higher and lower without a direction', () => {
    expect(moverColor('better')).toBe(ratingColor(0.6));
    expect(moverColor('worse')).toBe(ratingColor(-0.6));
    expect(moverColor('up')).not.toBe(moverColor('worse'));
    expect(moverColor('down')).not.toBe(moverColor('worse'));
    // A total of something bad (ADR-0097): up towards the highest is red.
    expect(moverColor('up', 'light', 'burden')).toBe(ratingColor(-0.6));
    expect(moverColor('down', 'light', 'burden')).toBe(ratingColor(0.6));
  });
});
