import { RelationsTemplate } from '../../../core/config/country-content.constants';
import { Catalog, IndicatorOption } from '../../../interfaces/catalog';
import { relationsCatalog, testRelations } from '../../../testing/test-relations';
import { parseRelations, RelationsUrlState } from '../relations-url-state';
import { prepareRelations } from './relations-data';
import {
  availableRelationsTemplates,
  matchingRelationsTemplate,
  relationsTemplateParams,
  shownRelationsExample,
} from './relations-templates';

const optionsOf = (catalog: Catalog): IndicatorOption[] =>
  catalog.datasets.flatMap((dataset) =>
    dataset.indicators.map((indicator) => ({
      key: `${dataset.id}/${indicator.id}`,
      ref: { datasetId: dataset.id, indicatorId: indicator.id },
      dataset,
      indicator,
    })),
  );
const OPTIONS = optionsOf(relationsCatalog());
const ref = (id: string) => ({ datasetId: `xx-${id}`, indicatorId: id });

const example = (id: string, extra: Partial<RelationsTemplate> = {}): RelationsTemplate => ({
  id,
  title: id,
  question: `${id}?`,
  mode: 'with',
  indicator: ref('jobs'),
  level: 'lau',
  lookFor: 'The rows.',
  ...extra,
});
const several = (id: string, others: string[], main = 'jobs') =>
  example(id, { mode: 'explain', indicator: ref(main), others: others.map(ref) });

/** The state the link of an example is read back as. */
function stateOf(template: RelationsTemplate): RelationsUrlState {
  const params = Object.entries(relationsTemplateParams(template)).filter(([, v]) => v !== null);
  return parseRelations(Object.fromEntries(params));
}

describe('Relations examples (ADR-0145)', () => {
  it('set every key of the tab, by mode', () => {
    const cleared = { rgrade: null, rsort: null, rwithin: null, rctl: null };
    expect(relationsTemplateParams(example('a', { categories: ['health', 'economy'] }))).toEqual({
      ...cleared,
      rmode: null,
      rlevel: 'lau',
      rind: 'xx-jobs/jobs',
      rcat: 'health,economy',
      ry: null,
      rx: null,
    });
    expect(relationsTemplateParams(several('b', ['income', 'doctors']))).toEqual({
      ...cleared,
      rmode: 'explain',
      rlevel: 'lau',
      rind: null,
      rcat: null,
      ry: 'xx-jobs/jobs',
      rx: 'xx-income/income,xx-doctors/doctors',
    });
  });

  it('hide what the tab cannot open, by the file of the level or by the catalog', () => {
    const all = [
      several('fine', ['income', 'doctors']),
      example('listed', { categories: ['health'] }),
      several('never-compared', ['offences', 'turnout']),
      several('never-compared-with-main', ['minority'], 'offences'),
      several('unknown', ['income', 'none']),
      several('itself', ['jobs']),
      several('nothing', []),
      several('too-many', ['income', 'doctors', 'density', 'ageing', 'grants', 'roads', 'rare']),
      example('no-such-category', { categories: ['health', 'none'] }),
      example('no-such-level', { level: 'nuts2' }),
    ];
    const ids = (set: Parameters<typeof availableRelationsTemplates>[3]) =>
      availableRelationsTemplates(all, OPTIONS, ['nuts3', 'lau'], set).map((t) => t.id);
    expect(ids(null)).toEqual(['fine', 'listed']);
    expect(ids(prepareRelations(testRelations()))).toEqual(['fine', 'listed']);
    // The file has the last word on its own level.
    const file = testRelations();
    const without = prepareRelations({
      ...file,
      indicators: file.indicators.filter((i) => i.indicatorId !== 'income'),
      controls: file.controls.filter((c) => c.id !== 'wealth'),
    });
    expect(ids(without)).toEqual(['listed']);
  });

  it('are the view their own link opens, with the others in any order and the boxes ticked', () => {
    const all = [
      example('labelled', { categories: ['health'] }),
      several('several', ['income', 'doctors']),
    ];
    for (const t of all) {
      expect(matchingRelationsTemplate(all, stateOf(t))?.id).toBe(t.id);
    }
    const state = stateOf(all[1]);
    const moved = { ...state, xs: [...state.xs].reverse(), within: true, controls: true };
    expect(matchingRelationsTemplate(all, moved)?.id).toBe('several');
    expect(matchingRelationsTemplate(all, { ...state, xs: state.xs.slice(1) })).toBeUndefined();
    expect(
      matchingRelationsTemplate(all, { ...stateOf(all[0]), categories: null }),
    ).toBeUndefined();
  });

  it('keep their notes while the question is the same: mode, main indicator and others', () => {
    const all = [
      example('labelled', { categories: ['health'] }),
      several('several', ['income', 'doctors']),
    ];
    const list = stateOf(all[0]);
    const set = stateOf(all[1]);
    expect(shownRelationsExample(all, set)?.activeId).toBe('several');
    for (const [state, at] of [
      [{ ...list, categories: null }, 0],
      [{ ...set, level: 'nuts3' }, 1],
    ] as const) {
      expect(shownRelationsExample(all, state)).toEqual({
        template: all[at],
        activeId: null,
        back: relationsTemplateParams(all[at]),
      });
    }
    // Other indicators, or the other mode, ask something else.
    expect(shownRelationsExample(all, { ...set, xs: set.xs.slice(1) })).toBeNull();
    expect(shownRelationsExample(all, { ...set, mode: 'with' })).toBeNull();
  });
});
