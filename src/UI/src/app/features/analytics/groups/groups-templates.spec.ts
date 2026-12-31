import { GroupsTemplate } from '../../../core/config/country-content.constants';
import { testDataset } from '../../../testing/fake-data-source';
import {
  availableGroupsTemplates,
  groupsTemplateParams,
  matchingGroupsTemplate,
  shownGroupsExample,
} from './groups-templates';
import { parseGroups } from '../groups-url-state';

const BY_PARTY: GroupsTemplate = {
  id: 'money-by-party',
  title: 'Money and the party',
  question: 'Did parishes of one party get more?',
  indicator: { ref: { datasetId: 'xx-money', indicatorId: 'allocated' }, period: '2024' },
  level: 'lau',
  by: { ref: { datasetId: 'xx-mayor', indicatorId: 'mayor_party' }, period: '2020' },
  perInhabitant: true,
  within: true,
  lookFor: 'The boxes.',
};
const BY_REGION: GroupsTemplate = {
  ...BY_PARTY,
  id: 'money-by-region',
  by: 'region',
  perInhabitant: false,
  within: false,
};

const DATASETS = [
  testDataset({
    id: 'xx-money',
    geoLevels: ['lau'],
    periods: ['2024'],
    indicators: [
      {
        id: 'allocated',
        name: 'Money',
        unit: 'lei',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  }),
  testDataset({
    id: 'xx-mayor',
    geoLevels: ['lau'],
    periods: ['2016'],
    indicators: [
      {
        id: 'mayor_party',
        name: 'Party',
        unit: 'party',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  }),
];

describe('groups templates (wave 19, agent G)', () => {
  it('sets every key of the tab, clearing the ones the example leaves out', () => {
    expect(groupsTemplateParams(BY_PARTY)).toEqual({
      gind: 'xx-money/allocated',
      gperiod: '2024',
      glevel: 'lau',
      gby: 'xx-mayor/mayor_party',
      gbyperiod: '2020',
      gvalues: 'capita',
      gwithin: '1',
      gmatch: null,
    });
    expect(groupsTemplateParams(BY_REGION)).toEqual({
      gind: 'xx-money/allocated',
      gperiod: '2024',
      glevel: 'lau',
      gby: 'region',
      gbyperiod: null,
      gvalues: null,
      gwithin: null,
      gmatch: null,
    });
  });

  it('offers only examples the catalog can show: indicator, grouping period and level', () => {
    // The mayor's party has 2016 only here, so the 2020 example is not offered.
    expect(
      availableGroupsTemplates([BY_PARTY, BY_REGION], DATASETS, ['lau']).map((t) => t.id),
    ).toEqual(['money-by-region']);
    expect(availableGroupsTemplates([BY_REGION], DATASETS, ['nuts3'])).toEqual([]);
  });

  it('knows the example a view is, from its link', () => {
    const state = parseGroups(groupsTemplateParams(BY_PARTY) as Record<string, string>);
    expect(matchingGroupsTemplate([BY_REGION, BY_PARTY], state)?.id).toBe('money-by-party');
    expect(matchingGroupsTemplate([BY_PARTY], { ...state, within: false })).toBeUndefined();
    expect(matchingGroupsTemplate([BY_PARTY], { ...state, byPeriod: '2016' })).toBeUndefined();
  });

  it('keep their notes while the view splits the same indicator by the same grouping', () => {
    const all = [BY_PARTY, BY_REGION];
    const state = parseGroups(groupsTemplateParams(BY_REGION) as Record<string, string>);
    expect(shownGroupsExample(all, state)).toEqual({
      template: BY_REGION,
      activeId: 'money-by-region',
      back: null,
    });
    for (const changed of [
      { ...state, period: '2020' },
      { ...state, level: 'nuts3' },
      { ...state, values: 'capita' },
      { ...state, within: true },
    ]) {
      expect(shownGroupsExample(all, changed)).toEqual({
        template: BY_REGION,
        activeId: null,
        back: groupsTemplateParams(BY_REGION),
      });
    }
    // Another grouping or indicator asks something else.
    expect(shownGroupsExample(all, { ...state, by: 'size' })).toBeNull();
    expect(shownGroupsExample(all, { ...state, indicator: 'xx-money/other' })).toBeNull();
  });
});
