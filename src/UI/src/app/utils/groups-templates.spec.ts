import { GroupsTemplate } from '../constants/country-content.constants';
import { ROMANIA_GROUPS_TEMPLATES } from '../../environments/groups-templates';
import { testDataset } from '../testing/fake-data-source';
import {
  availableGroupsTemplates,
  groupsTemplateParams,
  matchingGroupsTemplate,
} from './groups-templates';
import { parseGroups } from './groups-url-state';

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
    });
    expect(groupsTemplateParams(BY_REGION)).toEqual({
      gind: 'xx-money/allocated',
      gperiod: '2024',
      glevel: 'lau',
      gby: 'region',
      gbyperiod: null,
      gvalues: null,
      gwithin: null,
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

  it("keeps Romania's examples well formed: unique ids, 4 to 6 of them, a period for a categorical grouping", () => {
    const ids = ROMANIA_GROUPS_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(ids.length).toBeLessThanOrEqual(6);
    for (const t of ROMANIA_GROUPS_TEMPLATES) {
      expect(t.title && t.question && t.lookFor).toBeTruthy();
      if (typeof t.by !== 'string') {
        expect(t.by.period).toMatch(/^\d{4}/);
      }
    }
  });
});
