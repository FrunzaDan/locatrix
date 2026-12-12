import { localiseCatalog } from '../../core/data/catalog-text';
import { testCatalog, testDataset } from '../../testing/fake-data-source';
import {
  catchUp,
  coefficientOfVariation,
  fifths,
  gini,
  lorenzCurve,
  periodSpread,
  ratioBasis,
} from './inequality';

/**
 * Real sample: GDP per inhabitant (EUR, Eurostat via `ro-gdp-nuts3`) of six counties, 2012 (flag "b") and 2022:
 * Bihor RO111, Bistrița-Năsăud RO112, Cluj RO113, Alba RO125, Brașov RO126, Bucharest RO321.
 */
const GDP_2012 = new Map([
  ['RO111', 5300],
  ['RO112', 5400],
  ['RO113', 8600],
  ['RO125', 5600],
  ['RO126', 7700],
  ['RO321', 17400],
]);
const GDP_2022 = new Map([
  ['RO111', 11600],
  ['RO112', 8800],
  ['RO113', 21800],
  ['RO125', 11500],
  ['RO126', 14900],
  ['RO321', 42800],
]);

/** Gini from its definition: the mean absolute difference over every ordered pair ÷ twice the mean. */
function pairwiseGini(values: readonly number[]): number {
  const n = values.length;
  const m = values.reduce((s, v) => s + v, 0) / n;
  let sum = 0;
  for (const a of values) {
    for (const b of values) {
      sum += Math.abs(a - b);
    }
  }
  return sum / (2 * n * n * m);
}

describe('inequality (wave 20b, the Gaps tab)', () => {
  it('gives the Gini of known vectors', () => {
    expect(gini([1, 1, 1, 1])).toBe(0);
    expect(gini([0, 0, 0, 1])).toBeCloseTo(0.75, 10);
    expect(gini([1, 2, 3, 4, 5])).toBeCloseTo(4 / 15, 10);
    expect(gini([5, 1, 4, 2, 3])).toBeCloseTo(4 / 15, 10);
  });

  it('refuses Gini for fewer than two values, a negative value or a sum of 0', () => {
    expect(gini([3])).toBeNull();
    expect(gini([1, -1, 2])).toBeNull();
    expect(gini([0, 0, 0])).toBeNull();
  });

  it('matches the pairwise definition on the counties’ GDP per inhabitant', () => {
    const values = [...GDP_2022.values()];
    expect(gini(values)).toBeCloseTo(pairwiseGini(values), 12);
    expect(gini(values)).toBeCloseTo(0.3055, 4);
    // Population standard deviation ÷ mean (18,566.67 EUR).
    expect(coefficientOfVariation(values)).toBeCloseTo(0.6239, 4);
  });

  it('draws the Lorenz curve from (0, 0) to (1, 1), smallest first, and thins long lists', () => {
    const curve = lorenzCurve([0, 0, 0, 1])!;
    expect(curve).toEqual([
      { places: 0, total: 0 },
      { places: 0.25, total: 0 },
      { places: 0.5, total: 0 },
      { places: 0.75, total: 0 },
      { places: 1, total: 1 },
    ]);
    const long = lorenzCurve(
      Array.from({ length: 3000 }, (_, i) => i + 1),
      101,
    )!;
    expect(long).toHaveLength(101);
    expect(long[0]).toEqual({ places: 0, total: 0 });
    expect(long.at(-1)).toEqual({ places: 1, total: 1 });
    expect(long[50].places).toBeCloseTo(0.5, 10);
    expect(lorenzCurve([1, -2])).toBeNull();
  });

  it('splits the places into fifths by value, ties by id, and needs five places', () => {
    const split = fifths(GDP_2022)!;
    // Six counties: one per fifth (⌊6 / 5⌋).
    expect(split.bottom.ids).toEqual(['RO112']);
    expect(split.top.ids).toEqual(['RO321']);
    expect(split.top.mean).toBe(42800);
    const tied = fifths(
      new Map([
        ['b', 1],
        ['a', 1],
        ['c', 2],
        ['d', 3],
        ['e', 4],
      ]),
    )!;
    expect(tied.bottom.ids).toEqual(['a']);
    expect(fifths(new Map([['a', 1]]))).toBeNull();
  });

  it('gives a period’s spread, the ratio measures only with a ratio basis', () => {
    const spread = periodSpread('2022', GDP_2022, 'rate');
    expect(spread.n).toBe(6);
    expect(spread.gini).toBeCloseTo(0.3055, 4);
    expect(spread.ratio).toBeCloseTo(42800 / 8800, 10);
    expect(spread.gap).toBe(42800 - 8800);
    const plain = periodSpread('2022', GDP_2022, null);
    expect(plain.gini).toBeNull();
    expect(plain.cv).toBeNull();
    expect(plain.ratio).toBeNull();
    expect(plain.gap).toBe(42800 - 8800);
    const negative = periodSpread(
      '2022',
      new Map([
        ['a', -1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
        ['e', 5],
      ]),
      'rate',
    );
    expect(negative.negatives).toBe(1);
    expect(negative.gini).toBeNull();
    expect(negative.ratio).toBeNull();
  });

  it('decides the ratio basis from the traits', () => {
    expect(ratioBasis({ aggregation: 'sum', unit: 'lei' })).toBe('total');
    expect(ratioBasis({ aggregation: 'none', unit: 'EUR per inhabitant' })).toBe('rate');
    expect(ratioBasis({ aggregation: 'none', unit: '%' })).toBe('rate');
    expect(ratioBasis({ aggregation: 'none', unit: 'percent' })).toBe('rate');
    expect(ratioBasis({ aggregation: 'none', unit: 'per 1,000 inhabitants' })).toBe('rate');
    expect(ratioBasis({ aggregation: 'none', unit: '°C' })).toBeNull();
    expect(ratioBasis({ aggregation: 'none', unit: 'years' })).toBeNull();
    expect(ratioBasis({ aggregation: 'none', unit: 'points (1–10)' })).toBeNull();
    expect(ratioBasis({ aggregation: 'none', unit: 'km', concept: 'area.km2' })).toBe('total');
  });

  it('keeps the rate basis of an indicator whose unit the catalog translated (ro)', () => {
    const indicator = (id: string, unit: string) => ({
      id,
      name: id,
      unit,
      aggregation: 'none' as const,
      decimals: 0,
      derivedLevels: [],
    });
    const ro = localiseCatalog(
      testCatalog([
        testDataset({
          indicators: [
            indicator('spend', 'lei per inhabitant'),
            indicator('births', 'per 1,000 inhabitants'),
            indicator('age', 'years'),
          ],
        }),
      ]),
      {
        'lei per inhabitant': 'lei pe locuitor',
        'per 1,000 inhabitants': 'la 1.000 de locuitori',
        years: 'ani',
      },
    );
    const [spend, births, age] = ro.datasets[0].indicators;
    expect([spend.unit, births.unit, age.unit]).toEqual([
      'lei pe locuitor',
      'la 1.000 de locuitori',
      'ani',
    ]);
    expect(ratioBasis(spend)).toBe('rate');
    expect(ratioBasis(births)).toBe('rate');
    expect(ratioBasis(age)).toBeNull();
  });

  it('sets each county’s 2012 GDP per inhabitant against its change to 2022', () => {
    const diff = catchUp(GDP_2012, GDP_2022, 'diff');
    expect(diff.points.find((p) => p.id === 'RO113')!.change).toBe(13200);
    // Ranks of the start [1, 2, 5, 3, 4, 6] against the change [3, 1, 5, 2, 4, 6]: Σd² = 6, ρ = 1 − 36 / 210.
    expect(diff.rho).toBeCloseTo(1 - 36 / 210, 10);
    expect(diff.partial).toBeNull();
    const pct = catchUp(GDP_2012, GDP_2022, 'pct');
    expect(pct.points.find((p) => p.id === 'RO111')!.change).toBeCloseTo((6300 / 5300) * 100, 10);
  });

  it('counts the places left out and holds the control fixed over the places that have it', () => {
    const start = new Map([...GDP_2012, ['RO999', 0]]);
    const end = new Map([...GDP_2022, ['RO999', 10], ['RO998', 5]]);
    const pct = catchUp(start, end, 'pct');
    expect(pct.baseNotPositive).toBe(1);
    expect(pct.missingEnd).toBe(1);
    expect(pct.points).toHaveLength(6);
    // A control equal to the start: nothing of the start is left once it is held fixed.
    const control = new Map(GDP_2012);
    control.delete('RO321');
    const held = catchUp(GDP_2012, GDP_2022, 'diff', control);
    expect(held.partial!.n).toBe(5);
    expect(held.partial!.rho).toBeNull();
    const other = catchUp(
      GDP_2012,
      GDP_2022,
      'diff',
      new Map([
        ['RO111', 3],
        ['RO112', 1],
        ['RO113', 2],
        ['RO125', 6],
        ['RO126', 5],
        ['RO321', 4],
      ]),
    );
    expect(other.partial!.n).toBe(6);
    expect(other.partial!.rho).not.toBeNull();
    expect(Math.abs(other.partial!.rho!)).toBeLessThanOrEqual(1);
  });
});
