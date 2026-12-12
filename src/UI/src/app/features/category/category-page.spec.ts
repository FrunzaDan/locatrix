import { localiseCatalog } from '../../core/data/catalog-text';
import { CategoryInfo, DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { testCatalog, testDataset, testOverlay } from '../../testing/fake-data-source';
import {
  categoryCounts,
  datasetGroups,
  isRate,
  keyValues,
  keyValueScore,
  latestYear,
  mapLevel,
  periodSpan,
  resolveCategoryPage,
} from './category-page';

const CATEGORIES: CategoryInfo[] = [
  { id: 'environment', name: 'Environment' },
  { id: 'climate', name: 'Climate', parent: 'environment' },
  { id: 'land', name: 'Land', aliases: ['administration'] },
];

const indicator = (id: string, extra: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id,
  name: id,
  unit: 'persons',
  aggregation: 'sum',
  decimals: 0,
  derivedLevels: [],
  ...extra,
});

const dataset = (
  id: string,
  indicators: IndicatorDefinition[],
  extra: Partial<DatasetInfo> = {},
): DatasetInfo =>
  testDataset({ id, indicators, geoLevels: ['country', 'nuts3'], periods: ['2024'], ...extra });

describe('resolveCategoryPage', () => {
  it('opens a published category, moves an alias, refuses an unknown id', () => {
    expect(resolveCategoryPage('climate', CATEGORIES, [])).toEqual({
      kind: 'found',
      id: 'climate',
    });
    expect(resolveCategoryPage('administration', CATEGORIES, [])).toEqual({
      kind: 'moved',
      id: 'land',
    });
    expect(resolveCategoryPage('nope', CATEGORIES, ['nope'])).toEqual({ kind: 'unknown' });
  });

  it('judges an id against the used ones in a catalog without category info', () => {
    expect(resolveCategoryPage('health', [], ['health'])).toEqual({ kind: 'found', id: 'health' });
    expect(resolveCategoryPage('nope', [], ['health'])).toEqual({ kind: 'unknown' });
  });
});

describe('categoryCounts', () => {
  it('counts datasets, indicators, levels, sources and layers from the catalog', () => {
    const counts = categoryCounts(
      [
        dataset('a', [indicator('x'), indicator('y')], { periods: ['2020', '2023'] }),
        dataset('b', [indicator('z', { kind: 'modelled' })], {
          periods: ['2050', '2100'],
          sourceIds: ['src', 'other'],
          geoLevels: ['lau'],
        }),
      ],
      [testOverlay({ sourceIds: ['osm'] })],
      ['nuts3', 'lau'],
    );
    expect(counts).toEqual({
      datasets: 2,
      indicators: 3,
      levels: ['nuts3', 'lau'],
      sources: ['src', 'other', 'osm'],
      overlays: 1,
      // A modelled 2100 is not the latest period.
      latestPeriod: '2023',
    });
  });
});

describe('mapLevel', () => {
  it('takes the untiled level with the most places', () => {
    expect(
      mapLevel([
        { id: 'nuts2', places: 8, tiled: false },
        { id: 'nuts3', places: 42, tiled: false },
        { id: 'lau', places: 3181, tiled: true },
      ]),
    ).toBe('nuts3');
  });

  it('takes the later level while the places are not counted yet, and none when all are tiled', () => {
    expect(
      mapLevel([
        { id: 'nuts2', places: 0, tiled: false },
        { id: 'nuts3', places: 0, tiled: false },
      ]),
    ).toBe('nuts3');
    expect(mapLevel([{ id: 'lau', places: 10, tiled: true }])).toBeNull();
  });
});

describe('keyValueScore and keyValues', () => {
  const rate = indicator('rate', { unit: '%', aggregation: 'none', direction: 'lower-is-better' });
  const population = indicator('population', { concept: 'population.resident' });

  it('scores a population, a direction, a rate, a long and a recent series, a published level', () => {
    const long = dataset('d', [rate], { periods: ['2019', '2020', '2021', '2022', '2023'] });
    // direction 4 + rate 2 + long 1 + recent 1 + published at the level 1
    expect(keyValueScore(long, rate, 'nuts3', 2024)).toBe(9);
    const old = dataset('o', [population], { periods: ['2011'] });
    // population 8 + published 1
    expect(keyValueScore(old, population, 'nuts3', 2024)).toBe(9);
    const derived = indicator('derived', { derivedLevels: ['nuts3'] });
    expect(keyValueScore(dataset('s', [derived]), derived, 'nuts3', 2024)).toBe(1);
  });

  it('never picks a value without data at the level, sensitive, categorical, modelled or a band bound', () => {
    const at = (i: IndicatorDefinition, extra: Partial<DatasetInfo> = {}) =>
      keyValueScore(dataset('d', [i], extra), i, 'nuts3', 2024);
    expect(at(rate, { geoLevels: ['country'] })).toBeNull();
    expect(at(rate, { periods: [] })).toBeNull();
    expect(at(indicator('s', { sensitivity: 'identity' }))).toBeNull();
    expect(at(indicator('c', { categories: [{ code: 1, label: 'A' }] }))).toBeNull();
    expect(at(indicator('m', { kind: 'modelled' }))).toBeNull();
    const mid = indicator('mid', { band: { low: 'p10', high: 'p90', label: 'spread' } });
    const low = indicator('p10');
    expect(keyValueScore(dataset('b', [mid, low]), low, 'nuts3', 2024)).toBeNull();
  });

  it('keeps the best value of each dataset, at most the maximum, ties in catalog order', () => {
    const datasets = [
      dataset('a', [indicator('count'), rate]),
      dataset('b', [indicator('count2')]),
      dataset('c', [population]),
      dataset('d', [indicator('count3')]),
    ];
    const picked = keyValues(datasets, 'nuts3', 2024, 3).map(
      (k) => `${k.dataset.id}/${k.indicator.id}`,
    );
    expect(picked).toEqual(['c/population', 'a/rate', 'b/count2']);
  });

  it('draws one population only', () => {
    const census = indicator('census', { concept: 'population.domicile' });
    const picked = keyValues(
      [dataset('c', [population]), dataset('e', [census]), dataset('a', [rate])],
      'nuts3',
      2024,
    ).map((k) => k.indicator.id);
    expect(picked).toEqual(['population', 'rate']);
  });
});

describe('datasetGroups', () => {
  it('lists the category first, then each child with datasets', () => {
    const own = dataset('own', [indicator('x')], { category: 'environment' });
    const hot = dataset('hot', [indicator('x')], { category: 'climate' });
    const groups = datasetGroups('environment', CATEGORIES, [hot, own]);
    expect(groups.map((g) => [g.id, g.child, g.datasets.map((d) => d.id)])).toEqual([
      ['environment', false, ['own']],
      ['climate', true, ['hot']],
    ]);
    expect(datasetGroups('land', CATEGORIES, [own])).toEqual([]);
  });
});

describe('small helpers', () => {
  it('tells rates and shares from counts', () => {
    expect(isRate({ unit: '%' })).toBe(true);
    expect(isRate({ unit: 'per 1,000 inhabitants' })).toBe(true);
    expect(isRate({ unit: 'persons/km²' })).toBe(true);
    expect(isRate({ unit: 'persons' })).toBe(false);
  });

  it('tells a rate by its published unit in a translated catalog, so both languages score alike', () => {
    const births = indicator('births', { unit: 'per 1,000 inhabitants', aggregation: 'none' });
    const en = dataset('d', [births]);
    const ro = localiseCatalog(testCatalog([en]), {
      'per 1,000 inhabitants': 'la 1.000 de locuitori',
    }).datasets[0];
    const translated = ro.indicators[0];
    expect(translated.unit).toBe('la 1.000 de locuitori');
    expect(isRate(translated)).toBe(true);
    // a rate 2 + a recent series 1 + published at the level 1, in both languages
    expect(keyValueScore(en, births, 'nuts3', 2024)).toBe(4);
    expect(keyValueScore(ro, translated, 'nuts3', 2024)).toBe(4);
  });

  it('finds the newest observed year', () => {
    expect(
      latestYear([
        dataset('a', [indicator('x')], { periods: ['2022'] }),
        dataset('m', [indicator('y', { kind: 'modelled' })], { periods: ['2100'] }),
      ]),
    ).toBe(2022);
    expect(latestYear([])).toBeNull();
  });

  it('writes a period span', () => {
    expect(periodSpan(['2010', '2024'], (p) => p)).toBe('2010–2024');
    expect(periodSpan(['2024'], (p) => p)).toBe('2024');
    expect(periodSpan([], (p) => p)).toBe('');
  });
});
