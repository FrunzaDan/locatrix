import { ContentExamplesArtifact, CountryContentArtifact } from '../../interfaces/content';
import {
  contentText,
  correlationTemplates,
  dashboardContent,
  groupsTemplates,
  levelWords,
} from './country-content';

const CONTENT: CountryContentArtifact = {
  schemaVersion: 4,
  version: '20261206-abcdef12',
  countryCode: 'XX',
  levelPlurals: { nuts3: { en: 'Regions', ro: 'Regiuni' } },
  coverageLabels: { lau: { en: 'towns (local)', ro: 'orașe (locale)' } },
  kpis: [
    {
      ref: { datasetId: 'xx-people', indicatorId: 'people' },
      label: { en: 'People', ro: 'Oameni' },
      icon: 'group',
      lag: 10,
    },
    {
      ref: { datasetId: 'xx-people', indicatorId: 'people' },
      label: { en: 'Unknown icon' },
      icon: 'no_such_icon',
      lag: 1,
    },
  ],
  rankings: [
    {
      ref: { datasetId: 'xx-people', indicatorId: 'people' },
      title: { en: 'Most' },
      mode: 'value',
    },
    {
      ref: { datasetId: 'xx-people', indicatorId: 'people' },
      title: { en: 'Growth' },
      mode: 'growth',
      lag: 5,
    },
  ],
};

const EXAMPLES: ContentExamplesArtifact = {
  schemaVersion: 4,
  version: '20261206-abcdef12',
  countryCode: 'XX',
  correlations: [
    {
      id: 'same-thing',
      theme: 'two-sources',
      title: { en: 'Same thing', ro: 'Același lucru' },
      question: { en: 'Q?', ro: 'Î?' },
      x: { ref: { datasetId: 'xx-a', indicatorId: 'a' }, period: '2024' },
      y: { ref: { datasetId: 'xx-b', indicatorId: 'b' }, period: '2024' },
      line: 'identity',
      level: 'nuts3',
      lookFor: { en: 'Look', ro: 'Priviți' },
      caveats: [{ en: 'Careful', ro: 'Atenție' }],
    },
    {
      id: 'three',
      title: { en: 'Three' },
      question: { en: 'Q?' },
      x: { ref: { datasetId: 'xx-a', indicatorId: 'a' }, period: '2024' },
      y: { ref: { datasetId: 'xx-b', indicatorId: 'b' }, period: '2024' },
      z: { ref: { datasetId: 'xx-c', indicatorId: 'c' }, period: '2023' },
      yFrom: '2020',
      level: 'lau',
      lookFor: { en: 'Look' },
    },
  ],
  groups: [
    {
      id: 'by-party',
      title: { en: 'By party', ro: 'După partid' },
      question: { en: 'Q?' },
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'indicator',
      byIndicator: { ref: { datasetId: 'xx-party', indicatorId: 'party' }, period: '2020' },
      perInhabitant: true,
      within: true,
      lookFor: { en: 'Look' },
    },
    {
      id: 'by-size',
      title: { en: 'By size' },
      question: { en: 'Q?' },
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'size',
      lookFor: { en: 'Look' },
    },
    // Malformed (the build never publishes it): left out rather than shown wrong.
    {
      id: 'by-nothing',
      title: { en: 'By nothing' },
      question: { en: 'Q?' },
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'indicator',
      lookFor: { en: 'Look' },
    },
  ],
};

describe('country content (ADR-0063)', () => {
  it('shows a text in the build language, English where it has none', () => {
    expect(contentText({ en: 'Counties', ro: 'Județe' }, 'ro')).toBe('Județe');
    expect(contentText({ en: 'Counties' }, 'ro')).toBe('Counties');
    expect(contentText({ en: 'Counties', ro: 'Județe' }, 'en')).toBe('Counties');
  });

  it('words the levels in one language', () => {
    expect(levelWords(CONTENT.levelPlurals, 'ro')).toEqual({ nuts3: 'Regiuni' });
    expect(levelWords(undefined, 'ro')).toEqual({});
  });

  it('gives the dashboard its tiles, rankings and coverage words, an unknown icon as a chart', () => {
    const dashboard = dashboardContent(CONTENT, 'ro');
    expect(dashboard.kpis.map((k) => [k.label, k.icon, k.lag])).toEqual([
      ['Oameni', 'group', 10],
      ['Unknown icon', 'show_chart', 1],
    ]);
    expect(dashboard.rankings).toEqual([
      { ref: { datasetId: 'xx-people', indicatorId: 'people' }, title: 'Most', mode: 'value' },
      {
        ref: { datasetId: 'xx-people', indicatorId: 'people' },
        title: 'Growth',
        mode: 'growth',
        lag: 5,
      },
    ]);
    expect(dashboard.coverageLabels).toEqual({ lau: 'orașe (locale)' });
    expect(dashboardContent({ ...CONTENT, coverageLabels: undefined }, 'en').coverageLabels).toBe(
      undefined,
    );
  });

  it('gives the correlation gallery its examples as the tabs read them', () => {
    const [same, three] = correlationTemplates(EXAMPLES, 'ro');
    expect(same).toEqual({
      id: 'same-thing',
      theme: 'two-sources',
      title: 'Același lucru',
      question: 'Î?',
      x: { ref: { datasetId: 'xx-a', indicatorId: 'a' }, period: '2024' },
      y: { ref: { datasetId: 'xx-b', indicatorId: 'b' }, period: '2024' },
      line: 'identity',
      level: 'nuts3',
      lookFor: 'Priviți',
      caveats: ['Atenție'],
    });
    expect(three.theme).toBeUndefined();
    expect(three.z?.period).toBe('2023');
    expect(three.yFrom).toBe('2020');
    expect(three.caveats).toBeUndefined();
  });

  it('gives the Groups tab its examples, an indicator grouping as the indicator itself', () => {
    const groups = groupsTemplates(EXAMPLES, 'ro');
    expect(groups.map((g) => g.id)).toEqual(['by-party', 'by-size']);
    expect(groups[0].title).toBe('După partid');
    expect(groups[0].by).toEqual({
      ref: { datasetId: 'xx-party', indicatorId: 'party' },
      period: '2020',
    });
    expect([groups[0].perInhabitant, groups[0].within]).toEqual([true, true]);
    expect(groups[1].by).toBe('size');
    expect(groups[1].perInhabitant).toBeUndefined();
  });
});
