import { GapsTemplate } from '../../../core/config/country-content.constants';
import { DatasetInfo } from '../../../interfaces/catalog';
import { testDataset } from '../../../testing/fake-data-source';
import { GapsUrlState } from '../gaps-url-state';
import {
  availableGapsTemplates,
  gapsCards,
  gapsTemplateParams,
  matchingGapsTemplate,
  shownGapsExample,
} from './gaps-templates';

const GDP: DatasetInfo = testDataset({
  id: 'xx-gdp',
  geoLevels: ['country', 'nuts3'],
  periods: ['2012', '2017', '2022'],
  indicators: [
    {
      id: 'gdp',
      name: 'GDP per inhabitant',
      unit: 'EUR per inhabitant',
      aggregation: 'none',
      decimals: 0,
      derivedLevels: [],
    },
    {
      id: 'gdp_total',
      name: 'GDP',
      unit: 'million EUR',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    },
  ],
});
const CRIME: DatasetInfo = testDataset({
  id: 'xx-crime',
  geoLevels: ['nuts3'],
  periods: ['2022'],
  indicators: [
    {
      id: 'offences',
      name: 'Offences',
      unit: 'offences',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
      sensitivity: 'justice',
    },
  ],
});

const CATCH_UP: GapsTemplate = {
  id: 'catch-up',
  theme: 'economy',
  title: 'Are the poorer regions catching up?',
  question: 'Q?',
  indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
  level: 'nuts3',
  catchUp: true,
  change: 'diff',
  lookFor: 'The slope.',
};
const SPREAD: GapsTemplate = {
  id: 'spread',
  title: 'Spread',
  question: 'Q?',
  indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp_total' },
  level: 'nuts3',
  lookFor: 'The Gini line.',
};

function state(overrides: Partial<GapsUrlState>): GapsUrlState {
  return {
    indicator: 'xx-gdp/gdp',
    level: 'nuts3',
    measure: 'gini',
    period: '2022',
    catchUp: false,
    from: null,
    change: null,
    weighted: false,
    theme: null,
    ...overrides,
  };
}

describe('Gaps examples (wave 21, ADR-0070)', () => {
  it('sets every key of the tab, clearing the ones the example leaves out', () => {
    expect(gapsTemplateParams(CATCH_UP)).toEqual({
      gapind: 'xx-gdp/gdp',
      gaplevel: 'nuts3',
      gapmeasure: null,
      gapperiod: null,
      gapcatch: '1',
      gapfrom: null,
      gapchange: 'diff',
      // Examples are unweighted (wave 22).
      gapw: null,
    });
    expect(
      gapsTemplateParams({ ...SPREAD, measure: 'cv', period: '2017', from: '2012', change: 'pct' }),
    ).toEqual({
      gapind: 'xx-gdp/gdp_total',
      gaplevel: 'nuts3',
      gapmeasure: 'cv',
      gapperiod: '2017',
      gapcatch: null,
      // A start or a change without catching up means nothing: never set.
      gapfrom: null,
      gapchange: null,
      gapw: null,
    });
  });

  it('offers only the examples the catalog can open as they are', () => {
    const levels = ['nuts3' as const];
    const offered = (t: GapsTemplate) =>
      availableGapsTemplates([t], [GDP, CRIME], levels).map((e) => e.id);
    expect(availableGapsTemplates([CATCH_UP, SPREAD], [GDP, CRIME], levels)).toEqual([
      CATCH_UP,
      SPREAD,
    ]);
    // Not in the catalog, not ranked (ADR-0048), a level the tab does not offer or the dataset lacks.
    expect(
      offered({ ...CATCH_UP, indicator: { datasetId: 'xx-rain', indicatorId: 'rain' } }),
    ).toEqual([]);
    expect(
      offered({ ...SPREAD, indicator: { datasetId: 'xx-crime', indicatorId: 'offences' } }),
    ).toEqual([]);
    expect(offered({ ...CATCH_UP, level: 'lau' })).toEqual([]);
    expect(availableGapsTemplates([CATCH_UP], [GDP], ['nuts2'])).toEqual([]);
    // A period the dataset lacks; a start at the latest period (nothing to catch up to).
    expect(offered({ ...SPREAD, period: '2019' })).toEqual([]);
    expect(offered({ ...CATCH_UP, from: '2022' })).toEqual([]);
    expect(offered({ ...CATCH_UP, from: '2017' })).toEqual(['catch-up']);
    // A total has no difference mode and no SD; a rate has both Gini and the difference.
    expect(offered({ ...SPREAD, catchUp: true, change: 'diff' })).toEqual([]);
    expect(offered({ ...SPREAD, measure: 'sd' })).toEqual([]);
    expect(offered({ ...CATCH_UP, measure: 'gini' })).toEqual(['catch-up']);
  });

  it('knows the example the view is: its own keys as it names them, any value of the others', () => {
    const templates = [SPREAD, CATCH_UP];
    const catching = state({ catchUp: true, from: '2012', change: 'diff' });
    expect(matchingGapsTemplate(templates, catching)?.id).toBe('catch-up');
    // The start and the measure are the tab's defaults in the example: moving them keeps it.
    expect(matchingGapsTemplate(templates, { ...catching, from: '2017', measure: 'cv' })?.id).toBe(
      'catch-up',
    );
    // A key it names, changed; catching up closed; another level: not the example.
    expect(matchingGapsTemplate(templates, { ...catching, change: 'pct' })).toBeUndefined();
    expect(matchingGapsTemplate(templates, state({}))).toBeUndefined();
    expect(matchingGapsTemplate(templates, { ...catching, level: 'lau' })).toBeUndefined();
    // Weighted by population (wave 22): no example.
    expect(matchingGapsTemplate(templates, { ...catching, weighted: true })).toBeUndefined();
    expect(
      matchingGapsTemplate(templates, state({ indicator: 'xx-gdp/gdp_total', measure: 'ratio' }))
        ?.id,
    ).toBe('spread');
  });

  it('gives each card its link, theme, indicator name and level words', () => {
    const [card, other] = gapsCards(
      [CATCH_UP, SPREAD],
      (t) => GDP.indicators.find((i) => i.id === t.indicator.indicatorId),
      (l) => (l === 'nuts3' ? 'Regions' : l),
    );
    expect(card.params.gapcatch).toBe('1');
    expect([card.themeLabel, card.themeIcon !== undefined]).toEqual(['Economy and jobs', true]);
    expect([card.indicatorName, card.levelLabel]).toEqual(['GDP per inhabitant', 'Regions']);
    expect(other.themeLabel).toBe('Other');
  });

  it('keep their notes while the view is about the same indicator, with the way back', () => {
    const templates = [SPREAD, CATCH_UP];
    const catching = state({ catchUp: true, from: '2012', change: 'diff' });
    expect(shownGapsExample(templates, catching)?.activeId).toBe('catch-up');
    for (const changed of [
      { ...catching, change: 'pct' as const },
      { ...catching, level: 'lau' },
      { ...catching, weighted: true },
      state({}),
    ]) {
      expect(shownGapsExample(templates, changed)).toEqual({
        template: CATCH_UP,
        activeId: null,
        back: gapsTemplateParams(CATCH_UP),
      });
    }
    expect(shownGapsExample(templates, state({ indicator: 'xx-gdp/other' }))).toBeNull();
  });
});
