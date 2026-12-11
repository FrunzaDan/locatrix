import {
  ABOVE_SAME,
  BELOW_YELLOWS,
  RATING,
  RATING_NEUTRAL,
  SEQUENTIAL_NEUTRAL,
} from '../../../core/theme/palette';
import { LocalMoran } from '../../../shared/analytics/morans';
import {
  categoryCounts,
  clusterClasses,
  ClusterListEntry,
  clusterRows,
  expectedByChance,
  filterClusterList,
  usedClasses,
} from './clusters-model';
import { pText } from './clusters-list.component';

const greens = RATING.slice(RATING_NEUTRAL + 1);
const reds = RATING.slice(0, RATING_NEUTRAL);
const colourOf = (classes: ReturnType<typeof clusterClasses>, category: string) =>
  classes.find((c) => c.category === category)!.color;

describe('clusterClasses', () => {
  it('higher is better: high clusters deep green, low clusters deep red, outliers lighter on their own side', () => {
    const c = clusterClasses({ direction: 'higher-is-better' });
    expect(colourOf(c, 'high-high')).toBe(RATING[RATING.length - 1]);
    expect(colourOf(c, 'low-low')).toBe(RATING[0]);
    expect(greens).toContain(colourOf(c, 'high-low'));
    expect(reds).toContain(colourOf(c, 'low-high'));
    expect(colourOf(c, 'not-significant')).toBe(ABOVE_SAME);
    expect(c.find((k) => k.category === 'high-high')!.sense).toBe('better');
  });

  it('lower is better: the high side is the worse one', () => {
    const c = clusterClasses({ direction: 'lower-is-better' });
    expect(colourOf(c, 'high-high')).toBe(RATING[0]);
    expect(colourOf(c, 'low-low')).toBe(RATING[RATING.length - 1]);
    expect(c.find((k) => k.category === 'high-low')!.sense).toBe('worse');
  });

  it('no direction: high green, low yellow, never red', () => {
    const c = clusterClasses({});
    expect(greens).toContain(colourOf(c, 'high-high'));
    expect(BELOW_YELLOWS).toContain(colourOf(c, 'low-low'));
    expect(BELOW_YELLOWS).toContain(colourOf(c, 'low-high'));
    for (const k of c) {
      expect(reds).not.toContain(k.color);
    }
  });

  it('sensitive: the neutral ramp only, no sense', () => {
    const c = clusterClasses({ direction: 'higher-is-better', sensitive: true });
    for (const k of c) {
      expect([...SEQUENTIAL_NEUTRAL, ABOVE_SAME]).toContain(k.color);
      expect(k.sense).toBe('neutral');
    }
    expect(new Set(c.map((k) => k.color)).size).toBe(5);
  });

  it('lists only the classes with places, in the legend order', () => {
    const c = clusterClasses({});
    expect(usedClasses(c, ['not-significant', 'high-high']).map((k) => k.category)).toEqual([
      'high-high',
      'not-significant',
    ]);
  });
});

const local = (id: string, z: number, lag: number, p: number, value = 10 + z): LocalMoran => ({
  id,
  value,
  z,
  lag,
  localI: z * lag,
  pseudoP: p,
  quadrant: z > 0 ? (lag > 0 ? 'high-high' : 'high-low') : lag > 0 ? 'low-high' : 'low-low',
  neighbours: 3,
});

describe('clusterRows', () => {
  it('orders by category, then by name, and gives the neighbours mean in the unit', () => {
    const rows = clusterRows(
      [
        local('b', 2, 1, 0.01),
        local('a', 1, 2, 0.2),
        local('c', -2, -1, 0.03),
        local('d', 3, 1, 0.04),
      ],
      { mean: 10, m2: 4, alpha: 0.05, name: (id) => id.toUpperCase() },
    );
    expect(rows.map((r) => [r.id, r.category])).toEqual([
      ['b', 'high-high'],
      ['d', 'high-high'],
      ['c', 'low-low'],
      ['a', 'not-significant'],
    ]);
    expect(rows[0].neighboursMean).toBe(11);
    expect(rows[0].x).toBe(1);
    expect(rows[0].y).toBe(0.5);
    expect(categoryCounts(rows).get('high-high')).toBe(2);
  });

  it('moves places out of the clusters at a stricter level', () => {
    const rows = clusterRows([local('b', 2, 1, 0.03)], {
      mean: 0,
      m2: 1,
      alpha: 0.01,
      name: (id) => id,
    });
    expect(rows[0].category).toBe('not-significant');
  });
});

describe('expectedByChance', () => {
  it('is about 2 × alpha of the places (the folded pseudo p)', () => {
    expect(expectedByChance(3181, 0.05)).toBe(318);
    expect(expectedByChance(42, 0.01)).toBe(1);
  });
});

describe('filterClusterList', () => {
  const entry = (key: string, name: string, dataset: string, category: string | null) =>
    ({ key, name, dataset, category, entry: {} }) as unknown as ClusterListEntry;
  const entries = [
    entry('a', 'Rata șomajului', 'Șomaj', 'labour'),
    entry('b', 'Income', 'Salaries', 'economy'),
    entry('c', 'Turnout', 'Elections', null),
  ];

  it('keeps the file order, matching words without diacritics and categories', () => {
    expect(filterClusterList(entries, { query: '', categories: [] }).map((e) => e.key)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(
      filterClusterList(entries, { query: 'somaj', categories: [] }).map((e) => e.key),
    ).toEqual(['a']);
    expect(
      filterClusterList(entries, { query: 'salar', categories: [] }).map((e) => e.key),
    ).toEqual(['b']);
    expect(
      filterClusterList(entries, { query: '', categories: ['economy'] }).map((e) => e.key),
    ).toEqual(['b']);
  });
});

describe('pText', () => {
  it('writes tiny p-values as below the file precision', () => {
    expect(pText(0)).toBe('< 0.0001');
    expect(pText(0.0023)).toBe('0.0023');
    expect(pText(0.21)).toBe('0.210');
  });
});
