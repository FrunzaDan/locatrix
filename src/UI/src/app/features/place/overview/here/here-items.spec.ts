import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { testDataset } from '../../../../testing/fake-data-source';
import { hereItems } from './here-items';

const dataset = (
  id: string,
  indicators: readonly (readonly [id: string, unit: string, decimals: number])[],
  periods = ['2023', '2024', '2025'],
): DatasetInfo =>
  testDataset({
    id,
    periods,
    sourceIds: [`${id}-source`],
    flags: [
      { code: 'g', label: 'none mapped', count: 1, coverageGap: true },
      { code: 'p', label: 'provisional', count: 1 },
    ],
    indicators: indicators.map(([i, unit, decimals]) => ({
      id: i,
      name: `Name of ${i}`,
      unit,
      decimals,
      aggregation: 'sum',
      derivedLevels: [],
    })),
  });

const DATASETS = [
  dataset('xx-care', [['pharmacies', 'pharmacies', 0]]),
  dataset('xx-gas', [
    ['network', 'km', 1],
    ['supplied', 'thousand m³', 0],
  ]),
  dataset(
    'xx-rail',
    [
      ['calls', 'train calls', 1],
      ['stations', 'stations', 0],
    ],
    ['2026-2027'],
  ),
];

const figure = (
  id: string,
  refs: readonly string[],
  texts: Readonly<Record<string, string>> = {},
  more: Partial<WrittenFigure> = {},
): WrittenFigure => ({
  id,
  refs: refs.map((r) => {
    const [datasetId, indicatorId] = r.split('/');
    return { datasetId, indicatorId };
  }),
  label: `Label of ${id}`,
  text: (key) => texts[key] ?? '',
  ...more,
});

const WORDS = { by: 'Office', note: 'a note', zero: 'Office counts 0.', none: 'Not in the table.' };
const VIEW: WrittenView = {
  text: () => '',
  figures: [
    figure('pharmacies', ['xx-care/pharmacies'], WORDS, { icon: 'school' }),
    figure('gas', ['xx-gas/network'], WORDS, { icon: 'no-such-icon' }),
    figure('gas-supplied', ['xx-gas/supplied'], { also: 'Gas is supplied' }, { group: 'gas' }),
    figure('trains', ['xx-rail/calls', 'xx-rail/stations'], WORDS),
  ],
};

type Values = readonly (number | null)[];
const own = (
  id: string,
  indicators: Readonly<Record<string, Values>>,
  flags?: readonly (string | null)[],
) => ({
  id,
  version: '1',
  periods: DATASETS.find((d) => d.id === id)!.periods,
  indicators: Object.entries(indicators).map(([i, values]) => ({
    id: i,
    values,
    ...(flags ? { flags } : {}),
  })),
});
const items = (...datasets: ReturnType<typeof own>[]) =>
  Object.fromEntries(
    hereItems(VIEW, { datasets } as Pick<PlaceArtifact, 'datasets'>, DATASETS).map((i) => [
      i.id,
      i,
    ]),
  );

describe('what is here (ADR-0104)', () => {
  it('lists every item of the content in its order, a figure of another item’s group not as one', () => {
    const list = hereItems(VIEW, { datasets: [] }, DATASETS);
    expect(list.map((i) => i.id)).toEqual(['pharmacies', 'gas', 'trains']);
    expect(list.map((i) => i.icon)).toEqual(['school', 'info', 'info']);
    expect(hereItems(undefined, { datasets: [] }, DATASETS)).toEqual([]);
    expect(hereItems(VIEW, null, DATASETS)).toEqual([]);
    expect(hereItems(VIEW, { datasets: [] }, DATASETS.slice(1)).map((i) => i.id)).toEqual([
      'gas',
      'trains',
    ]);
  });

  it('writes a count as a bare number, a length with its unit, and says who counts it and when', () => {
    const { pharmacies, gas } = items(
      own('xx-care', { pharmacies: [1, 2, 4] }),
      own('xx-gas', { network: [1, 1, 80.3] }),
    );
    expect(pharmacies).toMatchObject({
      label: 'Label of pharmacies',
      state: 'value',
      value: '4',
      period: '2025',
      by: 'Office',
      note: 'a note',
      more: [],
      onPage: true,
      ref: { datasetId: 'xx-care', indicatorId: 'pharmacies' },
      sourceIds: ['xx-care-source'],
    });
    expect(gas.value).toBe('80.3 km');
  });

  it('writes two indicators of one item with their units', () => {
    const { trains } = items(own('xx-rail', { calls: [15.2], stations: [1] }));
    expect(trains).toMatchObject({ state: 'value', period: '2026-2027' });
    expect(trains.value).toMatch(/^15\.2 train calls · 1 station/);
  });

  it('says what a 0 means and names the last figure above it', () => {
    const { pharmacies, gas, trains } = items(
      own('xx-care', { pharmacies: [0, 0, 0] }),
      own('xx-gas', { network: [12, 51.2, 0] }),
      own('xx-rail', { calls: [0], stations: [0] }),
    );
    expect(pharmacies).toMatchObject({ state: 'zero', value: '0', note: 'Office counts 0.' });
    expect(pharmacies.more).toEqual([]);
    expect(gas).toMatchObject({ state: 'zero', value: '0 km' });
    expect(gas.more).toEqual(['Last figure above 0: 51.2 km (2024).']);
    expect(trains).toMatchObject({ state: 'zero', value: '0 train calls' });
  });

  it('keeps missing apart from 0, with the edition that does not list the place', () => {
    const { pharmacies } = items();
    expect(pharmacies).toMatchObject({
      state: 'none',
      value: 'not listed',
      period: '2025',
      note: 'Not in the table.',
      more: [],
      onPage: false,
    });
  });

  it('shows a value one year behind with its year, and only names an older one', () => {
    expect(items(own('xx-care', { pharmacies: [1, 2, null] }))['pharmacies']).toMatchObject({
      state: 'value',
      value: '2',
      period: '2024',
    });
    expect(items(own('xx-care', { pharmacies: [1, null, null] }))['pharmacies']).toMatchObject({
      state: 'none',
      value: 'not listed',
      period: '2025',
      more: ['Last figure given: 1 (2023).'],
    });
  });

  it('names the gas supplied where the network is 0 or missing, never beside a value', () => {
    const also = 'Gas is supplied: 7,674 thousand m³ (2025).';
    const supplied: Values = [null, 9, 7674];
    expect(items(own('xx-gas', { supplied }))['gas'].more).toEqual([also]);
    expect(items(own('xx-gas', { network: [0, 0, 0], supplied }))['gas'].more).toEqual([also]);
    expect(items(own('xx-gas', { network: [1, 1, 1], supplied }))['gas'].more).toEqual([]);
    expect(items(own('xx-gas', { supplied: [5, 5, 0] }))['gas'].more).toEqual([]);
    expect(items(own('xx-gas', { supplied: [5, null, null] }))['gas'].more).toEqual([]);
  });

  it('never uses a coverage gap as a 0 and keeps any other flag with its value', () => {
    expect(
      items(own('xx-care', { pharmacies: [null, null, 0] }, [null, null, 'g']))['pharmacies'].state,
    ).toBe('none');
    const flagged = items(own('xx-care', { pharmacies: [1, 1, 2] }, [null, null, 'p']));
    expect(flagged['pharmacies']).toMatchObject({ value: '2', flag: { label: 'provisional' } });
  });
});
