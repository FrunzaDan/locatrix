import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact } from '../../interfaces/place';
import { testDataset } from '../../testing/fake-data-source';
import { locator, previewFacts, unionBounds } from './place-preview';

function indicator(id: string, extra: Partial<IndicatorDefinition> = {}): IndicatorDefinition {
  return {
    id,
    name: id,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...extra,
  };
}

const DATASETS: Record<string, DatasetInfo> = {
  pop: testDataset({
    id: 'pop',
    sourceIds: ['ins'],
    indicators: [
      indicator('total', { concept: 'population.domicile' }),
      indicator('stable', { concept: 'population.resident' }),
    ],
  }),
  mix: testDataset({
    id: 'mix',
    indicators: [
      indicator('plain'),
      indicator('identity', { sensitivity: 'identity' }),
      indicator('modelled', { kind: 'modelled' }),
      indicator('unranked'),
    ],
  }),
};

function value(id: string, v: number, percentile?: number, tied = 0) {
  return {
    id,
    values: [v],
    latest: {
      period: '2024',
      value: v,
      of: 100,
      tied,
      ...(percentile === undefined ? {} : { percentile }),
    },
  };
}

function file(): PlaceArtifact {
  return {
    datasets: [
      { id: 'pop', indicators: [value('stable', 5, 20), value('total', 7, 95)] },
      {
        id: 'mix',
        indicators: [
          value('plain', 100, 5),
          value('identity', 2, 99),
          value('modelled', 3, 99),
          value('unranked', 4),
          value('missing', 4, 50),
        ],
      },
      { id: 'gone', indicators: [value('x', 1, 50)] },
    ],
  } as unknown as PlaceArtifact;
}

describe('previewFacts', () => {
  const facts = previewFacts(file(), (id) => DATASETS[id]);

  it('prefers the domicile population and names its dataset and sources', () => {
    expect(facts.population).toMatchObject({
      value: 7,
      period: '2024',
      datasetId: 'pop',
      sourceIds: ['ins'],
    });
  });

  it('counts only ranked observed values with a published percentile', () => {
    expect(facts.percentiles).toEqual([20, 95, 5]);
    expect(facts.ranked).toBe(3);
    expect(facts.top).toBe(1);
    expect(facts.bottom).toBe(1);
  });

  it('does not count a value more than a quarter of the places hold as the bottom', () => {
    const at = (tied: number) =>
      previewFacts(
        {
          datasets: [{ id: 'mix', indicators: [value('plain', 100, 0, tied)] }],
        } as unknown as PlaceArtifact,
        (id) => DATASETS[id],
      ).bottom;
    expect(at(24)).toBe(1);
    expect(at(25)).toBe(0);
  });

  it('has no population when no indicator names the concept', () => {
    const none = previewFacts(
      {
        datasets: [{ id: 'mix', indicators: [value('plain', 1, 50)] }],
      } as unknown as PlaceArtifact,
      (id) => DATASETS[id],
    );
    expect(none.population).toBeNull();
    expect(none.ranked).toBe(1);
  });
});

describe('locator', () => {
  it('unions boxes and gives null for none', () => {
    expect(unionBounds([])).toBeNull();
    expect(
      unionBounds([
        [0, 0, 1, 1],
        [2, -1, 3, 0.5],
      ]),
    ).toEqual([0, -1, 3, 1]);
  });

  it('draws the place inside the country, north up', () => {
    const l = locator([0, 0, 1, 1], [0, 0, 10, 10], 100, 100);
    expect(l).not.toBeNull();
    expect(l!.x).toBeCloseTo(0);
    expect(l!.y + l!.h).toBeCloseTo(l!.height);
    expect(l!.width).toBeLessThanOrEqual(100);
    expect(l!.height).toBeLessThanOrEqual(100);
  });

  it('keeps a tiny place visible and inside the drawing', () => {
    const l = locator([9.99, 9.99, 10, 10], [0, 0, 10, 10], 100, 100)!;
    expect(l.w).toBeGreaterThanOrEqual(4);
    expect(l.x + l.w).toBeLessThanOrEqual(l.width + 1e-9);
    expect(l.y).toBeGreaterThanOrEqual(0);
  });

  it('is null for a country box without extent', () => {
    expect(locator([0, 0, 1, 1], [5, 5, 5, 5], 100, 100)).toBeNull();
  });
});
