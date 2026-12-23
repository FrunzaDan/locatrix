import { CategoryInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { testDataset } from '../../testing/fake-data-source';
import { compareCategories, compareRow, topCategory } from './compare-rows';

const indicator = (over: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id: 'rate',
  name: 'Unemployment rate',
  unit: 'percent',
  aggregation: 'none',
  decimals: 1,
  derivedLevels: [],
  direction: 'lower-is-better',
  ...over,
});

const latest = (value: number, rank: number, period = '2024', flag?: string): PlaceLatest => ({
  period,
  value,
  rank,
  of: 100,
  ...(flag ? { flag } : {}),
});

const DATASET = testDataset({
  id: 'work',
  title: 'Labour market',
  category: 'unemployment',
  indicators: [
    indicator(),
    indicator({ id: 'jobs', name: 'Jobs', unit: 'persons', direction: undefined, decimals: 0 }),
  ],
  flags: [
    { code: 'gap', label: 'Not covered', count: 1, coverageGap: true },
    { code: 'few', label: 'Small group', count: 1, smallGroup: true },
  ],
});

const CATEGORIES: CategoryInfo[] = [
  { id: 'demography', name: 'Demography' },
  { id: 'labour', name: 'Labour' },
  { id: 'unemployment', name: 'Unemployment', parent: 'labour' },
];

const file = (id: string, values: Readonly<Record<string, PlaceLatest>>): PlaceArtifact => ({
  schemaVersion: 5,
  id,
  name: id,
  level: 'lau',
  countryCode: 'XX',
  version: '20260101-00000000',
  attribution: '',
  sources: [],
  contentsPath: 'places/XX/contents.json',
  disclaimer: '',
  peers: { count: 100 },
  neighbours: [],
  datasets: [
    {
      id: 'work',
      version: DATASET.version,
      periods: ['2024'],
      indicators: Object.entries(values).map(([i, l]) => ({
        id: i,
        values: [l.value],
        latest: l,
      })),
    },
  ],
  missing: [],
});

describe('compare rows', () => {
  it('finds the top-level category', () => {
    expect(topCategory('unemployment', CATEGORIES)).toBe('labour');
    expect(topCategory('labour', CATEGORIES)).toBe('labour');
    expect(topCategory('unknown', CATEGORIES)).toBe('unknown');
  });

  it('marks the best rank (rank 1 = best) when periods match and the indicator has a better side', () => {
    const row = compareRow(DATASET, indicator(), [latest(5, 40), latest(3, 10), null]);
    expect(row.cells.map((c) => c?.best ?? null)).toEqual([false, true, null]);
    expect(row.note).toBeNull();
    expect(row.cells[1]?.value).toBe('3.0 %');
    expect(row.cells[1]?.rank).toContain('100');
  });

  it('marks ties as best together, and no one when all share the rank', () => {
    const ties = compareRow(DATASET, indicator(), [latest(3, 10), latest(3, 10), latest(5, 40)]);
    expect(ties.cells.map((c) => c?.best)).toEqual([true, true, false]);
    const all = compareRow(DATASET, indicator(), [latest(3, 10), latest(3, 10)]);
    expect(all.cells.map((c) => c?.best)).toEqual([false, false]);
  });

  it('does not compare different periods, coverage gaps, or values without a better side', () => {
    expect(compareRow(DATASET, indicator(), [latest(5, 40, '2023'), latest(3, 10)]).note).toBe(
      'periods',
    );
    expect(
      compareRow(DATASET, indicator(), [latest(5, 40, '2024', 'gap'), latest(3, 10)]).note,
    ).toBe('gap');
    expect(
      compareRow(DATASET, indicator(), [latest(5, 40, '2024', 'few'), latest(3, 10)]).note,
    ).toBe('small');
    const plain = compareRow(DATASET, indicator({ direction: undefined }), [
      latest(5, 1),
      latest(3, 2),
    ]);
    expect(plain.note).toBeNull();
    expect(plain.cells.some((c) => c?.best)).toBe(false);
  });

  it('shows sensitive values as published, never ranked or compared', () => {
    const row = compareRow(DATASET, indicator({ sensitivity: 'identity' }), [
      latest(5, 1),
      latest(3, 2),
    ]);
    expect(row.note).toBe('unranked');
    expect(row.cells.map((c) => [c?.best, c?.rank])).toEqual([
      [false, null],
      [false, null],
    ]);
  });

  it('groups rows by top-level category and counts best ranks per place', () => {
    const cats = compareCategories({
      files: [
        file('A', { rate: latest(5, 40), jobs: latest(900, 3) }),
        file('B', { rate: latest(3, 10) }),
      ],
      datasets: [DATASET],
      categories: CATEGORIES,
      categoryName: (id) => id.toUpperCase(),
    });
    expect(cats.map((c) => [c.id, c.name, c.rowCount, c.best, c.compared])).toEqual([
      ['labour', 'LABOUR', 2, [0, 1], 1],
    ]);
  });

  it('filters by name and keeps only shared rows when asked', () => {
    const files = [
      file('A', { rate: latest(5, 40), jobs: latest(900, 3) }),
      file('B', { rate: latest(3, 10) }),
    ];
    const base = {
      files,
      datasets: [DATASET],
      categories: CATEGORIES,
      categoryName: (id: string) => id,
    };
    expect(compareCategories({ ...base, sharedOnly: true })[0].rowCount).toBe(1);
    expect(
      compareCategories({ ...base, filter: 'jobs' })[0].datasets[0].rows.map((r) => r.indicator.id),
    ).toEqual(['jobs']);
    expect(compareCategories({ ...base, filter: 'labour' })[0].rowCount).toBe(2);
    expect(compareCategories({ ...base, filter: 'zzz' })).toEqual([]);
  });

  it('leaves out a place whose file could not be loaded', () => {
    const cats = compareCategories({
      files: [file('A', { rate: latest(5, 40) }), null],
      datasets: [DATASET],
      categories: CATEGORIES,
      categoryName: (id) => id,
    });
    expect(cats[0].datasets[0].rows[0].cells[1]).toBeNull();
  });
});
