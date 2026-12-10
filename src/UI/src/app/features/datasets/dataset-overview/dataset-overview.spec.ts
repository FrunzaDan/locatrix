import { stripLayout } from '../../../shared/analytics/distribution';
import {
  categoryCounts,
  coverageGrid,
  keyIndicator,
  placeEnds,
  placeFileSeries,
  sortedPlaces,
  sparkPath,
  spreadBins,
} from './dataset-overview';

const values = (entries: [string, number][]) => new Map(entries);

describe('dataset Overview helpers', () => {
  it('opens on a ranked indicator with a better side, else a ranked one, never a band bound', () => {
    const plain = { id: 'count' };
    const better = { id: 'rate', direction: 'higher-is-better' as const };
    const sensitive = {
      id: 'deaths',
      sensitivity: 'identity' as const,
      direction: 'lower-is-better' as const,
    };
    const banded = { id: 'mid', band: { low: 'p10', high: 'p90', label: 'band' } };
    expect(keyIndicator([plain, sensitive, better])?.id).toBe('rate');
    expect(keyIndicator([sensitive, plain])?.id).toBe('count');
    expect(keyIndicator([{ id: 'p10' }, banded])?.id).toBe('mid');
    expect(keyIndicator([])).toBeUndefined();
  });

  it('sorts places from the highest, leaving coverage gaps out', () => {
    const sorted = sortedPlaces(
      values([
        ['a', 1],
        ['b', 3],
        ['c', 2],
        ['gap', 0],
      ]),
      new Set(['gap']),
    );
    expect(sorted.map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('lists the highest and lowest places without listing one twice', () => {
    const sorted = sortedPlaces(
      values([...'abcdefghijkl'].map((id, i) => [id, i] as [string, number])),
    );
    const ends = placeEnds(sorted, 5);
    expect(ends.top.map((p) => p.id)).toEqual(['l', 'k', 'j', 'i', 'h']);
    expect(ends.bottom.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const few = placeEnds(sorted.slice(0, 8), 5);
    expect(few.top).toHaveLength(8);
    expect(few.bottom).toEqual([]);
  });

  it('counts places in columns along the strip, with each column’s lowest and highest value', () => {
    const sorted = sortedPlaces(
      values([
        ['a', 0],
        ['b', 1],
        ['c', 9],
        ['d', 10],
      ]),
    );
    const bins = spreadBins(sorted, stripLayout([0, 1, 9, 10]), 2);
    expect(bins.map((b) => b.places.map((p) => p.id))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(bins[0]).toMatchObject({ low: 0, high: 1, farOut: false });
    expect(bins[1]).toMatchObject({ low: 9, high: 10 });
    expect(spreadBins([], null)).toEqual([]);
  });

  it('puts a far-out value in a compressed end column', () => {
    const entries: [string, number][] = [...Array(20).keys()].map((i) => [`p${i}`, 10 + (i % 5)]);
    entries.push(['huge', 10_000]);
    const sorted = sortedPlaces(values(entries));
    const ascending = sorted.map((p) => p.value).reverse();
    const bins = spreadBins(sorted, stripLayout(ascending), 12);
    const last = bins.at(-1)!;
    expect(last.places.map((p) => p.id)).toEqual(['huge']);
    expect(last.farOut).toBe(true);
    expect(bins.filter((b) => b.places.length > 0).length).toBeGreaterThan(2);
  });

  it('counts the places of each category in the catalog’s order', () => {
    const counts = categoryCounts(
      values([
        ['a', 1],
        ['b', 2],
        ['c', 1],
      ]),
      [
        { code: 2, label: 'Two' },
        { code: 1, label: 'One' },
        { code: 3, label: 'Three' },
      ],
    );
    expect(counts.map((c) => [c.label, c.ids.length])).toEqual([
      ['Two', 1],
      ['One', 2],
      ['Three', 0],
    ]);
  });

  it('builds the coverage grid: counted cells, published cells not loaded, and empty ones', () => {
    const grid = coverageGrid(
      [
        { level: 'country', name: 'Countries', places: 1 },
        { level: 'region', name: 'Regions', places: 4 },
      ],
      (level) => (level === 'country' ? ['2023', '2024'] : ['2022', '2024']),
      (level, period) => (period === '2024' ? (level === 'country' ? 1 : 3) : null),
    );
    expect(grid.periods).toEqual(['2022', '2023', '2024']);
    const region = grid.rows[1];
    expect(region.cells.map((c) => c.state)).toEqual(['present', 'none', 'count']);
    expect(region.cells[2]).toMatchObject({ count: 3, share: 0.75 });
    expect(region.periodCount).toBe(2);
    expect(region.latest).toEqual({ period: '2024', count: 3 });
    expect(grid.rows[0].latest).toEqual({ period: '2024', count: 1 });
  });

  it('reads an indicator’s series from a place file, skipping periods without a value', () => {
    const entry = {
      periods: ['2022', '2023', '2024'],
      indicators: [{ id: 'population', values: [10, null, 12] }],
    };
    expect(placeFileSeries(entry, 'population')).toEqual([
      { period: '2022', value: 10 },
      { period: '2024', value: 12 },
    ]);
    expect(placeFileSeries(entry, 'other')).toEqual([]);
    expect(placeFileSeries(undefined, 'population')).toEqual([]);
  });

  it('draws a sparkline across the box, lowest at the bottom', () => {
    const path = sparkPath(
      [
        { period: '2022', value: 0 },
        { period: '2023', value: 10 },
      ],
      100,
      20,
      0,
    );
    expect(path.line).toBe('0,20 100,0');
    expect(path.last).toEqual({ x: 100, y: 0 });
    expect(sparkPath([], 100, 20)).toEqual({ line: '', last: null });
  });
});
