import { PlaceArtifact } from '../../../interfaces/place';
import { populationFact } from './place-facts';

describe('populationFact', () => {
  const file = {
    datasets: [
      {
        id: 'pop-domicile',
        version: 'v',
        periods: ['2023', '2024'],
        indicators: [
          { id: 'population', values: [10, 11], latest: { period: '2024', value: 11, of: 3 } },
        ],
      },
      {
        id: 'pop-resident',
        version: 'v',
        periods: ['2022'],
        indicators: [{ id: 'population', values: [null] }],
      },
    ],
  } as unknown as PlaceArtifact;

  it('picks the first candidate the file has a latest value of', () => {
    expect(
      populationFact(file, [
        { datasetId: 'pop-resident', indicatorId: 'population' },
        { datasetId: 'pop-domicile', indicatorId: 'population' },
      ]),
    ).toEqual({
      ref: { datasetId: 'pop-domicile', indicatorId: 'population' },
      value: 11,
      period: '2024',
    });
  });

  it('is null without a file, candidates or a value', () => {
    expect(
      populationFact(null, [{ datasetId: 'pop-domicile', indicatorId: 'population' }]),
    ).toBeNull();
    expect(populationFact(file, [])).toBeNull();
    expect(
      populationFact(file, [{ datasetId: 'pop-resident', indicatorId: 'population' }]),
    ).toBeNull();
  });
});
