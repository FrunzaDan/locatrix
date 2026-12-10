import { exampleSearches } from './find-examples';

const ref = (indicatorId: string) => ({ datasetId: 'xx-d', indicatorId });

describe('exampleSearches', () => {
  it('builds three searches from the featured indicators offered at the level', () => {
    const examples = exampleSearches(
      [ref('a'), ref('hidden'), ref('b'), ref('a'), ref('c')],
      (r) => ({ offered: r.indicatorId !== 'hidden', country: true, parent: true }),
    );
    expect(examples).toEqual([
      [{ ...ref('a'), op: 'top-tenth' }],
      [{ ...ref('b'), op: 'gt-country' }],
      [
        { ...ref('a'), op: 'gt-parent' },
        { ...ref('c'), op: 'bottom-tenth' },
      ],
    ]);
  });

  it('falls back when the country or the parents have no values', () => {
    const examples = exampleSearches([ref('a'), ref('b')], () => ({
      offered: true,
      country: false,
      parent: false,
    }));
    expect(examples).toEqual([
      [{ ...ref('a'), op: 'top-tenth' }],
      [{ ...ref('b'), op: 'bottom-tenth' }],
      [
        { ...ref('a'), op: 'top-tenth' },
        { ...ref('b'), op: 'top-tenth' },
      ],
    ]);
    expect(exampleSearches([], () => ({ offered: true, country: true, parent: true }))).toEqual([]);
  });
});
