import { shareRows } from './share-rows';
import { placeDatasets, testPlaceFile } from '../../testing/place-fixture';
import { pickCardMetrics, trendPicks } from './share-card-data';

const rows = shareRows(testPlaceFile('XX1')!, placeDatasets());
const KPIS = [{ datasetId: 'xx-income', indicatorId: 'income', label: 'Income' }];

describe('pickCardMetrics', () => {
  it('takes the headline indicators first, then the other values one per dataset', () => {
    const picks = pickCardMetrics(rows, KPIS);
    expect(picks[0].label).toBe('Income');
    expect(picks.map((p) => p.row.dataset.id).sort()).toEqual([
      'xx-doctors',
      'xx-income',
      'xx-population',
    ]);
    expect(picks.every((p) => p.latest.period.length > 0)).toBe(true);
  });

  it('stops at the maximum and takes no row without a latest value', () => {
    expect(pickCardMetrics(rows, KPIS, 2)).toHaveLength(2);
    const bare = rows.map((r) => ({ ...r, latest: undefined }));
    expect(pickCardMetrics(bare, KPIS)).toEqual([]);
  });
});

describe('trendPicks', () => {
  it('keeps the values with a line of two points or more', () => {
    const picks = pickCardMetrics(rows, KPIS);
    // Population has a single period; income has two values, doctors two.
    expect(trendPicks(picks).map((p) => p.row.indicator.id)).toEqual(['income', 'doctors']);
  });
});

describe('shareRows', () => {
  it('joins the file to the catalog, keeps the flags and leaves out periods without a value', () => {
    const income = rows.find((r) => r.indicator.id === 'income')!;
    expect(income.series).toEqual([
      { period: '2022', value: 900, flag: null },
      { period: '2024', value: 1200, flag: 'p' },
    ]);
    expect(income.latest?.period).toBe('2024');
  });

  it('leaves out a dataset the catalog does not list', () => {
    expect(shareRows(testPlaceFile('XX1')!, placeDatasets().slice(0, 1))).toHaveLength(1);
  });
});
