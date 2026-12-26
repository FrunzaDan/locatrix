import { IndicatorOption } from '../../../interfaces/catalog';
import { distinctPairs, pinnedPairs, suggesting, twoHighest } from './compare-start';

const place = (id: string, level: 'nuts3' | 'lau') => ({ id, level });

describe('compare start', () => {
  it('pairs the first pinned place of a level with the others of it, three pairs at most', () => {
    expect(pinnedPairs([place('A', 'lau'), place('C', 'nuts3')])).toEqual([]);
    expect(
      pinnedPairs([place('A', 'lau'), place('C', 'nuts3'), place('B', 'lau'), place('D', 'nuts3')]),
    ).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ]);
    expect(pinnedPairs(['A', 'B', 'C', 'D', 'E'].map((id) => place(id, 'lau')))).toHaveLength(3);
  });

  it('says "the two highest" only where a third is not level with the second', () => {
    const ranked = (...values: number[]) => values.map((value, i) => ({ geoId: `P${i}`, value }));
    expect(twoHighest(ranked(9, 5, 4))).toEqual(['P0', 'P1']);
    expect(twoHighest(ranked(9, 5))).toEqual(['P0', 'P1']);
    expect(twoHighest(ranked(9, 5, 5))).toBeNull();
    expect(twoHighest(ranked(9))).toBeNull();
  });

  it('takes no figure whose high side is the worse one, nor one that is never ranked', () => {
    const ref = (indicatorId: string) => ({ datasetId: 'd', indicatorId });
    const traits: Record<string, object> = {
      income: { direction: 'higher-is-better' },
      jobless: { direction: 'lower-is-better' },
      faith: { sensitivity: 'identity' },
      forecast: { kind: 'modelled' },
      people: {},
    };
    const option = (r: { datasetId: string; indicatorId: string }) =>
      ({ ref: r, indicator: { id: r.indicatorId, ...traits[r.indicatorId] } }) as IndicatorOption;
    const featured = {
      rankings: ['income', 'jobless', 'people'].map((id) => ({
        ...ref(id),
        title: id,
        mode: 'value' as const,
      })),
      kpis: ['people', 'faith', 'forecast'].map((id) => ({ ...ref(id), label: id, lag: 1 })),
    };
    expect(suggesting(featured, option).map((o) => o.ref.indicatorId)).toEqual([
      'income',
      'people',
    ]);
    expect(suggesting(undefined, option)).toEqual([]);
  });

  it('offers a pair once, in whichever order it comes', () => {
    const pairs = [['A', 'B'] as const, ['B', 'A'] as const, ['A', 'C'] as const];
    expect(distinctPairs(pairs.map((pair) => ({ pair }))).map((p) => p.pair)).toEqual([
      ['A', 'B'],
      ['A', 'C'],
    ]);
  });
});
