import { PUBLISHED, ValueView, ViewOption } from '../analytics/value-view';
import {
  nextValueView,
  parseValueView,
  resolveValueView,
  valueViewNotice,
  valueViewQuery,
  viewWithChoice,
} from './value-view-url';

const population = { datasetId: 'xx-population', indicatorId: 'population' };
const published: ViewOption = { kind: 'published', label: 'As published', view: PUBLISHED };
const change: ViewOption = {
  kind: 'change',
  label: 'Change since …',
  choiceLabel: 'Since',
  choices: [
    { value: '2023', label: '2023' },
    { value: '2020', label: '2020' },
  ],
  view: { kind: 'change', from: '2023' },
};
const perCapita: ViewOption = {
  kind: 'perCapita',
  label: 'Per inhabitant',
  choices: [{ value: 'xx-population/population', label: 'Population' }],
  view: { kind: 'perCapita', population },
};
const perArea: ViewOption = { kind: 'perArea', label: 'Per km²', view: { kind: 'perArea' } };
const all = [published, change, perCapita, perArea];

describe('value view in the URL', () => {
  it('writes nothing for the published values and one parameter per part otherwise', () => {
    expect(valueViewQuery(PUBLISHED)).toEqual({ values: null, from: null, pop: null });
    expect(valueViewQuery({ kind: 'change', from: '2020' })).toEqual({
      values: 'change',
      from: '2020',
      pop: null,
    });
    expect(valueViewQuery({ kind: 'perCapita', population })).toEqual({
      values: 'capita',
      from: null,
      pop: 'xx-population/population',
    });
    expect(valueViewQuery({ kind: 'perArea' }).values).toBe('km2');
  });

  it('reads back what it writes, and nothing malformed', () => {
    const views: ValueView[] = [
      PUBLISHED,
      { kind: 'change', from: '2020' },
      { kind: 'perCapita', population },
      { kind: 'perArea' },
    ];
    for (const view of views) {
      expect(parseValueView(valueViewQuery(view))).toEqual(view);
    }
    expect(parseValueView({ values: undefined, from: '2020', pop: undefined })).toEqual(PUBLISHED);
    expect(parseValueView({ values: 'change', from: undefined, pop: undefined })).toBeNull();
    expect(parseValueView({ values: 'capita', from: undefined, pop: 'nope' })).toBeNull();
    expect(parseValueView({ values: 'density', from: undefined, pop: undefined })).toBeNull();
  });

  it('shows the asked-for view when offered, else its kind with the first choice, else the published values', () => {
    expect(resolveValueView({ kind: 'change', from: '2020' }, all)).toEqual({
      kind: 'change',
      from: '2020',
    });
    expect(resolveValueView({ kind: 'change', from: '1999' }, all)).toEqual(change.view);
    expect(resolveValueView({ kind: 'perArea' }, all)).toEqual({ kind: 'perArea' });
    expect(resolveValueView({ kind: 'perArea' }, [published])).toEqual(PUBLISHED);
    expect(resolveValueView(null, all)).toEqual(PUBLISHED);
    expect(viewWithChoice(change, '2020')).toEqual({ kind: 'change', from: '2020' });
    expect(viewWithChoice(perCapita, 'xx-population/population')).toEqual(perCapita.view);
    expect(viewWithChoice(perCapita, 'nope')).toEqual(perCapita.view);
  });

  it('says in a notice when the link’s values cannot be shown', () => {
    const params = (values?: string, from?: string) => ({ values, from, pop: undefined });
    expect(valueViewNotice(params(), PUBLISHED, all, 'Population')).toBeNull();
    expect(valueViewNotice(params('km2'), { kind: 'perArea' }, all, 'Population')).toBeNull();
    expect(valueViewNotice(params('density'), PUBLISHED, all, 'Population')).toBe(
      '“values=density” is not a values setting; showing As published.',
    );
    expect(valueViewNotice(params('change', '2020'), PUBLISHED, [published], 'Population')).toBe(
      'Population cannot be shown as “values=change&from=2020”; showing As published.',
    );
  });

  it('shows a link’s view once the options it needs arrive, and keeps a view picked since', () => {
    const asked: ValueView = { kind: 'change', from: '2020' };
    // The periods are not loaded yet: only "As published" is offered.
    const first = nextValueView({ asked, options: [published] });
    expect(first).toEqual(PUBLISHED);
    const loading = { source: { asked, options: [published] }, value: first };
    const shown = nextValueView({ asked, options: all }, loading);
    expect(shown).toEqual(asked);
    // The reader picks another view; the same link (not yet rewritten) does not take it back.
    const picked: ValueView = { kind: 'perArea' };
    expect(
      nextValueView({ asked, options: all }, { source: { asked, options: all }, value: picked }),
    ).toEqual(picked);
    // A new link wins.
    const other: ValueView = { kind: 'change', from: '2023' };
    expect(
      nextValueView(
        { asked: other, options: all },
        { source: { asked, options: all }, value: picked },
      ),
    ).toEqual(other);
  });
});
