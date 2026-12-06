import { DatasetInfo, IndicatorConcept } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { testDataset } from '../../testing/fake-data-source';
import { areaAt, isDenominator, populationsAt } from './indicator-concepts';

function dataset(
  id: string,
  geoLevels: GeoLevel[],
  first: number,
  last: number,
  concept?: IndicatorConcept,
): DatasetInfo {
  const base = testDataset().indicators[0];
  return testDataset({
    id,
    geoLevels,
    periods: Array.from({ length: last - first + 1 }, (_, i) => String(first + i)),
    indicators: [{ ...base, id: 'value', ...(concept ? { concept } : {}) }],
  });
}

/**
 * A country shaped like the published one (2026-12-05): a population by domicile of every municipality and county since
 * 1992, a resident population by county since 2014, another by county and region since 2000, a census of 2021 and the
 * area of every place.
 */
const DATASETS = [
  dataset('xx-population-uat', ['lau', 'nuts3', 'country'], 1992, 2026, 'population.domicile'),
  dataset(
    'xx-population-change-nuts3',
    ['nuts3', 'nuts2', 'country'],
    2000,
    2026,
    'population.resident',
  ),
  dataset('xx-population-nuts3', ['nuts3', 'country'], 2014, 2025, 'population.resident'),
  dataset('xx-census-2021-uat', ['lau', 'nuts3', 'country'], 2021, 2021, 'population.resident'),
  dataset('xx-uat-area', ['lau', 'nuts3', 'country'], 2026, 2026, 'area.km2'),
  dataset('xx-spend', ['lau', 'nuts3', 'country'], 2020, 2024),
];

const first = (level: GeoLevel, period: string | null) =>
  populationsAt(DATASETS, 'XX', level, period)[0]?.ref.datasetId;

describe('indicator concepts (ADR-0057)', () => {
  it('keeps the municipalities on the population by domicile in every year but the census one', () => {
    // As the deployment's list did before (domicile first): only 2021 takes the census, held that very year.
    for (const period of ['1995', '2015', '2020', '2022', '2025', '2025-2026']) {
      expect([period, first('lau', period)]).toEqual([period, 'xx-population-uat']);
    }
    expect(first('lau', '2021')).toBe('xx-census-2021-uat');
  });

  it('prefers a resident population of the same year by county, else the latest earlier one', () => {
    expect(first('nuts3', '2024')).toBe('xx-population-change-nuts3');
    expect(first('nuts3', '2010')).toBe('xx-population-change-nuts3');
    // Before every resident population: the population by domicile holds the year.
    expect(first('nuts3', '1995')).toBe('xx-population-uat');
    // Regions publish only one population; without a period, resident first.
    expect(first('nuts2', '2024')).toBe('xx-population-change-nuts3');
    expect(first('nuts3', null)).toBe('xx-population-change-nuts3');
  });

  it('prefers a published dataset to a partial one when year and concept tie', () => {
    const datasets = DATASETS.map((d) =>
      d.id === 'xx-population-change-nuts3' ? { ...d, status: 'partial' as const } : d,
    );
    expect(populationsAt(datasets, 'XX', 'nuts3', '2024')[0]?.ref.datasetId).toBe(
      'xx-population-nuts3',
    );
    // A year only the partial one holds still goes to it.
    expect(populationsAt(datasets, 'XX', 'nuts3', '2026')[0]?.ref.datasetId).toBe(
      'xx-population-change-nuts3',
    );
  });

  it('puts a population with nothing in or before the year last, still offered', () => {
    const refs = populationsAt(DATASETS, 'XX', 'lau', '2005').map((c) => c.ref.datasetId);
    expect(refs).toEqual(['xx-population-uat', 'xx-census-2021-uat']);
  });

  it('finds the area of a level and tells denominators from other indicators', () => {
    expect(areaAt(DATASETS, 'XX', 'lau')?.ref).toEqual({
      datasetId: 'xx-uat-area',
      indicatorId: 'value',
    });
    expect(areaAt(DATASETS, 'XX', 'nuts2')).toBeNull();
    expect(areaAt(DATASETS, 'YY', 'lau')).toBeNull();
    expect(DATASETS.map((d) => isDenominator(d.indicators[0]))).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});
