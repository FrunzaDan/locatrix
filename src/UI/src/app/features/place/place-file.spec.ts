import { PlaceIndicator, PlaceLatest } from '../../interfaces/place';
import { placeCatalog, placeDatasets, testPlaceFile } from '../../testing/place-fixture';
import {
  PLACE_CSV_HEADER,
  placeCategories,
  placeCsvRows,
  placeHeadlines,
  PlaceIndicatorRow,
  placeRows,
  placeSeries,
  standOuts,
} from './place-file';

const ORDER = placeCatalog().categories!.map((c) => c.id);

describe('placeSeries', () => {
  it('lines values and flags up with the periods and leaves out periods without a value', () => {
    expect(
      placeSeries(
        { periods: ['2022', '2023', '2024'] },
        { values: [900, null, 1200], flags: [null, null, 'p'] },
      ),
    ).toEqual([
      { period: '2022', value: 900, flag: null },
      { period: '2024', value: 1200, flag: 'p' },
    ]);
  });

  it('keeps a zero and reads no flags when the file has none', () => {
    expect(placeSeries({ periods: ['2024'] }, { values: [0] })).toEqual([
      { period: '2024', value: 0, flag: null },
    ]);
  });
});

describe('placeCategories', () => {
  it('groups the datasets by category in the catalog order, datasets and indicators in catalog order', () => {
    const categories = placeCategories(testPlaceFile('XX1')!, placeDatasets(), ORDER);
    // economy is listed before demographics in the catalog, though not alphabetically.
    expect(categories.map((c) => c.id)).toEqual(['economy', 'demographics', 'health']);
    expect(categories[0].datasets[0].rows[0].indicator.name).toBe('Income per person');
    expect(categories[0].datasets[0].rows[0].series.map((p) => p.value)).toEqual([900, 1200]);
  });

  it('puts categories the catalog does not list last and leaves out datasets it does not list', () => {
    const [population, income] = placeDatasets();
    const categories = placeCategories(
      testPlaceFile('XX1')!,
      [{ ...population, category: 'zz-other' }, income],
      ['economy'],
    );
    expect(categories.map((c) => c.id)).toEqual(['economy', 'zz-other']);
    expect(placeRows(categories).map((r) => r.dataset.id)).toEqual(['xx-income', 'xx-population']);
  });
});

function row(
  id: string,
  latest: Partial<PlaceLatest> | undefined,
  direction?: 'higher-is-better' | 'lower-is-better',
): PlaceIndicatorRow {
  const [dataset] = placeDatasets();
  const entry: PlaceIndicator = {
    id,
    values: [latest?.value ?? null],
    ...(latest ? { latest: { period: '2024', value: 100, of: 40, ...latest } } : {}),
  };
  return {
    dataset,
    indicator: { ...dataset.indicators[0], id, name: id, ...(direction ? { direction } : {}) },
    entry,
    series: [],
  };
}

describe('placeHeadlines', () => {
  it('keeps the featured indicators the place has a latest value of, in the featured order', () => {
    const rows = placeRows(placeCategories(testPlaceFile('XX1')!, placeDatasets(), ORDER));
    const headlines = placeHeadlines(rows, [
      { datasetId: 'xx-income', indicatorId: 'income', label: 'Income' },
      { datasetId: 'xx-gdp', indicatorId: 'gdp', label: 'GDP' },
      { datasetId: 'xx-population', indicatorId: 'population', label: 'Population' },
    ]);
    expect(headlines.map((h) => [h.label, h.latest.value])).toEqual([
      ['Income', 1200],
      ['Population', 100],
    ]);
  });

  it('leaves a modelled indicator out of the headline values (ADR-0041)', () => {
    const modelled = row('heat', { value: 31 });
    const rows = [
      {
        ...modelled,
        indicator: { ...modelled.indicator, kind: 'modelled' as const, scenario: 'RCP4.5' },
      },
    ];
    expect(
      placeHeadlines(rows, [{ datasetId: rows[0].dataset.id, indicatorId: 'heat', label: 'Heat' }]),
    ).toEqual([]);
    expect(
      placeHeadlines(
        [modelled],
        [{ datasetId: modelled.dataset.id, indicatorId: 'heat', label: 'Heat' }],
      ).length,
    ).toBe(1);
  });

  it('gives none for a place without any of them', () => {
    expect(placeHeadlines([row('a', undefined)], [])).toEqual([]);
  });
});

describe('standOuts', () => {
  it('keeps the top and bottom tenth among at least 20 peers, the most extreme first', () => {
    const rows = [
      row('middle', { rank: 20, percentile: 51.3 }),
      row('top', { rank: 3, percentile: 94.9 }),
      row('edgeTop', { rank: 5, percentile: 90 }),
      row('bottom', { rank: 39, percentile: 2.6 }, 'lower-is-better'),
      row('edgeBottom', { rank: 36, percentile: 10 }),
      row('fewPeers', { rank: 1, of: 19, percentile: 100 }),
      row('gap', { rank: undefined, percentile: undefined }),
      row('none', undefined),
    ];
    const found = standOuts(rows);
    expect(found.map((s) => [s.row.indicator.id, s.side])).toEqual([
      ['bottom', 'bottom'],
      ['top', 'top'],
      ['edgeTop', 'top'],
      ['edgeBottom', 'bottom'],
    ]);
  });

  it('leaves modelled indicators out, however far out they rank (ADR-0041)', () => {
    const top = row('heat', { rank: 1, percentile: 100 });
    const modelled = {
      ...top,
      indicator: { ...top.indicator, kind: 'modelled' as const, scenario: 'RCP8.5' },
    };
    expect(standOuts([modelled])).toEqual([]);
    expect(standOuts([top]).length).toBe(1);
  });

  it('never makes a sensitive or categorical value a stand-out or a headline, even with a rank (ADR-0048)', () => {
    const top = row('turnout', { rank: 1, percentile: 100 });
    const sensitive = { ...top, indicator: { ...top.indicator, sensitivity: 'civic' as const } };
    const party = {
      ...top,
      indicator: { ...top.indicator, categories: [{ code: 1, label: 'A' }] },
    };
    expect(standOuts([sensitive, party])).toEqual([]);
    const kpi = (id: string) => [{ datasetId: top.dataset.id, indicatorId: id, label: id }];
    expect(placeHeadlines([sensitive], kpi('turnout'))).toEqual([]);
    expect(placeHeadlines([party], kpi('turnout'))).toEqual([]);
  });

  it('writes the label of a categorical value and the notes of its indicator in the CSV', () => {
    const file = testPlaceFile('XX1')!;
    const base = row('party', { value: 1 });
    const party = {
      ...base,
      indicator: {
        ...base.indicator,
        sensitivity: 'civic' as const,
        categories: [{ code: 1, label: 'PSD' }],
      },
      series: [{ period: '2024', value: 1, flag: null }],
    };
    const [csv] = placeCsvRows(file, [party]);
    expect(csv.slice(-2)).toEqual([
      'PSD',
      'An election result; shown in neutral colours, not ranked.',
    ]);
  });

  it('leaves out a value more than a quarter of the peers hold (owner, 2026-12-15)', () => {
    // 11 of 40 places (27.5 %) hold this value; 10 of 40 (25 %) is still a stand-out.
    expect(standOuts([row('zeros', { rank: 30, tied: 10, percentile: 0 })])).toEqual([]);
    expect(standOuts([row('few', { rank: 31, tied: 9, percentile: 0 })]).length).toBe(1);
  });

  it('never leads the low list with a count of a few ("1 firm"), and keeps a low share (ADR-0103)', () => {
    const firms = row('firms', { value: 1, rank: 40, percentile: 0 });
    const count = {
      ...firms,
      indicator: { ...firms.indicator, aggregation: 'sum' as const, decimals: 0 },
    };
    const share = {
      ...firms,
      indicator: { ...firms.indicator, aggregation: 'none' as const, decimals: 1 },
    };
    expect(standOuts([count])).toEqual([]);
    expect(standOuts([share]).map((s) => s.side)).toEqual(['bottom']);
  });

  it('takes another share and peer count', () => {
    const rows = [row('a', { rank: 2, of: 5, percentile: 75 })];
    expect(standOuts(rows)).toEqual([]);
    expect(standOuts(rows, 25, 5).map((s) => s.side)).toEqual(['top']);
  });
});

describe('placeCsvRows', () => {
  it('writes one row per value and period, with the unit and the flag in words', () => {
    const file = testPlaceFile('XX1')!;
    const rows = placeCsvRows(file, placeRows(placeCategories(file, placeDatasets(), ORDER)));
    expect(PLACE_CSV_HEADER).toEqual([
      'place_id',
      'place',
      'dataset',
      'indicator',
      'period',
      'value',
      'unit',
      'flag',
      'flag_meaning',
      'value_label',
      'note',
    ]);
    expect(rows).toEqual([
      ['XX1', 'North', 'xx-income', 'income', '2022', 900, 'EUR', null, null, null, null],
      ['XX1', 'North', 'xx-income', 'income', '2024', 1200, 'EUR', 'p', 'provisional', null, null],
      [
        'XX1',
        'North',
        'xx-population',
        'population',
        '2024',
        100,
        'persons',
        null,
        null,
        null,
        null,
      ],
      ['XX1', 'North', 'xx-doctors', 'doctors', '2023', 40, 'persons', null, null, null, null],
      ['XX1', 'North', 'xx-doctors', 'doctors', '2024', 42, 'persons', null, null, null, null],
    ]);
  });
});
