import { StripRow } from '../../../shared/charts/strip-chart/strip-chart.component';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { GroupsTemplate } from '../../../core/config/country-content.constants';
import { Catalog, DatasetInfo } from '../../../interfaces/catalog';
import { GeographyArtifact } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { ColorTheme, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { PanelUrlReport } from '../analytics-url-state';
import { GroupsUrlState } from '../groups-url-state';
import {
  FakeDataSource,
  publishedExamples,
  TEST_CONFIG,
  testCatalog,
  testDataset,
  withContent,
} from '../../../testing/fake-data-source';
import { GroupRow } from './groups-grouping';
import { GroupsPanelComponent } from './groups-panel.component';

/**
 * Testland with 14 parishes (`lau`) in two regions: 3 urban, 11 rural; a programme's money, a population, a mayor's
 * party (categorical, civic) and a justice count, so every grouping and the forbidden pair can be checked.
 */
const PLACES = Array.from({ length: 14 }, (_, i) => i + 1);
const MONEY = 'xx-money/allocated';
const PARTY = 'xx-mayor/mayor_party';
const CRIME = 'xx-crime/offences';

const DATASETS: DatasetInfo[] = [
  testDataset({
    id: 'xx-money',
    title: 'Programme money',
    geoLevels: ['country', 'nuts3', 'lau'],
    periods: ['2024'],
    indicators: [
      {
        id: 'allocated',
        name: 'Money allocated',
        unit: 'lei',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
        moneyBasis: 'allocated',
      },
    ],
  }),
  testDataset({
    id: 'xx-pop',
    title: 'Population by parish',
    geoLevels: ['country', 'nuts3', 'lau'],
    periods: ['2023', '2024'],
    indicators: [
      {
        id: 'population',
        name: 'Population',
        unit: 'persons',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
        concept: 'population.domicile',
      },
    ],
  }),
  testDataset({
    id: 'xx-mayor',
    title: 'Mayors',
    geoLevels: ['lau'],
    periods: ['2016', '2020'],
    indicators: [
      {
        id: 'mayor_party',
        name: 'Party of the elected mayor',
        unit: 'party',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
        sensitivity: 'civic',
        categories: [
          { code: 1, label: 'Blue party', color: '#1f5fbf' },
          { code: 2, label: 'Teal party' },
          { code: 3, label: 'Tiny party' },
        ],
      },
    ],
  }),
  testDataset({
    id: 'xx-crime',
    title: 'Offences',
    geoLevels: ['lau'],
    periods: ['2024'],
    indicators: [
      {
        id: 'offences',
        name: 'Offences recorded',
        unit: 'offences',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
        sensitivity: 'justice',
      },
    ],
  }),
];

function catalog(): Catalog {
  const base = testCatalog(DATASETS);
  const country = base.countries[0];
  return {
    ...base,
    countries: [
      {
        ...country,
        levels: [...country.levels, { id: 'lau', name: 'Parish', hasBoundaries: true }],
        boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
      },
    ],
  };
}

class Testland extends FakeDataSource {
  constructor() {
    super(catalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX' },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX' },
        ...PLACES.map((i) => ({
          id: `XX_${i}`,
          countryCode,
          // Parishes 1 and 9 share a name, one in each county.
          name: i === 1 || i === 9 ? 'Oak' : `Parish ${i}`,
          level: 'lau' as const,
          parentId: i <= 8 ? 'XX1' : 'XX2',
          urban: i <= 3,
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: [string, string, string, number][] = [];
    for (const i of PLACES) {
      const id = `XX_${i}`;
      if (datasetId === 'xx-money') {
        rows.push(['allocated', id, '2024', 1000 * i]);
      } else if (datasetId === 'xx-pop') {
        rows.push(
          ['population', id, '2023', 100 * (20 - i)],
          ['population', id, '2024', 100 * (20 - i)],
        );
      } else if (datasetId === 'xx-mayor') {
        // Seven Blue, five Teal, one Tiny (folded into Other), one without a mayor's party.
        const code = i <= 7 ? 1 : i <= 12 ? 2 : i === 13 ? 3 : null;
        if (code !== null) {
          rows.push(['mayor_party', id, '2020', code], ['mayor_party', id, '2016', 1]);
        }
      } else if (datasetId === 'xx-crime') {
        rows.push(['offences', id, '2024', i]);
      }
    }
    if (datasetId === 'xx-pop') {
      rows.push(['population', 'XX', '2024', 20000]);
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}

const TEMPLATES: GroupsTemplate[] = [
  {
    id: 'money-by-party',
    title: 'Does money follow the party?',
    question: 'Did parishes of one party get more?',
    indicator: { ref: { datasetId: 'xx-money', indicatorId: 'allocated' }, period: '2024' },
    level: 'lau',
    by: { ref: { datasetId: 'xx-mayor', indicatorId: 'mayor_party' }, period: '2020' },
    perInhabitant: true,
    within: true,
    lookFor: 'The overlap of the boxes.',
  },
  {
    id: 'unpublished',
    title: 'Rain by region',
    question: 'Does it rain more in the north?',
    indicator: { ref: { datasetId: 'xx-rain', indicatorId: 'rain' }, period: '2024' },
    level: 'lau',
    by: 'region',
    lookFor: 'Nothing.',
  },
];

interface Internals {
  rows: () => readonly GroupRow[];
  notes: () => readonly string[];
  match: () => {
    rows: { label: string; n: number; median: number | null }[];
    result: { places: ReadonlyMap<string, { difference: number | null }> };
  } | null;
  within: () => { columns: string[]; rows: { label: string; cells: { n: number }[] }[] } | null;
  examples: () => readonly GroupsTemplate[];
  activeTemplate: () => GroupsTemplate | undefined;
  groupingChoices: () => { value: string }[];
  axis: () => { label: string };
}

async function open(inputs: Record<string, string>, theme: ColorTheme = 'light') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      {
        provide: LocatrixDataSource,
        useValue: withContent(new Testland(), {}, publishedExamples({ groups: TEMPLATES })),
      },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      { provide: COLOR_THEME, useValue: signal(theme) },
    ],
  });
  const fixture = TestBed.createComponent(GroupsPanelComponent);
  const reports: PanelUrlReport<GroupsUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const panel = fixture.componentInstance as unknown as Internals;
  const last = reports.at(-1)!;
  return { fixture, panel, last, element: fixture.nativeElement as HTMLElement };
}

describe('GroupsPanelComponent (wave 19, agent G)', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('draws the swatches in the colours of the theme, as the chart', async () => {
    const { element, panel } = await open({ gind: MONEY, glevel: 'lau', gby: 'urban' }, 'dark');
    const swatches = [...element.querySelectorAll<HTMLElement>('.groups-table .swatch')];
    const css = (color: string) => {
      const probe = document.createElement('span');
      probe.style.background = color;
      return probe.style.background;
    };
    const colors = panel.rows().map((r) => r.color);
    expect(swatches.map((s) => s.style.background)).toEqual(
      colors.map((c) => css(themedColor(c, 'dark'))),
    );
    expect(colors.some((c) => themedColor(c, 'dark') !== c)).toBe(true);
  });

  it('offers a PNG of the strip chart whose footer carries the title, the notes, the credits and the disclaimer', async () => {
    const { element, panel } = await open({ gind: MONEY, glevel: 'lau', gby: 'size' });
    const button = element.querySelector('lx-image-export');
    expect(button).not.toBeNull();
    const footer = (
      panel as unknown as { imageFooter: () => Record<string, unknown> | null }
    ).imageFooter();
    expect(footer?.['title']).toContain('Money allocated');
    expect(footer?.['title']).toContain('by ');
    expect((footer?.['caveats'] as string[]).join(' ')).toContain('not a person');
    expect((footer?.['attributions'] as string[]).length).toBeGreaterThan(0);
    expect(footer?.['disclaimer']).toBeTruthy();
    expect(footer?.['computed']).toBe(false);
  });

  it("splits money per inhabitant by the mayor's party, largest group first, small parties folded into Other", async () => {
    const { panel, last, element } = await open({
      gind: MONEY,
      glevel: 'lau',
      gby: PARTY,
      gvalues: 'capita',
      gwithin: '1',
    });
    expect(last.state).toEqual({
      indicator: MONEY,
      period: '2024',
      level: 'lau',
      by: PARTY,
      // The latest grouping period in or before the value's year.
      byPeriod: '2020',
      values: 'capita',
      within: true,
      match: false,
    });
    expect(last.notices).toEqual([]);
    const rows = panel.rows();
    expect(rows.map((r) => [r.label, r.stats.n])).toEqual([
      ['Blue party', 7],
      ['Teal party', 5],
      ['Other', 1],
    ]);
    // A party's own colour; one without takes a slot beside the own colours (never red or green); Other is grey.
    expect(rows.map((r) => r.color)).toEqual(['#1f5fbf', '#f47230', '#5c5c5c']);
    expect(rows[0].overlap).toBe('same');
    expect(panel.axis().label).toContain('(computed)');
    const notes = panel.notes().join('\n');
    expect(notes).toContain('not a person');
    expect(notes).toContain('shown together as “Other”: 1 (1 parish)');
    expect(notes).toContain('no value of Party of the elected mayor for 2020');
    expect(notes).toContain('A programme');
    expect(notes).toContain('Computed by the app');
    const within = panel.within();
    expect(within?.columns.length).toBe(5);
    expect(within?.rows.map((r) => r.cells.reduce((s, c) => s + c.n, 0))).toEqual([7, 5, 1]);
    expect(element.querySelector('lx-strip-chart')).not.toBeNull();
    expect(element.querySelectorAll('.groups-table tbody tr').length).toBe(3);
    expect(element.textContent).toContain('Within the same size band');
    // The view is the example's: its question is shown.
    expect(panel.activeTemplate()?.id).toBe('money-by-party');
    expect(panel.examples().map((t) => t.id)).toEqual(['money-by-party']);
    expect(element.querySelector('lx-source-attribution')).not.toBeNull();
  });

  it('lists every example with their count, open at first, and closes on a choice', async () => {
    const { fixture, element, panel } = await open({ gind: MONEY, glevel: 'lau', gby: 'region' });
    document.body.append(element);
    const details = element.querySelector<HTMLDetailsElement>('details.examples')!;
    // The list drawn open tells it with a toggle event of its own, a task later.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(details.open).toBe(true);
    expect(details.querySelector('h3')?.textContent?.trim()).toBe('Examples');
    const count = String(panel.examples().length);
    expect(details.querySelector('.summary-count')?.textContent).toBe(count);
    expect(String(details.querySelectorAll('button.example').length)).toBe(count);

    details.querySelector<HTMLElement>('button.example')!.click();
    await fixture.whenStable();
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(details.querySelector('summary'));

    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await fixture.whenStable();
    expect(String(details.querySelectorAll('button.example').length)).toBe(count);
  });

  it('groups places by the larger place they are in and says how each box sits against the largest', async () => {
    const { panel, last } = await open({ gind: MONEY, glevel: 'lau', gby: 'region' });
    expect(last.state.by).toBe('region');
    expect(last.state.byPeriod).toBeNull();
    const rows = panel.rows();
    expect(rows.map((r) => [r.label, r.stats.n])).toEqual([
      ['North', 8],
      ['South', 6],
    ]);
    // North: 1,000–8,000 lei (box 2,750–6,250); South: 9,000–14,000 (box 10,250–12,750).
    expect(rows.map((r) => r.overlap)).toEqual(['same', 'above']);
    expect(rows[1].stats.median).toBe(11500);
  });

  it('groups by urban or rural', async () => {
    const { panel } = await open({ gind: MONEY, glevel: 'lau', gby: 'urban' });
    expect(panel.rows().map((r) => [r.label, r.stats.n])).toEqual([
      ['Rural', 11],
      ['Urban', 3],
    ]);
  });

  it('splits places into population fifths, smallest first, and turns off the within comparison there', async () => {
    const { panel, last } = await open({ gind: MONEY, glevel: 'lau', gby: 'size', gwithin: '1' });
    expect(last.state.within).toBe(false);
    expect(last.notices).toEqual([
      'The comparison within the same size band is not shown. The groups are size bands already.',
    ]);
    const rows = panel.rows();
    expect(rows.length).toBe(5);
    expect(rows.map((r) => r.stats.n)).toEqual([3, 3, 3, 3, 2]);
    // Population 100 × (20 − i): the smallest band holds parishes 14, 13 and 12.
    expect(rows[0].label).toBe('600–800');
    expect(panel.notes().join('\n')).toContain(
      'Size bands: fifths of the places shown by Population',
    );
  });

  it('never offers a civic grouping for a justice indicator (ADR-0048) and says so', async () => {
    const { panel, last } = await open({
      gind: CRIME,
      glevel: 'lau',
      gby: PARTY,
      gbyperiod: '2020',
    });
    expect(panel.groupingChoices().map((c) => c.value)).not.toContain(PARTY);
    expect(last.state.by).toBe('region');
    expect(last.state.byPeriod).toBeNull();
    expect(last.notices.join(' ')).toContain(`“${PARTY}” is not an available grouping`);
  });

  it('falls back with a notice for an unknown indicator, period, grouping period and a population per inhabitant', async () => {
    const one = await open({ gind: 'nope/x', glevel: 'lau', gby: 'region' });
    expect(one.last.notices[0]).toContain('“nope/x” is not an available indicator');
    TestBed.resetTestingModule();
    const two = await open({
      gind: MONEY,
      gperiod: '1999',
      glevel: 'lau',
      gby: PARTY,
      gbyperiod: '2001',
    });
    expect(two.last.state.period).toBe('2024');
    expect(two.last.state.byPeriod).toBe('2020');
    expect(two.last.notices).toEqual([
      'Money allocated has no parish values for “1999”; showing 2024 instead.',
      '“2001” is not an available period of the grouping; showing 2020 instead.',
    ]);
    TestBed.resetTestingModule();
    const three = await open({
      gind: 'xx-pop/population',
      glevel: 'lau',
      gby: 'region',
      gvalues: 'capita',
    });
    expect(three.last.state.values).toBeNull();
    expect(three.last.notices[0]).toContain('Values per inhabitant cannot be shown.');
  });

  it('compares each place with similar places nearby, and says what it is made of', async () => {
    const { panel, last, element } = await open({
      gind: MONEY,
      glevel: 'lau',
      gby: PARTY,
      gmatch: '1',
    });
    expect(last.state.match).toBe(true);
    expect(last.notices).toEqual([]);
    const match = panel.match();
    expect(match?.rows.map((r) => r.label)).toEqual(panel.rows().map((r) => r.label));
    // A place with a difference has at least 3 similar places in other groups; the rest are counted, never spread.
    const withDifference = [...(match?.result.places.values() ?? [])].filter(
      (p) => p.difference !== null,
    ).length;
    expect(match?.rows.reduce((s, r) => s + r.n, 0)).toBe(withDifference);
    expect(element.textContent).toContain('Compared with similar places nearby');
    expect(element.querySelectorAll('.match-table tbody tr').length).toBe(panel.rows().length);
    expect(panel.notes().join('\n')).toContain('not the people in them');
  });

  it('tells two places of the same name apart, in the chart and in "Every place"', async () => {
    const { element, fixture, panel } = await open({ gind: MONEY, glevel: 'lau', gby: PARTY });
    const rows = (panel as unknown as { stripRows(): readonly StripRow[] }).stripRows();
    const names = rows.flatMap((r) => r.points.map((p) => p.name));
    expect(names).toEqual(expect.arrayContaining(['Oak, North', 'Oak, South', 'Parish 2']));
    const details = element.querySelector<HTMLDetailsElement>('details.places')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await fixture.whenStable();
    fixture.detectChanges();
    const links = [...details.querySelectorAll('a')].map((a) => a.textContent?.trim());
    expect(links).toEqual(expect.arrayContaining(['Oak, North', 'Oak, South', 'Parish 2']));
    expect(links).not.toContain('Oak');
  });

  it('says how the groups are ordered: size bands by population, the others by their places', async () => {
    const size = await open({ gind: MONEY, glevel: 'lau', gby: 'size' });
    expect(size.panel.notes().join(' ')).toContain('Size bands are listed by population');
    expect(size.panel.notes().join(' ')).not.toContain('largest first');
    TestBed.resetTestingModule();
    const party = await open({ gind: MONEY, glevel: 'lau', gby: PARTY });
    expect(party.panel.notes().join(' ')).toContain('by their number of places, largest first');
    expect(party.panel.notes().join(' ')).not.toContain('Size bands are listed');
  });

  it('turns the similar-places comparison off where the groups are the sizes or the regions already', async () => {
    const size = await open({ gind: MONEY, glevel: 'lau', gby: 'size', gmatch: '1' });
    expect(size.last.state.match).toBe(false);
    expect(size.last.notices).toEqual([
      'The comparison with similar places nearby is not shown. The groups are size bands already.',
    ]);
    TestBed.resetTestingModule();
    const region = await open({ gind: MONEY, glevel: 'lau', gby: 'region', gmatch: '1' });
    expect(region.last.state.match).toBe(false);
    expect(region.panel.match()).toBeNull();
  });
});
