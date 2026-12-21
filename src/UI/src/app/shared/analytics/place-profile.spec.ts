import { testDataset } from '../../testing/fake-data-source';
import { ObservationRow } from '../../interfaces/observations';
import { ObservationIndex } from './observation-index';
import { placeProfile } from './place-profile';

function index(datasetId: string, rows: ObservationRow[]): ObservationIndex {
  return new ObservationIndex({
    datasetId,
    version: 'test',
    columns: ['indicator', 'geo', 'period', 'value'],
    rows,
  });
}

const peers = new Set(['A1', 'A2', 'A3']);
const population = testDataset({ id: 'pop' });
const popIndex = index('pop', [
  ['population', 'A', '2023', 600],
  ['population', 'A1', '2023', 100],
  ['population', 'A2', '2023', 200],
  ['population', 'A3', '2023', 300],
  ['population', 'A', '2024', 660],
  ['population', 'A1', '2024', 110],
  ['population', 'A2', '2024', 220],
]);

describe('placeProfile', () => {
  it('uses the latest period of the place and ranks it among peers with a value', () => {
    const [group] = placeProfile({
      placeId: 'A2',
      peerIds: peers,
      countryId: 'A',
      datasets: [population],
      indexes: new Map([['pop', popIndex]]),
    });
    expect(group.dataset.id).toBe('pop');
    expect(group.rows[0]).toMatchObject({
      period: '2024',
      value: 220,
      rank: 1,
      of: 2,
      countryValue: 660,
    });
  });

  it('falls back to the latest period when the preferred one has no value for the place', () => {
    const [group] = placeProfile({
      placeId: 'A3',
      peerIds: peers,
      countryId: 'A',
      datasets: [population],
      indexes: new Map([['pop', popIndex]]),
      preferredPeriod: () => '2024',
    });
    expect(group.rows[0]).toMatchObject({ period: '2023', value: 300, rank: 1, of: 3 });
  });

  it('honours the preferred period when the place has a value there', () => {
    const [group] = placeProfile({
      placeId: 'A1',
      peerIds: peers,
      countryId: 'A',
      datasets: [population],
      indexes: new Map([['pop', popIndex]]),
      preferredPeriod: () => '2023',
    });
    expect(group.rows[0]).toMatchObject({ period: '2023', value: 100, rank: 3, of: 3 });
  });

  it('ranks the lowest value first when lower is better', () => {
    const rate = testDataset({
      id: 'pop',
      indicators: population.indicators.map((i) => ({
        ...i,
        aggregation: 'none',
        direction: 'lower-is-better',
      })),
    });
    const [group] = placeProfile({
      placeId: 'A1',
      peerIds: peers,
      countryId: 'A',
      datasets: [rate],
      indexes: new Map([['pop', popIndex]]),
      preferredPeriod: () => '2023',
    });
    expect(group.rows[0]).toMatchObject({ period: '2023', value: 100, rank: 1, of: 3 });
  });

  it('keeps indicators without data as empty rows and skips datasets that are not loaded', () => {
    const groups = placeProfile({
      placeId: 'B9',
      peerIds: peers,
      countryId: 'A',
      datasets: [population, testDataset({ id: 'not-loaded' })],
      indexes: new Map([['pop', popIndex]]),
    });
    expect(groups.map((g) => g.dataset.id)).toEqual(['pop']);
    expect(groups[0].rows[0]).toMatchObject({ period: null, value: null, rank: null, of: 0 });
  });
});
