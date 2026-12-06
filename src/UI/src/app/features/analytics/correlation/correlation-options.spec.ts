import { testDataset } from '../../../testing/fake-data-source';
import {
  BUBBLE_MAX,
  BUBBLE_MIN,
  bubbleDiameter,
  feasibleLags,
  isYear,
  lagRows,
  nonPositiveCount,
  populationIndicator,
  populationPeriod,
  resolveLag,
  shiftYear,
  sizeKeyValues,
} from './correlation-options';

describe('correlation options', () => {
  it('counts the values a log axis cannot show', () => {
    expect(nonPositiveCount([1, 0.5, 3])).toBe(0);
    expect(nonPositiveCount([1, 0, -2, Number.NaN])).toBe(3);
  });

  it('offers the lags for which Y has a period, only between years', () => {
    expect(isYear('2024')).toBe(true);
    expect(isYear('2024-Q2')).toBe(false);
    expect(shiftYear('2020', -3)).toBe('2017');
    expect(feasibleLags('2020', ['2018', '2020', '2021', '2035', '2024-Q1'])).toEqual([-2, 0, 1]);
    expect(feasibleLags('2020-06', ['2020', '2021'])).toEqual([]);
    expect(feasibleLags('2020', ['2010', '2031'], 10)).toEqual([-10]);
  });

  it('keeps a feasible lag and falls back to the one nearest to 0 otherwise', () => {
    expect(resolveLag(2, '2', [-1, 0, 2])).toEqual({ value: 2, rejected: null });
    expect(resolveLag(5, '5', [-1, 0, 2])).toEqual({ value: 0, rejected: '5' });
    expect(resolveLag(5, '5', [-1, 2])).toEqual({ value: -1, rejected: '5' });
    expect(resolveLag(5, '5', [-2, 2])).toEqual({ value: 2, rejected: '5' });
    expect(resolveLag(null, 'soon', [-2, 3])).toEqual({ value: -2, rejected: 'soon' });
    expect(resolveLag(1, '1', [])).toEqual({ value: null, rejected: '1' });
    expect(resolveLag(null, null, [0, 1])).toEqual({ value: null, rejected: null });
  });

  it('computes r, ρ and n for each lag over the places with both values', () => {
    const xs = new Map([
      ['A', 1],
      ['B', 2],
      ['C', 3],
      ['D', 4],
    ]);
    const ys: Record<string, Map<string, number>> = {
      '2020': new Map([
        ['A', 10],
        ['B', 20],
        ['C', 30],
        ['D', 40],
      ]),
      '2021': new Map([
        ['A', 40],
        ['B', 30],
        ['C', 20],
      ]),
      '2022': new Map([['A', 1]]),
    };
    const rows = lagRows(xs, (p) => ys[p] ?? new Map(), '2020', [0, 1, 2]);
    expect(rows.map((r) => [r.k, r.period, r.n])).toEqual([
      [0, '2020', 4],
      [1, '2021', 3],
      [2, '2022', 1],
    ]);
    expect(rows[0].r).toBeCloseTo(1);
    expect(rows[0].rho).toBeCloseTo(1);
    expect(rows[1].r).toBeCloseTo(-1);
    expect(rows[2].r).toBeNull();
    expect(rows[2].rho).toBeNull();
    // On log axes r is computed on the logarithms, as plotted.
    const logged = lagRows(
      xs,
      (p) => ys[p] ?? new Map(),
      '2020',
      [0],
      (x, y) => [Math.log10(x), y],
    );
    expect(logged[0].r).toBeLessThan(0.99);
    expect(logged[0].rho).toBeCloseTo(1);
  });

  it('chooses the population indicator from the catalog concepts, by level and X’s period', () => {
    const indicator = testDataset().indicators[0];
    const datasets = [
      testDataset({
        id: 'xx-population',
        geoLevels: ['country', 'nuts3'],
        periods: ['2021', '2023', '2024'],
        indicators: [{ ...indicator, concept: 'population.domicile' }],
      }),
      testDataset({
        id: 'xx-census',
        geoLevels: ['nuts3', 'lau'],
        periods: ['2021'],
        indicators: [{ ...indicator, id: 'residents', concept: 'population.resident' }],
      }),
      // No concept: never a population for the dots, whatever its name.
      testDataset({ id: 'xx-people', geoLevels: ['nuts2'] }),
    ];
    const population = { datasetId: 'xx-population', indicatorId: 'population' };
    const census = { datasetId: 'xx-census', indicatorId: 'residents' };
    // X in 2024: the population of 2024 before the census of 2021; X in 2021: resident before domicile.
    expect(populationIndicator(datasets, 'XX', 'nuts3', '2024')).toEqual(population);
    expect(populationIndicator(datasets, 'XX', 'nuts3', '2021')).toEqual(census);
    expect(populationIndicator(datasets, 'XX', 'lau', '2024')).toEqual(census);
    expect(populationIndicator(datasets, 'XX', 'nuts2', '2024')).toBeNull();
    expect(populationIndicator(datasets, 'YY', 'nuts3', '2024')).toBeNull();
    expect(populationIndicator(datasets, 'XX', null, '2024')).toBeNull();
  });

  it('sizes by the population of X’s year, else the latest before, else the earliest', () => {
    const periods = ['2011', '2015', '2020'];
    expect(populationPeriod(periods, '2015')).toBe('2015');
    expect(populationPeriod(periods, '2018-Q3')).toBe('2015');
    expect(populationPeriod(periods, '2030')).toBe('2020');
    expect(populationPeriod(periods, '2001')).toBe('2011');
    expect(populationPeriod(periods, null)).toBe('2020');
    expect(populationPeriod([], '2020')).toBeNull();
  });

  it('sizes dots by area, with a floor, and keys them with round values', () => {
    expect(bubbleDiameter(400, 400)).toBe(BUBBLE_MAX);
    // A quarter of the population: half the diameter, a quarter of the area.
    expect(bubbleDiameter(100, 400)).toBe(BUBBLE_MAX / 2);
    expect(bubbleDiameter(0.0001, 400)).toBe(BUBBLE_MIN);
    expect(bubbleDiameter(5, 0)).toBe(BUBBLE_MIN);
    expect(sizeKeyValues(1_830_000)).toEqual([1_000_000, 100_000]);
    expect(sizeKeyValues(380)).toEqual([200, 20]);
    expect(sizeKeyValues(0)).toEqual([]);
  });
});
