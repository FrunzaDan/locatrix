import { IndicatorOption } from '../../interfaces/catalog';
import { testDataset } from '../../testing/fake-data-source';
import { TEST_KNOWLEDGE } from '../../testing/test-knowledge';
import { conceptSummaries } from './concepts';

const option = (datasetId: string, indicatorId: string): IndicatorOption => {
  const indicator = { ...testDataset().indicators[0], id: indicatorId };
  return {
    key: `${datasetId}/${indicatorId}`,
    ref: { datasetId, indicatorId },
    dataset: testDataset({ id: datasetId, indicators: [indicator] }),
    indicator,
  };
};

describe('conceptSummaries (ADR-0100)', () => {
  it('lists each concept once with its published figures and leads to the best one’s connected data', () => {
    const concepts = conceptSummaries(
      TEST_KNOWLEDGE.concepts,
      [option('xx-income', 'income'), option('xx-population', 'population')],
      (t) => t['en'],
    );
    // Doctors has no published figure here; the income one retired from the catalog is passed over.
    expect(concepts.map((c) => [c.id, c.indicators.length, c.datasets])).toEqual([
      ['people', 1, 1],
      ['income', 1, 1],
    ]);
    expect(concepts[1].link).toEqual({
      commands: ['/datasets', 'xx-income'],
      fragment: 'connected-income',
    });
  });
});
