import { categoryTiles } from './dashboard-categories';

const ind = { id: 'i' } as never;
const d = (category: string, periods: string[], geoLevels: string[], indicators = 1) => ({
  category,
  periods,
  geoLevels: geoLevels as never,
  indicators: Array.from({ length: indicators }, () => ind),
});

describe('categoryTiles', () => {
  const tiles = categoryTiles(
    [
      d('health', ['2023', '2024'], ['nuts3'], 2),
      d('health', ['2022'], ['nuts3', 'lau']),
      d('economy', ['2021-2022'], ['lau']),
      d('empty', [], ['country']),
    ],
    ['nuts3', 'lau'],
  );

  it('has one tile per category, sorted by id', () => {
    expect(tiles.map((t) => t.id)).toEqual(['economy', 'empty', 'health']);
  });

  it('counts datasets and indicators from the catalog', () => {
    const health = tiles.find((t) => t.id === 'health');
    expect(health?.datasets).toBe(2);
    expect(health?.indicators).toBe(3);
  });

  it('takes the newest period any dataset ends with, null when none lists one', () => {
    expect(tiles.find((t) => t.id === 'health')?.latestPeriod).toBe('2024');
    expect(tiles.find((t) => t.id === 'empty')?.latestPeriod).toBeNull();
  });

  it('lists the boundary levels the datasets have, with how many have each', () => {
    expect(tiles.find((t) => t.id === 'health')?.levels).toEqual([
      { level: 'nuts3', datasets: 2 },
      { level: 'lau', datasets: 1 },
    ]);
    expect(tiles.find((t) => t.id === 'empty')?.levels).toEqual([]);
  });
});
