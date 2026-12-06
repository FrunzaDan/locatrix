import { testDataset } from '../../testing/fake-data-source';
import { featuredFirst, groupIndicators, rankedFirst } from './indicator-groups';

describe('groupIndicators', () => {
  const option = (id: string, geoLevels: ReturnType<typeof testDataset>['geoLevels']) => {
    const dataset = testDataset({ id, title: id, geoLevels });
    const indicator = dataset.indicators[0];
    return {
      key: `${id}/${indicator.id}`,
      ref: { datasetId: id, indicatorId: indicator.id },
      dataset,
      indicator,
    };
  };
  const options = [option('regions', ['country', 'nuts3']), option('towns', ['lau'])];
  const ids = (level?: Parameters<typeof groupIndicators>[1]) =>
    groupIndicators(options, level).map((g) => g.label);

  it('keeps the datasets published at a level, or at any of several levels', () => {
    expect(ids()).toEqual(['regions', 'towns']);
    expect(ids('nuts3')).toEqual(['regions']);
    expect(ids(['nuts3', 'lau'])).toEqual(['regions', 'towns']);
    expect(ids(['nuts1'])).toEqual([]);
  });

  it('puts the indicators that may be ranked first, so a default is never a sensitive or categorical one', () => {
    const plain = option('plain', ['nuts3']);
    const civic = { ...option('civic', ['nuts3']) };
    const sensitive = {
      ...civic,
      indicator: { ...civic.indicator, sensitivity: 'civic' as const },
    };
    const coded = option('coded', ['nuts3']);
    const categorical = {
      ...coded,
      indicator: {
        ...coded.indicator,
        categories: [
          { code: 1, label: 'A' },
          { code: 2, label: 'B' },
        ],
      },
    };
    const projected = option('projected', ['nuts3']);
    const modelled = {
      ...projected,
      indicator: { ...projected.indicator, kind: 'modelled' as const },
    };
    const byKey = new Map([sensitive, categorical, modelled, plain].map((o) => [o.key, o]));
    expect(
      rankedFirst([sensitive.key, modelled.key, categorical.key, plain.key], (k) => byKey.get(k)),
    ).toEqual([plain.key, modelled.key, sensitive.key, categorical.key]);
    expect(rankedFirst([sensitive.key], (k) => byKey.get(k))).toEqual([sensitive.key]);
  });

  it("opens on the country's featured indicators, KPIs then rankings, when they may be ranked (wave 16)", () => {
    const a = option('a', ['lau']);
    const b = option('b', ['nuts3']);
    const c = option('c', ['nuts3']);
    const civic = option('civic', ['nuts3']);
    const sensitive = {
      ...civic,
      indicator: { ...civic.indicator, sensitivity: 'civic' as const },
    };
    const byKey = new Map([a, b, c, sensitive].map((o) => [o.key, o]));
    const keys = [sensitive.key, a.key, b.key, c.key];
    const look = (k: string) => byKey.get(k);
    // c (a KPI) and b (a ranking, also listed twice) go first; the sensitive one never, the unknown one is skipped.
    expect(
      featuredFirst(
        keys,
        [c.ref, sensitive.ref, { datasetId: 'gone', indicatorId: 'x' }, b.ref, c.ref],
        look,
      ),
    ).toEqual([c.key, b.key, a.key, sensitive.key]);
    expect(featuredFirst(keys, [], look)).toEqual(rankedFirst(keys, look));
  });
});
