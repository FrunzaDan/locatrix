import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeographyArtifact } from '../../../interfaces/geography';
import { LinksArtifact } from '../../../interfaces/links';
import { ObservationsArtifact } from '../../../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { PeriodSpread } from '../../../shared/analytics/inequality';
import { PanelUrlReport } from '../analytics-url-state';
import { GapsUrlState } from '../gaps-url-state';
import { GapsPanelComponent } from './gaps-panel.component';

/**
 * Testland with six regions carrying the GDP per inhabitant (EUR) of six Romanian counties in 2012 and 2022 (Eurostat,
 * `ro-gdp-nuts3`), a temperature (no ratio basis), a justice count (never offered) and a population density (the links'
 * size control).
 */
const IDS = ['XX1', 'XX2', 'XX3', 'XX4', 'XX5', 'XX6'];
const GDP_2012 = [5300, 5400, 8600, 5600, 7700, 17400];
const GDP_2022 = [11600, 8800, 21800, 11500, 14900, 42800];
const GDP = 'xx-gdp/gdp_per_inhabitant';
const TEMP = 'xx-temp/temperature';
const CRIME = 'xx-crime/offences';

const DATASETS: DatasetInfo[] = [
  testDataset({
    id: 'xx-gdp',
    title: 'GDP by region',
    geoLevels: ['country', 'nuts3'],
    periods: ['2012', '2022'],
    indicators: [
      {
        id: 'gdp_per_inhabitant',
        name: 'GDP per inhabitant',
        unit: 'EUR per inhabitant',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  }),
  testDataset({
    id: 'xx-temp',
    title: 'Climate',
    geoLevels: ['nuts3'],
    periods: ['2022'],
    indicators: [
      {
        id: 'temperature',
        name: 'Mean temperature',
        unit: '°C',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
      },
    ],
  }),
  testDataset({
    id: 'xx-crime',
    title: 'Offences',
    geoLevels: ['nuts3'],
    periods: ['2022'],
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
  testDataset({
    id: 'xx-density',
    title: 'Population density',
    geoLevels: ['nuts3'],
    periods: ['2011', '2024'],
    indicators: [
      {
        id: 'density',
        name: 'Population density',
        unit: 'inhabitants per km²',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
      },
    ],
  }),
];

const LINKS: LinksArtifact = {
  schemaVersion: 4,
  generatedAt: '2026-01-01T00:00:00Z',
  levels: [
    {
      countryCode: 'XX',
      level: 'nuts3',
      indicatorsTested: 3,
      pairsTested: 3,
      pairsStrong: 0,
      controls: [
        {
          id: 'size',
          indicator: { datasetId: 'xx-density', indicatorId: 'density', period: '2024' },
        },
      ],
      links: [],
    },
  ],
};

class Testland extends FakeDataSource {
  constructor() {
    super(testCatalog(DATASETS));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...IDS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: [],
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: [string, string, string, number][] = [];
    IDS.forEach((id, i) => {
      if (datasetId === 'xx-gdp') {
        rows.push(
          ['gdp_per_inhabitant', id, '2012', GDP_2012[i]],
          ['gdp_per_inhabitant', id, '2022', GDP_2022[i]],
        );
      } else if (datasetId === 'xx-temp') {
        rows.push(['temperature', id, '2022', [-1.5, 2, 4, 6, 8, 10][i]]);
      } else if (datasetId === 'xx-crime') {
        rows.push(['offences', id, '2022', i + 1]);
      } else if (datasetId === 'xx-density') {
        rows.push(['density', id, '2011', [3, 1, 2, 6, 5, 4][i]], ['density', id, '2024', 1]);
      }
    });
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }

  override links(): Observable<LinksArtifact> {
    return of(LINKS);
  }
}

interface Internals {
  spreads: () => readonly PeriodSpread[];
  notes: () => readonly string[];
  indicatorGroups: () => readonly { items: readonly { value: string }[] }[];
  measureOptions: () => readonly { value: string }[];
  lorenz: () => readonly { places: number; total: number }[] | null;
  catchChips: () => { rho: string; n: string; partial: string; partialN: string | null } | null;
  catchNotesList: () => readonly string[];
  chips: () => readonly { key: string; value: string }[];
}

async function open(inputs: Record<string, string>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new Testland() },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
    ],
  });
  const fixture = TestBed.createComponent(GapsPanelComponent);
  const reports: PanelUrlReport<GapsUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 5; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const panel = fixture.componentInstance as unknown as Internals;
  return { fixture, panel, reports, element: fixture.nativeElement as HTMLElement };
}

describe('GapsPanelComponent (wave 20b, agent A1)', () => {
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

  it('offers ranked indicators only, never a sensitive one', async () => {
    const { panel } = await open({ gapind: GDP });
    const keys = panel.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    expect(keys).toContain(GDP);
    expect(keys).toContain(TEMP);
    expect(keys).not.toContain(CRIME);
  });

  it('measures every period: Gini, the coefficient of variation and the fifths, and draws the Lorenz curve', async () => {
    const { panel, reports, element } = await open({ gapind: GDP, gaplevel: 'nuts3' });
    const [first, last] = panel.spreads();
    expect(first.period).toBe('2012');
    expect(last.n).toBe(6);
    expect(last.gini).toBeCloseTo(0.3055, 4);
    expect(last.ratio).toBeCloseTo(42800 / 8800, 10);
    expect(panel.measureOptions().map((m) => m.value)).toEqual(['gini', 'cv', 'ratio', 'gap']);
    expect(panel.lorenz()?.at(-1)).toEqual({ places: 1, total: 1 });
    expect(panel.notes().some((n) => n.includes('highest and lowest values at each period'))).toBe(
      true,
    );
    const state = reports.at(-1)!.state;
    expect(state).toEqual({
      indicator: GDP,
      level: 'nuts3',
      measure: 'gini',
      period: '2022',
      catchUp: false,
      from: null,
      change: null,
    });
    expect(element.querySelectorAll('.gaps-table tbody tr')).toHaveLength(2);
    expect(element.querySelector('lx-source-attribution')?.textContent).toContain('Test');
  });

  it('says why an indicator without a ratio basis gets no Gini, and a bad measure falls back with a notice', async () => {
    const { panel, reports } = await open({ gapind: TEMP, gapmeasure: 'gini' });
    expect(panel.measureOptions().map((m) => m.value)).toEqual(['sd', 'gap']);
    expect(panel.lorenz()).toBeNull();
    expect(panel.notes().some((n) => n.includes('°C'))).toBe(true);
    const report = reports.at(-1)!;
    expect(report.state.measure).toBe('sd');
    expect(report.notices.some((n) => n.includes('“gini”'))).toBe(true);
    // One period only: catching up cannot open.
    expect(panel.chips().map((c) => c.key)).toEqual(['sd', 'gap']);
  });

  it('opens catching up: ρ, n and ρ with the size control of the links held fixed', async () => {
    const { panel, reports, element } = await open({
      gapind: GDP,
      gapcatch: '1',
      gapchange: 'diff',
    });
    const chips = panel.catchChips()!;
    // Ranks of the start [1, 2, 5, 3, 4, 6] against the change [3, 1, 5, 2, 4, 6]: ρ = 1 − 36 / 210 = 0.83.
    expect(chips.rho).toBe('0.83');
    expect(chips.n).toBe('6');
    expect(chips.partialN).toBe('6');
    expect(chips.partial).not.toBe('–');
    expect(panel.catchNotesList().some((n) => n.includes('regression to the mean'))).toBe(true);
    expect(panel.catchNotesList().some((n) => n.includes('2011'))).toBe(true);
    const state = reports.at(-1)!.state;
    expect(state).toMatchObject({ catchUp: true, from: '2012', change: 'diff' });
    expect(element.querySelector('#gaps-catch-heading')?.textContent).toContain(
      'Did the places behind catch up?',
    );
    expect(element.textContent).not.toMatch(/caught up\./);
  });

  it('refuses catching up for an indicator with one period and says why', async () => {
    const { reports } = await open({ gapind: TEMP, gapcatch: '1' });
    const report = reports.at(-1)!;
    expect(report.state.catchUp).toBe(false);
    expect(report.notices.some((n) => n.includes('at least two periods'))).toBe(true);
  });

  it('falls back from a sensitive indicator in the link with a notice', async () => {
    const { reports } = await open({ gapind: CRIME });
    const report = reports.at(-1)!;
    expect(report.state.indicator).not.toBe(CRIME);
    expect(report.notices.some((n) => n.includes(CRIME))).toBe(true);
  });
});
