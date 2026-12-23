import { WrittenView } from '../../core/stores/country-content';
import { exampleSearches, questionOf, readyQuestions } from './find-examples';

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

describe('readyQuestions', () => {
  const figure = (id: string, group: string, op: string, number?: number) => ({
    id,
    group,
    op,
    number,
    refs: [ref(id)],
    label: null,
    text: () => '',
  });
  const texts: Record<string, string> = {
    basics: 'The basics',
    'basics-note': 'A note.',
    half: 'Half',
  };
  const view: WrittenView = {
    text: (key) => texts[key] ?? '',
    figures: [
      figure('doctors', 'basics', 'gt', 0),
      figure('water', 'half', 'gt', 0),
      figure('moves', 'basics', 'gt-country'),
      figure('sewer', 'half', 'gt'),
      figure('lost', 'untitled', 'top-tenth'),
    ],
  };

  it('groups the figures into questions and leaves out one it cannot ask whole', () => {
    // "half" lacks the number of one condition; "untitled" has no title.
    const questions = readyQuestions(view, () => true);
    expect(questions).toEqual([
      {
        title: 'The basics',
        note: 'A note.',
        conditions: [
          { ...ref('doctors'), op: 'gt', value: 0 },
          { ...ref('moves'), op: 'gt-country' },
        ],
      },
    ]);
    expect(readyQuestions(view, (c) => c.indicatorId !== 'moves')).toEqual([]);
    expect(readyQuestions(undefined, () => true)).toEqual([]);
  });

  it('knows the question a search is', () => {
    const questions = readyQuestions(view, () => true);
    expect(questionOf(questions, questions[0].conditions)?.title).toBe('The basics');
    expect(questionOf(questions, questions[0].conditions.slice(1))).toBeUndefined();
    expect(questionOf(questions, [])).toBeUndefined();
  });
});
