import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { testDataset } from '../../../testing/fake-data-source';
import { gini, coefficientOfVariation, periodSpread } from '../../../shared/analytics/inequality';
import {
  applyWeighting,
  periodRuns,
  periodWeighting,
  placesWithoutWeight,
  weightedCv,
  weightedGini,
  weightedLorenz,
  weightedMean,
  weightedPairs,
  weightNeeds,
  weightReason,
  weightRuns,
  weightSources,
} from './gaps-weights';

const pairs = (values: number[], weights: number[]) =>
  values.map((value, i) => ({ value, weight: weights[i] }));

describe('weighted inequality (wave 22, Gaps "Weight by population")', () => {
  it('weighted Gini: equal weights give the unweighted Gini, a weight of k counts as k places', () => {
    // [1, 2, 3]: 2·(1 + 4 + 9) / (3·6) − 4/3 = 2/9.
    expect(weightedGini(pairs([1, 2, 3], [5, 5, 5]))).toBeCloseTo(2 / 9, 12);
    expect(weightedGini(pairs([1, 2, 3], [5, 5, 5]))).toBeCloseTo(gini([1, 2, 3])!, 12);
    // [1 (×2), 3 (×1)] is [1, 1, 3]: P = 0, 2/3, 1; L = 0, 2/5, 1; 1 − (2/3·2/5 + 1/3·7/5) = 4/15.
    expect(weightedGini(pairs([3, 1], [1, 2]))).toBeCloseTo(4 / 15, 12);
    expect(weightedGini(pairs([3, 1], [1, 2]))).toBeCloseTo(gini([1, 1, 3])!, 12);
    // 90 % of the people hold nothing: 0.9.
    expect(weightedGini(pairs([0, 10], [9, 1]))).toBeCloseTo(0.9, 12);
    expect(weightedGini(pairs([4, 4, 4], [1, 7, 30]))).toBeCloseTo(0, 12);
  });

  it('weighted Gini is null under 2 places, with a negative value, a weight not above 0 or a total of 0', () => {
    expect(weightedGini(pairs([5], [1]))).toBeNull();
    expect(weightedGini(pairs([-1, 2], [1, 1]))).toBeNull();
    expect(weightedGini(pairs([1, 2], [0, 1]))).toBeNull();
    expect(weightedGini(pairs([1, 2], [Number.NaN, 1]))).toBeNull();
    expect(weightedGini(pairs([0, 0], [1, 1]))).toBeNull();
  });

  it('weighted mean and coefficient of variation: the spread of the people around their mean', () => {
    // [1 (×2), 3]: μ = 5/3; variance = (2·4/9 + 16/9) / 3 = 8/9; CV = √(8/9) / (5/3) = √8 / 5.
    expect(weightedMean(pairs([1, 3], [2, 1]))).toBeCloseTo(5 / 3, 12);
    expect(weightedCv(pairs([1, 3], [2, 1]))).toBeCloseTo(Math.sqrt(8) / 5, 12);
    expect(weightedCv(pairs([1, 3], [2, 1]))).toBeCloseTo(coefficientOfVariation([1, 1, 3])!, 12);
    expect(weightedCv(pairs([2, 4, 9], [3, 3, 3]))).toBeCloseTo(
      coefficientOfVariation([2, 4, 9])!,
      12,
    );
    expect(weightedCv(pairs([7], [1]))).toBeNull();
    expect(weightedCv(pairs([-1, 1], [1, 1]))).toBeNull();
    expect(weightedMean([])).toBeNull();
  });

  it('weighted Lorenz: the share of the people across, of Σ wx up', () => {
    const curve = weightedLorenz(pairs([3, 1], [1, 2]))!;
    expect(curve.map((p) => p.places)).toEqual([0, 2 / 3, 1]);
    expect(curve[1].total).toBeCloseTo(0.4, 12);
    expect(curve.at(-1)).toEqual({ places: 1, total: 1 });
    expect(weightedLorenz(pairs([1, -2], [1, 1]))).toBeNull();
    // Thinned evenly beyond the most points, ends kept.
    const many = weightedLorenz(
      pairs(
        Array.from({ length: 1000 }, (_, i) => i + 1),
        Array.from({ length: 1000 }, () => 1),
      ),
      11,
    )!;
    expect(many).toHaveLength(11);
    expect(many[0]).toEqual({ places: 0, total: 0 });
    expect(many.at(-1)).toEqual({ places: 1, total: 1 });
  });

  it('leaves out and counts the places without a population above 0', () => {
    const values = new Map([
      ['a', 1],
      ['b', 3],
      ['c', 5],
      ['d', 7],
    ]);
    const weights = new Map([
      ['a', 2],
      ['b', 1],
      ['c', 0],
    ]);
    const { pairs: kept, withoutWeight } = weightedPairs(values, weights);
    expect(kept).toEqual([
      { value: 1, weight: 2 },
      { value: 3, weight: 1 },
    ]);
    expect(withoutWeight).toBe(2);
    const w = periodWeighting('2022', values, weights, 'rate');
    expect(w).toMatchObject({ hasPopulation: true, n: 2, withoutWeight: 2 });
    expect(w.gini).toBeCloseTo(4 / 15, 12);
    expect(w.mean).toBeCloseTo(5 / 3, 12);
    // No population of the year: nothing weighted, every place counted as without one.
    expect(periodWeighting('2022', values, null, 'rate')).toMatchObject({
      hasPopulation: false,
      n: 0,
      withoutWeight: 4,
      gini: null,
      cv: null,
      mean: null,
    });
    // Without a ratio basis, or with a value below 0: no Gini or CV, the mean stays.
    expect(periodWeighting('2022', values, weights, null)).toMatchObject({ gini: null, cv: null });
    const negative = periodWeighting('2022', new Map([...values, ['a', -1]]), weights, 'rate');
    expect(negative.gini).toBeNull();
    expect(negative.mean).toBeCloseTo(1 / 3, 12);
    // Over periods: c and d once each; a period without a population of its year is not counted here.
    const periods = [
      { period: '2021', values },
      { period: '2022', values },
      { period: '2023', values },
    ];
    const weightsAt = new Map([
      ['2021', weights],
      ['2022', new Map([...weights, ['d', 4]])],
      ['2023', null],
    ]);
    expect(placesWithoutWeight(periods, weightsAt)).toBe(2);
  });

  it('weights Gini and the CV of a spread and keeps the fifths', () => {
    const values = new Map(['a', 'b', 'c', 'd', 'e'].map((id, i) => [id, i + 1] as const));
    const spread = periodSpread('2022', values, 'rate');
    const weighting = periodWeighting(
      '2022',
      values,
      new Map([...values].map(([id]) => [id, 1])),
      'rate',
    );
    const shown = applyWeighting(spread, weighting);
    expect(shown.gini).toBeCloseTo(spread.gini!, 12);
    expect(shown.bottom).toBe(spread.bottom);
    expect(shown.ratio).toBe(spread.ratio);
  });
});

function indicator(id: string, concept?: IndicatorDefinition['concept']): IndicatorDefinition {
  return {
    id,
    name: id,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...(concept ? { concept } : {}),
  };
}

const RESIDENT: DatasetInfo = testDataset({
  id: 'xx-resident',
  geoLevels: ['nuts3'],
  periods: ['2014', '2015', '2016'],
  indicators: [indicator('population', 'population.resident')],
});
const DOMICILE: DatasetInfo = testDataset({
  id: 'xx-domicile',
  geoLevels: ['nuts3', 'lau'],
  periods: ['2010', '2011', '2012', '2013', '2014', '2015', '2016'],
  indicators: [indicator('population_domicile', 'population.domicile')],
});
const CENSUS: DatasetInfo = testDataset({
  id: 'xx-census',
  geoLevels: ['nuts3'],
  periods: ['2011'],
  indicators: [indicator('resident_population', 'population.resident')],
});

describe('weight sources (the catalog population of the same year, ADR-0057)', () => {
  it('keeps the population holding the most of the periods, and finds the same year only', () => {
    const sources = weightSources([CENSUS, RESIDENT, DOMICILE], 'XX', 'nuts3', [
      '2011',
      '2015',
      '2016',
      '2017',
    ]);
    // The resident population holds 2015 and 2016; the domicile one 2011, 2015 and 2016: it is kept for all three.
    expect([...sources].map(([p, s]) => [p, s.population.ref.datasetId, s.period])).toEqual([
      ['2011', 'xx-domicile', '2011'],
      ['2015', 'xx-domicile', '2015'],
      ['2016', 'xx-domicile', '2016'],
    ]);
    // A year the kept one lacks takes the next that holds it.
    const mixed = weightSources([CENSUS, RESIDENT], 'XX', 'nuts3', ['2011', '2015', '2016']);
    expect([...mixed].map(([p, s]) => [p, s.population.ref.datasetId])).toEqual([
      ['2011', 'xx-census'],
      ['2015', 'xx-resident'],
      ['2016', 'xx-resident'],
    ]);
    // Same cover: resident before domicile.
    const resident = weightSources([DOMICILE, RESIDENT], 'XX', 'nuts3', ['2015', '2016']);
    expect([...resident.values()].map((s) => s.population.ref.datasetId)).toEqual([
      'xx-resident',
      'xx-resident',
    ]);
    // Another country, a level without one, no periods: none.
    expect(weightSources([RESIDENT], 'YY', 'nuts3', ['2015']).size).toBe(0);
    expect(weightSources([RESIDENT], 'XX', 'lau', ['2015']).size).toBe(0);
    expect(weightSources([RESIDENT], 'XX', null, ['2015']).size).toBe(0);
  });

  it('takes the population period of the same year (a quarter of the year reads its year)', () => {
    const sources = weightSources([RESIDENT], 'XX', 'nuts3', ['2015-Q4']);
    expect(sources.get('2015-Q4')?.period).toBe('2015');
  });

  it('groups what to load and the runs of each population', () => {
    const sources = weightSources([RESIDENT, DOMICILE], 'XX', 'nuts3', ['2012', '2013', '2014']);
    expect(weightNeeds(sources)).toEqual([
      { datasetId: 'xx-domicile', periods: ['2012', '2013', '2014'] },
    ]);
    const runs = weightRuns(['2012', '2013', '2014'], sources);
    expect(runs.map((r) => [r.population.ref.datasetId, r.periods])).toEqual([
      ['xx-domicile', ['2012', '2013', '2014']],
    ]);
  });

  it('offers the weighting for rates with a population of a period only', () => {
    const sources = weightSources([RESIDENT], 'XX', 'nuts3', ['2015']);
    expect(weightReason('rate', sources, true)).toBeNull();
    expect(weightReason('total', sources, true)).toBe('rates-only');
    expect(weightReason(null, sources, true)).toBe('rates-only');
    expect(weightReason('rate', new Map(), true)).toBe('no-population');
    expect(weightReason('rate', new Map(), false)).toBeNull();
  });

  it('writes periods as runs', () => {
    const all = ['2010', '2011', '2012', '2013', '2015', '2016'];
    expect(periodRuns(all, ['2010', '2011', '2012', '2015'])).toEqual([['2010', '2012'], ['2015']]);
    expect(periodRuns(all, [])).toEqual([]);
    expect(periodRuns(all, all)).toEqual([['2010', '2016']]);
  });
});
