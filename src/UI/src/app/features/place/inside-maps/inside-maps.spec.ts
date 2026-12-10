import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { BoundaryFeature, GeoLevel } from '../../../interfaces/geography';
import { testDataset } from '../../../testing/fake-data-source';
import { CategoryHighlight } from '../overview/place-overview';
import { RowView } from '../place-dataset.component';
import { childFeatures, insideLevels, insideValues, megabytes } from './inside-maps';

function metric(
  id: string,
  options: { levels?: GeoLevel[]; concept?: IndicatorDefinition['concept'] } = {},
): RowView {
  const indicator: IndicatorDefinition = {
    id: 'v',
    name: id,
    unit: '%',
    aggregation: 'none',
    decimals: 1,
    derivedLevels: [],
    ...(options.concept ? { concept: options.concept } : {}),
  };
  const dataset: DatasetInfo = testDataset({
    id,
    geoLevels: options.levels ?? ['country', 'nuts3'],
    indicators: [indicator],
  });
  return {
    row: { dataset, indicator, series: [] },
    latest: { period: '2024', value: 1 },
  } as unknown as RowView;
}

function highlight(id: string, metrics: RowView[]): CategoryHighlight {
  return {
    id,
    name: id,
    icon: 'map',
    metrics,
    valueCount: metrics.length,
    datasetCount: metrics.length,
  };
}

describe('insideValues', () => {
  it('takes each category’s best pick before any second pick, up to the maximum', () => {
    const picks = insideValues(
      [
        highlight('a', [metric('a1'), metric('a2')]),
        highlight('b', [metric('b1'), metric('b2')]),
        highlight('c', [metric('c1')]),
      ],
      'nuts3',
      4,
    );
    expect(picks.map((p) => p.dataset.id)).toEqual(['a1', 'b1', 'c1', 'a2']);
    expect(picks[0].own.latest?.period).toBe('2024');
  });

  it('skips datasets not published at the level, a repeated dataset and a second population', () => {
    const shared = metric('a1');
    const picks = insideValues(
      [
        highlight('a', [metric('far', { levels: ['country'] }), shared]),
        highlight('b', [shared, metric('p1', { concept: 'population.resident' })]),
        highlight('c', [metric('p2', { concept: 'population.domicile' })]),
      ],
      'nuts3',
    );
    expect(picks.map((p) => p.dataset.id)).toEqual(['a1', 'p2']);
  });

  it('is empty without highlights', () => {
    expect(insideValues([], 'nuts3')).toEqual([]);
  });
});

describe('childFeatures', () => {
  const feature = (id: string): BoundaryFeature => ({
    type: 'Feature',
    id,
    properties: { id, name: id },
    geometry: { type: 'Polygon', coordinates: [] },
  });

  it('keeps only the features of the places, in the file’s order', () => {
    const all = [feature('A'), feature('B'), feature('C')];
    expect(childFeatures(all, new Set(['C', 'A'])).map((f) => f.id)).toEqual(['A', 'C']);
    expect(childFeatures(all, new Set())).toEqual([]);
  });
});

describe('insideLevels', () => {
  it('keeps the levels with boundaries and places, marking the heavy ones', () => {
    const groups = [
      { level: 'nuts2' as GeoLevel, places: [{ id: 'R1' }] },
      { level: 'nuts3' as GeoLevel, places: [{ id: 'C1' }, { id: 'C2' }] },
      { level: 'lau' as GeoLevel, places: [] },
      { level: 'nuts1' as GeoLevel, places: [{ id: 'O' }] },
    ];
    expect(insideLevels(groups, ['nuts2', 'nuts3', 'lau'], (l) => l === 'nuts3')).toEqual([
      { id: 'nuts2', places: ['R1'], heavy: false },
      { id: 'nuts3', places: ['C1', 'C2'], heavy: true },
    ]);
  });
});

describe('megabytes', () => {
  it('writes megabytes with one decimal, nothing when unknown', () => {
    expect(megabytes(1_900_000, 'en')).toBe('1.9 MB');
    expect(megabytes(null, 'en')).toBe('');
    expect(megabytes(0, 'en')).toBe('');
  });
});
