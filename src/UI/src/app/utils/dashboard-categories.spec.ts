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

describe('categoryTiles with modelled data (ADR-0041)', () => {
  const observed = { id: 'o' } as never;
  const modelled = { id: 'm', kind: 'modelled', scenario: 'RCP4.5' } as never;
  const tiles = categoryTiles(
    [
      {
        category: 'climate',
        periods: ['2021', '2024'],
        geoLevels: ['lau'],
        indicators: [observed],
      },
      {
        category: 'climate',
        periods: ['2021-2050', '2071-2100'],
        geoLevels: ['lau'],
        indicators: [modelled],
      },
      { category: 'health', periods: ['2024'], geoLevels: ['lau'], indicators: [observed] },
    ] as never,
    ['lau'],
  );

  it('says a category includes modelled data, and only that one', () => {
    expect(tiles.find((t) => t.id === 'climate')?.modelled).toBe(true);
    expect(tiles.find((t) => t.id === 'health')?.modelled).toBe(false);
  });

  it('takes the latest period from observed datasets only', () => {
    expect(tiles.find((t) => t.id === 'climate')?.latestPeriod).toBe('2024');
  });
});
