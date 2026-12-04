import { DatasetInfo } from '../interfaces/catalog';
import { ObservationRow, ObservationsArtifact } from '../interfaces/observations';
import { testDataset } from '../testing/fake-data-source';
import { buildPlaceFile } from '../testing/place-file-builder';
import { flaggedSeries } from './flags';
import { ObservationIndex } from './observation-index';
import {
  placeFileGaps,
  placeFileGroup,
  placeFileProfile,
  placeFileSeries,
} from './place-file-profile';
import { placeProfile } from './place-profile';

const PEERS = new Set(['A1', 'A2', 'A3', 'A4', 'A5']);

/** Three indicators: one without a direction, one higher-is-better, one lower-is-better; ties in 2024. */
const rates = testDataset({
  id: 'rates',
  version: 'v-rates',
  flags: [
    { code: 'p', label: 'provisional', count: 2 },
    { code: 'e', label: 'estimated', count: 1 },
  ],
  indicators: [
    {
      id: 'plain',
      name: 'Plain',
      description: '',
      unit: 'n',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    },
    {
      id: 'up',
      name: 'Up',
      description: '',
      unit: '%',
      aggregation: 'none',
      decimals: 1,
      derivedLevels: [],
      direction: 'higher-is-better',
    },
    {
      id: 'down',
      name: 'Down',
      description: '',
      unit: '%',
      aggregation: 'none',
      decimals: 1,
      derivedLevels: [],
      direction: 'lower-is-better',
    },
    {
      id: 'never',
      name: 'Never',
      description: '',
      unit: 'n',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    },
  ],
});
const RATE_ROWS: ObservationRow[] = [
  ['plain', 'A', '2023', 50, null],
  ['plain', 'A1', '2023', 10, null],
  ['plain', 'A2', '2023', 20, null],
  ['plain', 'A3', '2023', 20, null],
  ['plain', 'A', '2024', 60, 'e'],
  ['plain', 'A1', '2024', 30, 'p'],
  ['plain', 'A2', '2024', 30, null],
  ['plain', 'A3', '2024', 12, null],
  ['plain', 'A4', '2024', 30, null],
  ['up', 'A', '2024', 5.5, null],
  ['up', 'A1', '2024', 4.5, null],
  ['up', 'A2', '2024', 6.5, 'p'],
  ['up', 'A3', '2024', 6.5, null],
  ['up', 'A4', '2024', 2.5, null],
  ['down', 'A', '2022', 3, null],
  ['down', 'A1', '2022', 1, null],
  ['down', 'A2', '2022', 2, null],
  ['down', 'A3', '2022', 2, null],
  ['down', 'A5', '2022', 4, null],
];

/** Counts of mapped things with a coverage gap (ADR-0027): A2's latest value and A4's are "none mapped". */
const mapped = testDataset({
  id: 'mapped',
  version: 'v-mapped',
  flags: [{ code: 'g', label: 'none mapped', count: 2, coverageGap: true }],
  indicators: [
    {
      id: 'shops',
      name: 'Shops',
      description: '',
      unit: 'n',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
      direction: 'higher-is-better',
    },
  ],
});
const MAPPED_ROWS: ObservationRow[] = [
  ['shops', 'A1', '2025', 4, null],
  ['shops', 'A2', '2024', 3, null],
  ['shops', 'A2', '2025', 0, 'g'],
  ['shops', 'A3', '2025', 4, null],
  ['shops', 'A4', '2025', 0, 'g'],
  ['shops', 'A5', '2025', 9, null],
];

/** A dataset with no value for A5. */
const other = testDataset({ id: 'other', version: 'v-other' });
const OTHER_ROWS: ObservationRow[] = [['population', 'A1', '2024', 7]];

const DATASETS: DatasetInfo[] = [rates, mapped, other];
const OBSERVATIONS = new Map<string, ObservationsArtifact>([
  ['rates', artifact('rates', RATE_ROWS, true)],
  ['mapped', artifact('mapped', MAPPED_ROWS, true)],
  ['other', artifact('other', OTHER_ROWS, false)],
]);

function artifact(
  datasetId: string,
  rows: ObservationRow[],
  flagged: boolean,
): ObservationsArtifact {
  return {
    datasetId,
    version: 'test',
    columns: flagged
      ? ['indicator', 'geo', 'period', 'value', 'flag']
      : ['indicator', 'geo', 'period', 'value'],
    rows,
  };
}

const INDEXES = new Map([...OBSERVATIONS].map(([id, a]) => [id, new ObservationIndex(a)]));

function fileOf(placeId: string, versions?: Record<string, string>) {
  return buildPlaceFile({
    placeId,
    level: 'nuts3',
    countryId: 'A',
    peerIds: PEERS,
    datasets: DATASETS,
    observations: OBSERVATIONS,
    versions,
  });
}

function fromObservations(
  placeId: string,
  preferredPeriod?: (datasetId: string, indicatorId: string) => string | undefined,
) {
  return placeProfile({
    placeId,
    peerIds: PEERS,
    countryId: 'A',
    datasets: DATASETS,
    indexes: INDEXES,
    preferredPeriod,
  });
}

describe('placeFileProfile', () => {
  it('gives the same groups as placeProfile for every place: directions, ties, flags, gaps and empty datasets', () => {
    for (const placeId of PEERS) {
      const file = fileOf(placeId);
      expect(placeFileGaps({ file, datasets: DATASETS })).toEqual([]);
      expect(placeFileProfile({ file, datasets: DATASETS })).toEqual(fromObservations(placeId));
    }
  });

  it('shares the better rank between tied values in both readings', () => {
    const rows = (id: string) => placeFileProfile({ file: fileOf(id), datasets: DATASETS })[0].rows;
    // plain 2024: A1, A2, A4 tie at 30 (highest), A3 has 12.
    expect(rows('A1')[0]).toMatchObject({ rank: 1, of: 4 });
    expect(rows('A4')[0]).toMatchObject({ rank: 1, of: 4 });
    expect(rows('A3')[0]).toMatchObject({ rank: 4, of: 4 });
    // down 2022 (lower is better): A2 and A3 tie at 2 behind A1.
    expect(rows('A3')[2]).toMatchObject({ rank: 2, of: 4 });
    expect(fromObservations('A3')[0].rows[2]).toMatchObject({ rank: 2, of: 4 });
  });

  it('leaves a coverage gap unranked and out of the peers, as placeProfile does', () => {
    const [, shops] = placeFileProfile({ file: fileOf('A2'), datasets: DATASETS });
    expect(shops.rows[0]).toMatchObject({ period: '2025', value: 0, rank: null, of: 3 });
    expect(shops.rows[0].flag).toMatchObject({ code: 'g', coverageGap: true });
    expect(shops.rows[0].average).toBeCloseTo(17 / 3);
  });

  it('answers a preferred period that is the latest, or one the place has no value in', () => {
    const latest = () => '2024';
    const absent = (d: string) => (d === 'rates' ? '2019' : undefined);
    for (const preferred of [latest, absent]) {
      const file = fileOf('A1');
      const fromFile = placeFileProfile({ file, datasets: [rates], preferredPeriod: preferred });
      expect(fromFile).toEqual(
        fromObservations('A1', preferred).filter((g) => g.dataset.id === 'rates'),
      );
    }
  });

  it('leaves a dataset to the caller when the preferred period is not the latest', () => {
    const preferred = (d: string, i: string) =>
      d === 'rates' && i === 'plain' ? '2023' : undefined;
    const file = fileOf('A1');
    expect(placeFileGroup(file, rates, preferred)).toBeNull();
    expect(placeFileGaps({ file, datasets: DATASETS, preferredPeriod: preferred })).toEqual([
      rates,
    ]);
    expect(
      placeFileProfile({ file, datasets: DATASETS, preferredPeriod: preferred }).map(
        (g) => g.dataset.id,
      ),
    ).toEqual(['mapped', 'other']);
  });

  it('leaves a dataset to the caller when the file holds another version or does not list it', () => {
    const file = fileOf('A1', { mapped: 'v-older' });
    expect(placeFileGaps({ file, datasets: DATASETS })).toEqual([mapped]);
    const unknown = testDataset({ id: 'new', version: 'v-new' });
    expect(placeFileGaps({ file, datasets: [unknown] })).toEqual([unknown]);
  });

  it('keeps every indicator of a dataset without a value for the place as an empty row', () => {
    const groups = placeFileProfile({ file: fileOf('A5'), datasets: DATASETS });
    expect(groups.map((g) => g.dataset.id)).toEqual(['rates', 'mapped', 'other']);
    expect(groups[2].rows[0]).toMatchObject({ period: null, value: null, rank: null, of: 0 });
    expect(groups[0].rows[3]).toMatchObject({ indicator: { id: 'never' }, period: null });
  });
});

describe('placeFileSeries', () => {
  it('gives the same flagged series as the observations', () => {
    for (const placeId of PEERS) {
      const file = fileOf(placeId);
      for (const dataset of DATASETS) {
        for (const indicator of dataset.indicators) {
          expect(placeFileSeries(file, dataset, indicator.id)).toEqual(
            flaggedSeries(INDEXES.get(dataset.id)!, dataset, indicator.id, placeId),
          );
        }
      }
    }
  });

  it('is null when the file cannot tell', () => {
    const file = fileOf('A1', { rates: 'v-older' });
    expect(placeFileSeries(file, rates, 'plain')).toBeNull();
    expect(placeFileSeries(file, testDataset({ id: 'new' }), 'population')).toBeNull();
  });
});
