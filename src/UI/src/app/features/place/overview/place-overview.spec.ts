import { localiseCatalog } from '../../../core/data/catalog-text';
import { IndicatorDefinition } from '../../../interfaces/catalog';
import { testCatalog, testDataset } from '../../../testing/fake-data-source';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import {
  categoryHighlights,
  featuredTrend,
  fingerprint,
  glanceRows,
  neighbourBars,
  trendTiles,
  isRate,
  keyMetrics,
  overviewScore,
  rankProfile,
} from './place-overview';

/** A row as the page builds it, with only what the Overview reads. */
function row(
  dataset: string,
  indicator: Partial<IndicatorDefinition> & { id: string },
  options: { period?: string; points?: number; meter?: number | null; from?: boolean } = {},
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
    latest: { period: options.period ?? '2025', value: 1, of: 10 },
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
  it('knows a rate or share by its unit', () => {
    expect(isRate({ unit: '%' })).toBe(true);
    expect(isRate({ unit: 'lei per inhabitant' })).toBe(true);
    expect(isRate({ unit: 'per 1,000 inhabitants' })).toBe(true);
    expect(isRate({ unit: 'persons' })).toBe(false);
  });

  it('knows a rate by its published unit in a translated catalog, so both languages pick alike', () => {
    const income: IndicatorDefinition = {
      id: 'income',
      name: 'Income',
      unit: 'lei per inhabitant',
      aggregation: 'none',
      decimals: 0,
      derivedLevels: [],
    };
    const ro = localiseCatalog(testCatalog([testDataset({ indicators: [income] })]), {
      'lei per inhabitant': 'lei pe locuitor',
    });
    const translated = ro.datasets[0].indicators[0];
    expect(translated.unit).toBe('lei pe locuitor');
    expect(isRate(translated)).toBe(true);
    // a rate 2 + a recent series 1, in both languages
    expect(overviewScore(row('a', income), 2026)).toBe(3);
    expect(overviewScore(row('a', translated), 2026)).toBe(3);
  });

  it('never picks an ancestor’s, sensitive, modelled or band-bound value', () => {
    expect(overviewScore(row('a', { id: 'x' }, { from: true }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x', sensitivity: 'identity' }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x', kind: 'modelled' }), 2026)).toBeNull();
    expect(overviewScore(row('a', { id: 'x' }), 2026)).toBe(1);
  });

  it('puts a population first, then values with a better side, rates and long, recent series', () => {
    const total = row('a', { id: 'total' });
    const rate = row('b', { id: 'rate', unit: '%' });
    const better = row('c', { id: 'better', unit: '%', direction: 'higher-is-better' });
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

  it('draws every ranked value of a category on its fingerprint and counts the tenths', () => {
    const rows = fingerprint([
      section('economy', [
        row('a', { id: 'top' }, { meter: 0.95 }),
        row('b', { id: 'bottom' }, { meter: 0.05 }),
        row('c', { id: 'middle' }, { meter: 0.5 }),
        row('d', { id: 'unranked' }, { meter: null }),
        row('e', { id: 'parent' }, { meter: 0.99, from: true }),
      ]),
      section('health', [row('f', { id: 'none' }, { meter: null })]),
    ]);
    expect(rows.map((r) => [r.id, r.dots.length, r.top, r.bottom])).toEqual([['economy', 3, 1, 1]]);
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
