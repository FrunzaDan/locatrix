import { IndicatorDefinition } from '../../interfaces/catalog';
import type { LinkControl } from '../../interfaces/links';
import { testDataset } from '../../testing/fake-data-source';
import { QuestionLevel, questionsFor } from './analytics-questions';

const base: IndicatorDefinition = {
  id: 'rate',
  name: 'Rate',
  unit: '%',
  aggregation: 'none',
  decimals: 1,
  derivedLevels: [],
};
const CONTROLS: readonly LinkControl[] = [
  { id: 'wealth', indicator: { datasetId: 'xx-income', indicatorId: 'income', period: '2024' } },
];
const level = (over: Partial<QuestionLevel> = {}): QuestionLevel => ({
  values: 42,
  drawn: true,
  controls: CONTROLS,
  ...over,
});
function ask(over: Partial<IndicatorDefinition> = {}, at = level(), id = 'xx-rates') {
  const indicator = { ...base, ...over };
  return questionsFor({ dataset: testDataset({ id, indicators: [indicator] }), indicator }, at);
}

describe('questionsFor (ADR-0125)', () => {
  it('asks every tab about a measured rate with values in enough places', () => {
    expect(ask()).toEqual(['relations', 'groups', 'gaps', 'clusters', 'standouts']);
  });

  it('leaves out the tabs whose fewest places the values do not reach', () => {
    expect(ask({}, level({ values: 29 }))).toEqual(['groups', 'gaps']);
    expect(ask({}, level({ values: 4 }))).toEqual(['groups']);
    expect(ask({}, level({ values: 0 }))).toEqual([]);
  });

  it('needs a drawn level for Relations and Clusters, and controls of another dataset for Stand-outs', () => {
    expect(ask({}, level({ drawn: false }))).toEqual(['groups', 'gaps', 'standouts']);
    expect(ask({}, level({ controls: [] }))).not.toContain('standouts');
    expect(ask({}, level(), 'xx-income')).not.toContain('standouts');
  });

  it('follows the build on what Relations tests: no totals, no models', () => {
    expect(ask({ aggregation: 'sum' })).toEqual(['groups', 'gaps', 'clusters', 'standouts']);
    expect(ask({ kind: 'modelled' })).toEqual(['groups', 'gaps', 'clusters']);
  });

  it('never ranks a sensitive figure, and asks nothing of codes or the bounds of a band', () => {
    expect(ask({ sensitivity: 'civic' })).toEqual(['relations', 'groups', 'clusters']);
    expect(ask({ categories: [{ code: 1, label: 'A' }] })).toEqual([]);
    const middle = { ...base, id: 'mid', band: { low: 'rate', high: 'top', label: 'Band' } };
    const dataset = testDataset({ indicators: [middle, base] });
    expect(questionsFor({ dataset, indicator: base }, level())).toEqual([]);
    expect(questionsFor({ dataset, indicator: middle }, level())).toContain('relations');
  });

  it('does not ask how a population differs by size, or how far apart places are on it', () => {
    expect(ask({ concept: 'population.resident' })).toEqual(['relations', 'clusters', 'standouts']);
  });
});
