import { IndicatorDefinition } from '../../../interfaces/catalog';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import {
  categoryHighlights,
  coverageOf,
  featuredTrend,
  fingerprint,
  glanceRows,
  neighbourBars,
  trendTiles,
  keyMetrics,
  overviewScore,
  rankProfile,
} from './place-overview';

/** A row as the page builds it, with only what the Overview reads. */
function row(
  dataset: string,
  indicator: Partial<IndicatorDefinition> & { id: string },
  options: {
    period?: string;
    points?: number;
    meter?: number | null;
    tied?: number;
    from?: boolean;
  } = {},
): RowView {
  const definition: IndicatorDefinition = {
    name: indicator.id,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...indicator,
  };
  const series = Array.from({ length: options.points ?? 1 }, (_, i) => ({
    period: String(2000 + i),
    value: i,
    flag: null,
  }));
  return {
    row: {
      dataset: { id: dataset, indicators: [definition] },
      indicator: definition,
      series,
    },
    latest: {
      period: options.period ?? '2025',
      value: 100,
      of: 40,
      percentile: options.meter === null ? null : (options.meter ?? 0.5) * 100,
      tied: options.tied,
    },
    meter: options.meter === undefined ? 0.5 : options.meter,
    from: options.from ? { id: 'P', name: 'Parent', level: 'nuts3' } : null,
  } as unknown as RowView;
}

function section(id: string, rows: RowView[]): SectionView {
  return {
    id,
    name: id,
    notes: [],
    sources: [],
    datasets: rows.map((r) => ({
      dataset: r.row.dataset,
      rows: [r],
      compositions: [],
      from: r.from,
      sources: [],
    })),
    children: [],
  };
}

describe('the Overview’s choices', () => {
  it('never picks an ancestor’s, sensitive, modelled or band-bound value', () => {
    expect(overviewScore(row('a', { id: 'x' }, { from: true }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x', sensitivity: 'identity' }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x', kind: 'modelled' }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x' }), 2026)).toBe(1);
  });

  it('puts a population first, then values with a better side, rates and long, recent series', () => {
    const total = row('a', { id: 'total' });
    const rate = row('b', { id: 'rate', unit: '%' });
    const better = row('c', {
      id: 'better',
      unit: '%',
      aggregation: 'none',
      direction: 'higher-is-better',
    });
    const people = row('d', { id: 'people', concept: 'population.resident' }, { points: 6 });
    const old = row('e', { id: 'old', unit: '%' }, { period: '2010' });
    expect(
      keyMetrics(section('s', [total, rate, better, people, old]), 2026, 4).map(
        (m) => m.row.indicator.id,
      ),
    ).toEqual(['people', 'better', 'rate', 'old']);
  });

  it('takes one value per dataset, at most three', () => {
    const a1 = row('a', { id: 'a1', unit: '%' });
    const a2 = row('a', { id: 'a2', unit: '%' });
    const b = row('b', { id: 'b' });
    const c = row('c', { id: 'c' });
    const d = row('d', { id: 'd' });
    const picked = keyMetrics(section('s', [a1, a2, b, c, d]), 2026).map((m) => m.row.indicator.id);
    expect(picked).toEqual(['a1', 'b', 'c']);
  });

  it('takes each kind of population once, though two datasets publish the same one (ADR-0127)', () => {
    const living = row('a', { id: 'on-1-january', concept: 'population.resident' });
    const again = row('b', { id: 'residents', concept: 'population.resident' });
    const registered = row('c', { id: 'domicile', concept: 'population.domicile' });
    const births = row('d', { id: 'births', unit: '%' });
    expect(
      keyMetrics(section('s', [births, living, again, registered]), 2026).map(
        (m) => m.row.indicator.id,
      ),
    ).toEqual(['on-1-january', 'domicile', 'births']);
  });

  it('puts the figures the country names after the populations, each from the first dataset that has it', () => {
    const people = row('p', { id: 'people', concept: 'population.domicile' });
    const better = row('b', { id: 'better', aggregation: 'none', direction: 'higher-is-better' });
    // The same dataset as the population: named, it still gets its place.
    const births = row('p', { id: 'births', unit: '%' });
    const old = row('o', { id: 'old', unit: '%' });
    const all = section('s', [better, old, births, people]);
    const named = [
      [
        { datasetId: 'local', indicatorId: 'births' },
        { datasetId: 'p', indicatorId: 'births' },
      ],
      [{ datasetId: 'o', indicatorId: 'old' }],
      [{ datasetId: 'none', indicatorId: 'none' }],
    ];
    const ids = (max?: number) => keyMetrics(all, 2026, max, named).map((m) => m.row.indicator.id);
    expect(ids()).toEqual(['people', 'births', 'old']);
    expect(ids(4)).toEqual(['people', 'births', 'old', 'better']);
    // Named figures are never held back by the card's size.
    expect(ids(1)).toEqual(['people', 'births', 'old']);
    expect(keyMetrics(section('t', [better]), 2026, 3, named)).toEqual([better]);
  });

  it('charts the first key value with a position of each category, and finds the facts and the trend', () => {
    const people = row('p', { id: 'people', concept: 'population.domicile' }, { points: 8 });
    const area = row('ar', { id: 'area', concept: 'area.km2' }, { meter: null });
    const unranked = row('u', { id: 'unranked' }, { meter: null });
    const highlights = categoryHighlights(
      [section('demographics', [people, area]), section('health', [unranked])],
      2026,
    );
    expect(highlights.map((h) => [h.id, h.valueCount, h.datasetCount])).toEqual([
      ['demographics', 2, 2],
      ['health', 1, 1],
    ]);
    expect(rankProfile(highlights).map((p) => [p.categoryId, p.view.row.indicator.id])).toEqual([
      ['demographics', 'people'],
    ]);
    const glance = glanceRows([section('demographics', [people, area])]);
    expect(glance.population?.row.indicator.id).toBe('people');
    expect(glance.area?.row.indicator.id).toBe('area');
    expect(featuredTrend(highlights)?.row.indicator.id).toBe('people');
    expect(featuredTrend(categoryHighlights([section('h', [unranked])], 2026))).toBeNull();
  });

  it('counts only what the place has itself, never the values of the county on its tabs', () => {
    const economy = section('economy', [row('own', { id: 'a' }), row('own2', { id: 'b' })]);
    const county = section('health', [row('lent', { id: 'c' }, { from: true })]);
    const from = { id: 'P', name: 'Parent', level: 'nuts3' as const };
    const lent = county.datasets.map((d) => ({ ...d, from }));
    const sections = [
      { ...economy, datasets: [...economy.datasets, ...lent] },
      { ...county, datasets: lent },
    ];
    expect(coverageOf(sections, 2)).toEqual({
      values: 2,
      categories: 1,
      datasets: 2,
      published: 4,
      share: 0.5,
    });
    expect(coverageOf([], 0).share).toBe(0);
  });

  it('draws every ranked value of a category on its fingerprint and counts the top and bottom 10 %, shared values left out', () => {
    const rows = fingerprint([
      section('economy', [
        row('a', { id: 'top' }, { meter: 0.95 }),
        row('b', { id: 'bottom' }, { meter: 0.05 }),
        row('c', { id: 'middle' }, { meter: 0.5 }),
        // Lowest, with 10 others of 40: the place is not at the bottom. With 9 others it is.
        row('g', { id: 'shared' }, { meter: 0, tied: 10 }),
        row('h', { id: 'few' }, { meter: 0, tied: 9 }),
        row('d', { id: 'unranked' }, { meter: null }),
        row('e', { id: 'parent' }, { meter: 0.99, from: true }),
      ]),
      section('health', [row('f', { id: 'none' }, { meter: null })]),
    ]);
    expect(rows.map((r) => [r.id, r.dots.length, r.top, r.bottom])).toEqual([['economy', 5, 1, 2]]);
  });

  it('draws the longest series over time, with their first and latest published values', () => {
    const highlights = categoryHighlights(
      [
        section('a', [row('a', { id: 'long' }, { points: 9 })]),
        section('b', [row('b', { id: 'short' }, { points: 2 })]),
        section('c', [row('c', { id: 'mid' }, { points: 4 })]),
      ],
      2026,
    );
    const tiles = trendTiles(highlights);
    expect(tiles.map((t) => t.view.row.indicator.id)).toEqual(['long', 'mid']);
    expect(tiles[0].first).toEqual({ period: '2000', value: 0, flag: null });
    expect(tiles[0].last.period).toBe('2008');
    expect(tiles[0].change).toBe(8);
  });

  it('starts a tile at the first value after a break in the series', () => {
    const broken = (id: string, flags: readonly (string | null)[]) => {
      const view = row(id, { id }, { points: flags.length });
      const dataset = {
        ...view.row.dataset,
        flags: [{ code: 'b', label: 'x', seriesBreak: true }],
      };
      const series = view.row.series.map((p, i) => ({ ...p, flag: flags[i] }));
      return { ...view, row: { ...view.row, dataset, series } } as unknown as RowView;
    };
    const rows = [broken('a', [null, 'b', null, null]), broken('b', [null, null, 'b'])];
    const tiles = trendTiles(categoryHighlights([section('a', rows)], 2026));
    expect(tiles.map((t) => [t.view.row.dataset.id, t.first.period, t.change])).toEqual([
      ['a', '2001', 2],
      // The new method has one value: no change to give.
      ['b', '2002', null],
    ]);
  });

  it('compares the place with its neighbours that have a value, largest first', () => {
    const values = new Map([
      ['P', 50],
      ['N1', 100],
      ['N2', 25],
    ]);
    const bars = neighbourBars(values, { id: 'P', name: 'Place' }, [
      { id: 'N1', name: 'One' },
      { id: 'N2', name: 'Two' },
      { id: 'N3', name: 'No value' },
    ]);
    expect(bars.map((b) => [b.name, b.share, b.isPlace])).toEqual([
      ['One', 1, false],
      ['Place', 0.5, true],
      ['Two', 0.25, false],
    ]);
    expect(neighbourBars(new Map([['P', 1]]), { id: 'P', name: 'Place' }, [])).toEqual([]);
  });
});
