import { ContentExamplesArtifact, CountryContentArtifact } from '../../interfaces/content';
import {
  contentText,
  correlationTemplates,
  dashboardContent,
  featuredOf,
  gapsTemplates,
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

/** One language's file (ADR-0065): every text is Romanian, plain. */
const EXAMPLES: ContentExamplesArtifact = {
  schemaVersion: 4,
  version: '20261206-abcdef12',
  countryCode: 'XX',
  language: 'ro',
  correlations: [
    {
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
    },
    {
      id: 'three',
      title: 'Three',
      question: 'Q?',
      x: { ref: { datasetId: 'xx-a', indicatorId: 'a' }, period: '2024' },
      y: { ref: { datasetId: 'xx-b', indicatorId: 'b' }, period: '2024' },
      z: { ref: { datasetId: 'xx-c', indicatorId: 'c' }, period: '2023' },
      yFrom: '2020',
      level: 'lau',
      lookFor: 'Look',
    },
    {
      id: 'computed',
      title: 'Computed',
      question: 'Q?',
      x: {
        ref: { datasetId: 'xx-a', indicatorId: 'a' },
        period: '2024',
        combine: { op: 'share', with: { datasetId: 'xx-c', indicatorId: 'c' }, period: '2021' },
      },
      y: {
        ref: { datasetId: 'xx-b', indicatorId: 'b' },
        period: '2024',
        combine: { op: 'over', with: { datasetId: 'xx-c', indicatorId: 'c' } },
      },
      xFrom: '2020',
      level: 'lau',
      lookFor: 'Look',
    },
  ],
  groups: [
    {
      id: 'by-party',
      title: 'După partid',
      question: 'Q?',
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'indicator',
      byIndicator: { ref: { datasetId: 'xx-party', indicatorId: 'party' }, period: '2020' },
      perInhabitant: true,
      within: true,
      lookFor: 'Look',
    },
    {
      id: 'by-size',
      title: 'By size',
      question: 'Q?',
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'size',
      lookFor: 'Look',
    },
    // Malformed (the build never publishes it): left out rather than shown wrong.
    {
      id: 'by-nothing',
      title: 'By nothing',
      question: 'Q?',
      indicator: { ref: { datasetId: 'xx-money', indicatorId: 'money' }, period: '2022' },
      level: 'lau',
      by: 'indicator',
      lookFor: 'Look',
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

  it('gives the headline indicators of the dashboard to every picker in the catalog shape (ADR-0065)', () => {
    const featured = featuredOf(dashboardContent(CONTENT, 'ro'));
    expect(featured.kpis).toEqual([
      { datasetId: 'xx-people', indicatorId: 'people', label: 'Oameni', lag: 10 },
      { datasetId: 'xx-people', indicatorId: 'people', label: 'Unknown icon', lag: 1 },
    ]);
    expect(featured.rankings).toEqual([
      { datasetId: 'xx-people', indicatorId: 'people', title: 'Most', mode: 'value' },
      { datasetId: 'xx-people', indicatorId: 'people', title: 'Growth', mode: 'growth', lag: 5 },
    ]);
  });

  it('gives the correlation gallery its examples as the tabs read them', () => {
    const [same, three] = correlationTemplates(EXAMPLES);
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
    expect(three.xFrom).toBeUndefined();
    expect(three.x.combine).toBeUndefined();
  });

  it('carries a computed axis and a % change of X into the template (ADR-0092)', () => {
    const computed = correlationTemplates(EXAMPLES).find((t) => t.id === 'computed')!;
    expect(computed.xFrom).toBe('2020');
    expect(computed.x.combine).toEqual({
      op: 'share',
      with: { datasetId: 'xx-c', indicatorId: 'c' },
      period: '2021',
    });
    expect(computed.y.combine).toEqual({
      op: 'over',
      with: { datasetId: 'xx-c', indicatorId: 'c' },
    });
  });

  it('gives the Groups tab its examples, an indicator grouping as the indicator itself', () => {
    const groups = groupsTemplates(EXAMPLES);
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

  it('gives the Gaps tab its examples; a file without them has none (ADR-0070)', () => {
    expect(gapsTemplates(EXAMPLES)).toEqual([]);
    const gaps = gapsTemplates({
      ...EXAMPLES,
      gaps: [
        {
          id: 'catch-up',
          theme: 'economy',
          title: 'Recuperează?',
          question: 'Î?',
          indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
          level: 'nuts3',
          catchUp: true,
          change: 'diff',
          lookFor: 'Priviți',
          caveats: ['Atenție'],
        },
        // Malformed (the build never publishes it): a start without catching up is dropped, not shown.
        {
          id: 'spread',
          title: 'Spread',
          question: 'Q?',
          indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
          level: 'nuts3',
          measure: 'cv',
          period: '2020',
          from: '2010',
          lookFor: 'Look',
        },
      ],
    });
    expect(gaps).toEqual([
      {
        id: 'catch-up',
        theme: 'economy',
        title: 'Recuperează?',
        question: 'Î?',
        indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
        level: 'nuts3',
        catchUp: true,
        change: 'diff',
        lookFor: 'Priviți',
        caveats: ['Atenție'],
      },
      {
        id: 'spread',
        title: 'Spread',
        question: 'Q?',
        indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
        level: 'nuts3',
        measure: 'cv',
        period: '2020',
        lookFor: 'Look',
      },
    ]);
  });
});
