import { ClustersTemplate } from '../../../core/config/country-content.constants';
import { DatasetInfo } from '../../../interfaces/catalog';
import { CLUSTER_DATASETS } from '../../../testing/test-clusters';
import {
  availableClustersTemplates,
  clustersTemplateParams,
  matchingClustersTemplate,
  shownClustersExample,
} from './clusters-templates';

const options = (datasets: readonly DatasetInfo[]) =>
  datasets.flatMap((dataset) =>
    dataset.indicators.map((indicator) => ({
      key: `${dataset.id}/${indicator.id}`,
      ref: { datasetId: dataset.id, indicatorId: indicator.id },
      dataset,
      indicator,
    })),
  );

const example = (id: string, extra: Partial<ClustersTemplate> = {}): ClustersTemplate => ({
  id,
  title: id,
  question: `${id}?`,
  indicator: { datasetId: 'xx-income', indicatorId: 'income' },
  level: 'nuts3',
  lookFor: 'The map.',
  ...extra,
});

describe('Neighbours examples (ADR-0145)', () => {
  it('set every key of the tab: the period only when the example names one', () => {
    expect(clustersTemplateParams(example('a'))).toEqual({
      clind: 'xx-income/income',
      cllevel: 'nuts3',
      clperiod: null,
      clp: null,
    });
    expect(clustersTemplateParams(example('a', { period: '2023' })).clperiod).toBe('2023');
  });

  it('hide what the tab cannot open: an unknown indicator, level or period', () => {
    const available = availableClustersTemplates(
      [
        example('fine'),
        example('dated', { period: '2023' }),
        example('unknown', { indicator: { datasetId: 'xx-income', indicatorId: 'none' } }),
        example('no-such-level', { level: 'lau' }),
        example('not-offered-level', { level: 'country' }),
        example('no-such-period', { period: '1999' }),
      ],
      options(CLUSTER_DATASETS),
      ['nuts3', 'lau'],
    );
    expect(available.map((t) => t.id)).toEqual(['fine', 'dated']);
  });

  it('are the view with the same indicator and level, whatever the significance', () => {
    const all = [example('dated', { period: '2023' }), example('latest')];
    const state = {
      indicator: 'xx-income/income',
      level: 'nuts3',
      period: '2024',
      significance: '0.01',
    };
    expect(matchingClustersTemplate(all, state)?.id).toBe('latest');
    expect(matchingClustersTemplate(all, { ...state, period: '2023' })?.id).toBe('dated');
    expect(matchingClustersTemplate(all, { ...state, level: 'lau' })).toBeUndefined();
    expect(matchingClustersTemplate(all, { ...state, indicator: null })).toBeUndefined();
  });

  it('keep their notes while the view is about the same indicator, with the way back', () => {
    const all = [example('counties', { period: '2023' }), example('communes', { level: 'lau' })];
    const state = {
      indicator: 'xx-income/income',
      level: 'nuts3',
      period: '2023',
      significance: null,
    };
    expect(shownClustersExample(all, state)).toEqual({
      template: all[0],
      activeId: 'counties',
      back: null,
    });
    // Another period: the same notes, no longer the example. Another level: the example of that level.
    expect(shownClustersExample(all, { ...state, period: '2024' })).toEqual({
      template: all[0],
      activeId: null,
      back: clustersTemplateParams(all[0]),
    });
    expect(shownClustersExample(all, { ...state, level: 'lau' })?.activeId).toBe('communes');
    expect(shownClustersExample(all, { ...state, level: 'nuts2' })?.template.id).toBe('counties');
    expect(shownClustersExample(all, { ...state, indicator: 'xx-party/party' })).toBeNull();
  });
});
