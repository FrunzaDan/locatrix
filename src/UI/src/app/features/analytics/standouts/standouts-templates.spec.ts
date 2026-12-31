import { StandoutsTemplate } from '../../../core/config/country-content.constants';
import { STANDOUT_DATASETS } from '../../../testing/test-standouts';
import {
  availableStandoutsTemplates,
  matchingStandoutsTemplate,
  shownStandoutsExample,
  standoutsTemplateParams,
} from './standouts-templates';

const OPTIONS = STANDOUT_DATASETS.flatMap((dataset) =>
  dataset.indicators.map((indicator) => ({
    key: `${dataset.id}/${indicator.id}`,
    ref: { datasetId: dataset.id, indicatorId: indicator.id },
    dataset,
    indicator,
  })),
);

const example = (id: string, extra: Partial<StandoutsTemplate> = {}): StandoutsTemplate => ({
  id,
  title: id,
  question: `${id}?`,
  indicator: { datasetId: 'xx-doctors', indicatorId: 'doctors' },
  level: 'nuts3',
  lookFor: 'The lists.',
  ...extra,
});

describe('Stand-outs examples (ADR-0145)', () => {
  it('set every key of the tab: the latest period, no place', () => {
    expect(standoutsTemplateParams(example('a', { direction: 'above' }))).toEqual({
      soind: 'xx-doctors/doctors',
      solevel: 'nuts3',
      soperiod: null,
      sodir: 'above',
      soplace: null,
    });
    expect(standoutsTemplateParams(example('a')).sodir).toBeNull();
  });

  it('hide what the tab cannot open: not offered, or not fitted at the level', () => {
    const available = availableStandoutsTemplates(
      [
        example('fine'),
        example('of-a-control', { indicator: { datasetId: 'xx-income', indicatorId: 'income' } }),
        example('unknown', { indicator: { datasetId: 'xx-none', indicatorId: 'none' } }),
        example('other-level', { level: 'lau' }),
      ],
      OPTIONS,
      (dataset) => (dataset.id === 'xx-income' ? [] : ['nuts3']),
    );
    expect(available.map((t) => t.id)).toEqual(['fine']);
  });

  it('are the view with the same indicator, level and named list, at any period and place', () => {
    const all = [example('above', { direction: 'above' }), example('both')];
    const state = {
      indicator: 'xx-doctors/doctors',
      level: 'nuts3',
      period: '2023',
      direction: 'below',
      place: 'XX3',
    };
    expect(matchingStandoutsTemplate(all, state)?.id).toBe('both');
    expect(matchingStandoutsTemplate(all, { ...state, direction: 'above' })?.id).toBe('above');
    expect(matchingStandoutsTemplate(all, { ...state, level: 'lau' })).toBeUndefined();
  });

  it('keep their notes while the view is about the same indicator, with the way back', () => {
    const all = [example('above', { direction: 'above' })];
    const state = {
      indicator: 'xx-doctors/doctors',
      level: 'nuts3',
      period: '2023',
      direction: 'above',
      place: null,
    };
    expect(shownStandoutsExample(all, state)?.activeId).toBe('above');
    for (const changed of [
      { ...state, direction: null },
      { ...state, level: 'lau' },
    ]) {
      expect(shownStandoutsExample(all, changed)).toEqual({
        template: all[0],
        activeId: null,
        back: standoutsTemplateParams(all[0]),
      });
    }
    expect(shownStandoutsExample(all, { ...state, indicator: null })).toBeNull();
  });
});
