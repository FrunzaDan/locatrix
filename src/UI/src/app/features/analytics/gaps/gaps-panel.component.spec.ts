import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { delay, map, Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeographyArtifact } from '../../../interfaces/geography';
import { LinksArtifact } from '../../../interfaces/links';
import {
  ObservationPart,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../../interfaces/observations';
import { GapsExample } from '../../../interfaces/content';
import {
  FakeDataSource,
  TEST_CONFIG,
  TEST_EXAMPLES,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import {
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
} from '../../../interfaces/gaps-series';
import { PeriodSpread, summarise } from '../../../shared/analytics/inequality';
import { periodWeighting } from './gaps-weights';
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
/** Made-up populations for the weighting (wave 22): Region 6 has none in 2012. */
const POP = [100, 200, 300, 100, 100, 200];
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

/** The population the weighting reads (wave 22): found by its concept, never by its id. */
const POPULATION: DatasetInfo = testDataset({
  id: 'xx-pop',
  title: 'Population by region',
  geoLevels: ['nuts3'],
  periods: ['2012', '2022'],
  sourceIds: ['src'],
  indicators: [
    {
      id: 'population',
      name: 'Population',
      unit: 'persons',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
      concept: 'population.resident',
    },
  ],
});

const LINKS: LinksArtifact = {
  schemaVersion: 5,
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
  constructor(withPopulation = false) {
    super(testCatalog(withPopulation ? [...DATASETS, POPULATION] : DATASETS));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...IDS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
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
      } else if (datasetId === 'xx-pop') {
        rows.push(['population', id, '2022', POP[i]]);
        if (i < 5) {
          rows.push(['population', id, '2012', POP[i]]);
        }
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

/**
 * Testland whose density is published per year (ADR-0009, as `ro-population-density` is: 16 yearly files of 161 kB):
 * it logs every density year fetched and every whole-dataset read.
 */
class PerYearDensity extends Testland {
  readonly densityYears: string[] = [];
  readonly wholeReads: string[] = [];

  override observationsFile(
    datasetId: string,
  ): Observable<ObservationsArtifact | ObservationsManifest> {
    if (datasetId !== 'xx-density') {
      return super.observationsFile(datasetId);
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      parts: ['2011', '2024'].map((year) => ({
        year,
        path: `datasets/xx-density/years/${year}.json`,
        observationCount: IDS.length,
        hash: year,
      })),
      coverage: { density: { nuts3: ['2011', '2024'] } },
      earlier: {},
    });
  }

  override observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    this.densityYears.push(part.year);
    return super.observations(manifest.datasetId).pipe(
      map((all) => ({
        datasetId: manifest.datasetId,
        year: part.year,
        columns: all.columns,
        rows: all.rows.filter((r) => r[2] === part.year),
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.wholeReads.push(datasetId);
    return super.observations(datasetId);
  }
}

/**
 * Testland whose GDP is published per year (2012, 2022), with or without the pipeline's Gaps series file (wave F3): it
 * logs every GDP year fetched and every whole-dataset read. `seriesVersion` is the dataset version the file says it was
 * computed from; `scale` multiplies the file's means so a test can tell the file's numbers from the browser's.
 * `weighting`: the population is in the catalog, published per year (each year fetched logged), and the file holds the
 * weighted measures by it ('file'), by another version of it ('stale') or none ('none').
 */
class PerYearGdp extends Testland {
  readonly gdpYears: string[] = [];
  readonly popYears: string[] = [];
  readonly wholeReads: string[] = [];
  readonly seriesReads: string[] = [];

  constructor(
    private readonly series: 'file' | 'none' | 'failed' = 'file',
    private readonly seriesVersion = '20260101-abcdef12',
    private readonly scale = 1,
    private readonly weighting: 'file' | 'stale' | 'none' | null = null,
  ) {
    super(weighting !== null);
  }

  override observationsFile(
    datasetId: string,
  ): Observable<ObservationsArtifact | ObservationsManifest> {
    const indicator = { 'xx-gdp': 'gdp_per_inhabitant', 'xx-pop': 'population' }[datasetId];
    if (!indicator || (datasetId === 'xx-pop' && this.weighting === null)) {
      return super.observationsFile(datasetId);
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      parts: ['2012', '2022'].map((year) => ({
        year,
        path: `datasets/${datasetId}/years/${year}.json`,
        // Region 6 has no population in 2012.
        observationCount: datasetId === 'xx-pop' && year === '2012' ? IDS.length - 1 : IDS.length,
        hash: year,
      })),
      coverage: { [indicator]: { nuts3: ['2012', '2022'] } },
      earlier: {},
    });
  }

  override observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    (manifest.datasetId === 'xx-pop' ? this.popYears : this.gdpYears).push(part.year);
    return super.observations(manifest.datasetId).pipe(
      map((all) => ({
        datasetId: manifest.datasetId,
        year: part.year,
        columns: all.columns,
        rows: all.rows.filter((r) => r[2] === part.year),
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.wholeReads.push(datasetId);
    return super.observations(datasetId);
  }

  private get file(): GapsSeriesFile {
    return {
      datasetId: 'xx-gdp',
      datasetVersion: this.seriesVersion,
      level: 'nuts3',
      path: 'gaps/XX/nuts3/xx-gdp.json',
      hash: 'abcd1234',
      indicators: 1,
    };
  }

  override gapsSeriesIndex(countryCode: string): Observable<GapsSeriesIndex> {
    if (this.series === 'none') {
      return throwError(() => new Error('404'));
    }
    return of({
      schemaVersion: 5,
      generatedAt: '2026-12-14T00:00:00Z',
      countryCode,
      minPlaces: 5,
      files: [this.file],
    });
  }

  override gapsSeries(file: GapsSeriesFile): Observable<GapsSeriesArtifact> {
    this.seriesReads.push(file.path);
    if (this.series === 'failed') {
      return throwError(() => new Error('500'));
    }
    const periods = [
      ['2012', GDP_2012],
      ['2022', GDP_2022],
    ] as const;
    const weighted = this.weighting === 'file' || this.weighting === 'stale';
    return of({
      schemaVersion: 5,
      countryCode: 'XX',
      level: 'nuts3',
      datasetId: 'xx-gdp',
      datasetVersion: file.datasetVersion,
      populations: weighted
        ? [
            {
              datasetId: 'xx-pop',
              datasetVersion: this.weighting === 'stale' ? '20251231-00000000' : POPULATION.version,
              indicatorId: 'population',
            },
          ]
        : undefined,
      indicators: [
        {
          indicatorId: 'gdp_per_inhabitant',
          withoutWeight: weighted ? 1 : undefined,
          periods: periods.map(([period, values]) => {
            const byPlace = new Map(IDS.map((id, i) => [id, values[i]]));
            const s = summarise(period, byPlace);
            // Region 6 has no population in 2012, as the catalog's population.
            const weights = new Map(
              IDS.filter((_, i) => period === '2022' || i < 5).map((id) => [
                id,
                POP[IDS.indexOf(id)],
              ]),
            );
            const w = periodWeighting(period, byPlace, weights, 'rate');
            return {
              ...s,
              mean: s.mean! * this.scale,
              weighted: weighted
                ? {
                    population: 0,
                    populationPeriod: period,
                    n: w.n,
                    withoutWeight: w.withoutWeight,
                    mean: w.mean! * this.scale,
                    cv: w.cv!,
                    gini: w.gini!,
                  }
                : undefined,
            };
          }),
        },
      ],
    });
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

/** Two published Gaps examples (wave 21, ADR-0070): one opens catching up; one names an indicator not in the catalog. */
const GAPS_EXAMPLES: GapsExample[] = [
  {
    id: 'gdp-catch-up',
    theme: 'economy',
    title: 'Are the poorer regions catching up?',
    question: 'Did the regions behind gain more?',
    indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp_per_inhabitant' },
    level: 'nuts3',
    catchUp: true,
    change: 'diff',
    lookFor: 'Whether the dots slope down.',
    caveats: ['GDP is counted where it is produced.'],
  },
  {
    id: 'rain',
    title: 'Rain',
    question: 'Is rain more even?',
    indicator: { datasetId: 'xx-rain', indicatorId: 'rain' },
    level: 'nuts3',
    lookFor: 'Nothing.',
  },
];

async function open(
  inputs: Record<string, string>,
  gaps?: readonly GapsExample[],
  withPopulation = false,
  source: Testland = new Testland(withPopulation),
) {
  if (gaps) {
    source.examplesValue = { ...TEST_EXAMPLES, gaps };
  }
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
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
      weighted: false,
      theme: null,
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

  it('does not say the level has no size control while the links load', async () => {
    const source = new Testland();
    source.links = () => of(LINKS).pipe(delay(30));
    const { panel, fixture } = await open(
      { gapind: GDP, gapchange: 'diff' },
      undefined,
      false,
      source,
    );
    fixture.componentRef.setInput('gapcatch', '1');
    fixture.detectChanges();
    expect(panel.catchChips()).toMatchObject({ n: '6', partial: '…' });
    await fixture.whenStable();
    expect(panel.catchChips()!.partialN).toBe('6');
  });

  it('catching up reads only the start year of a size control published per year, never the whole file', async () => {
    const source = new PerYearDensity();
    const { panel } = await open(
      { gapind: GDP, gapcatch: '1', gapchange: 'diff' },
      undefined,
      false,
      source,
    );
    expect(panel.catchChips()!.partialN).toBe('6');
    // From 2012: the control's latest year at or before the start is 2011; 2024 is never fetched.
    expect(source.densityYears).toEqual(['2011']);
    expect(source.wholeReads).not.toContain('xx-density');
  });

  describe('Measures over time from the Gaps series file (wave F3)', () => {
    it('draws every period from the file and loads only the shown year', async () => {
      const source = new PerYearGdp('file', '20260101-abcdef12', 2);
      const { panel } = await open({ gapind: GDP, gaplevel: 'nuts3' }, undefined, false, source);
      const [first, last] = panel.spreads();
      expect([first.period, last.period]).toEqual(['2012', '2022']);
      // The file's numbers (its means doubled here), not the browser's own.
      expect(last.mean).toBeCloseTo((2 * GDP_2022.reduce((a, b) => a + b, 0)) / 6, 6);
      expect(last.gini).toBeCloseTo(0.3055, 4);
      expect(last.ratio).toBeCloseTo(42800 / 8800, 10);
      expect(panel.lorenz()?.at(-1)).toEqual({ places: 1, total: 1 });
      expect(source.seriesReads).toEqual(['gaps/XX/nuts3/xx-gdp.json']);
      expect(source.gdpYears).toEqual(['2022']);
      expect(source.wholeReads).not.toContain('xx-gdp');
    });

    it('loads the start year too once catching up is open', async () => {
      const source = new PerYearGdp();
      const { panel } = await open(
        { gapind: GDP, gaplevel: 'nuts3', gapcatch: '1', gapchange: 'diff' },
        undefined,
        false,
        source,
      );
      expect(panel.catchChips()!.n).toBe('6');
      expect([...source.gdpYears].sort()).toEqual(['2012', '2022']);
    });

    it('says the values are loading, not that they are missing, when another period is asked for', async () => {
      const source = new PerYearGdp();
      const part = source.observationPart.bind(source);
      source.observationPart = (...args) => part(...args).pipe(delay(30));
      const { panel, element, fixture } = await open(
        { gapind: GDP, gaplevel: 'nuts3', gapchange: 'diff' },
        undefined,
        false,
        source,
      );
      expect(panel.lorenz()).not.toBeNull();
      fixture.componentRef.setInput('gapperiod', '2012');
      fixture.componentRef.setInput('gapcatch', '1');
      fixture.detectChanges();
      expect(element.querySelector('.lorenz')?.textContent).toContain('Loading the values…');
      expect(element.textContent).not.toContain('No Lorenz curve');
      expect(element.querySelector('#gaps-catch-body')?.textContent).toContain(
        'Loading the values…',
      );
      expect(panel.catchChips()).toBeNull();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(panel.lorenz()).not.toBeNull();
      expect(panel.catchChips()!.n).toBe('6');
      expect(element.textContent).not.toContain('Loading the values…');
    });

    it('falls back quietly to every year without a file, with a failed one or one of another version', async () => {
      for (const source of [
        new PerYearGdp('none'),
        new PerYearGdp('failed'),
        new PerYearGdp('file', '20251231-00000000', 2),
      ]) {
        TestBed.resetTestingModule();
        const { panel, reports } = await open(
          { gapind: GDP, gaplevel: 'nuts3' },
          undefined,
          false,
          source,
        );
        const last = panel.spreads().at(-1)!;
        expect(last.mean).toBeCloseTo(GDP_2022.reduce((a, b) => a + b, 0) / 6, 6);
        expect(last.gini).toBeCloseTo(0.3055, 4);
        expect([...source.gdpYears].sort()).toEqual(['2012', '2022']);
        expect(reports.at(-1)!.notices).toEqual([]);
      }
    });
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

  it('offers no examples where the examples file has no gaps member (ADR-0070: absent is none)', async () => {
    const { element } = await open({ gapind: GDP });
    expect(element.querySelector('lx-gaps-gallery')).toBeNull();
    expect(element.querySelector('.look-for')).toBeNull();
  });

  it('shows the examples the catalog can open; closed catching up is not the example yet', async () => {
    const { element } = await open({ gapind: GDP, gaplevel: 'nuts3' }, GAPS_EXAMPLES);
    const cards = element.querySelectorAll<HTMLAnchorElement>('lx-gaps-gallery a.example');
    expect([...cards].map((c) => c.dataset['example'])).toEqual(['gdp-catch-up']);
    expect(cards[0].textContent).toContain('GDP per inhabitant');
    // Catching up is closed: about the example's indicator, not the example as written.
    expect(element.querySelector('.look-for .changed a')?.getAttribute('href')).toContain(
      'gapcatch=1',
    );
    expect(element.querySelector('[aria-current]')).toBeNull();
  });

  it('keeps the gallery theme of the link while an example has it', async () => {
    const kept = await open({ gapind: GDP, gaplevel: 'nuts3', gtheme: 'economy' }, GAPS_EXAMPLES);
    expect(kept.reports.at(-1)?.state.theme).toBe('economy');
    expect(kept.reports.at(-1)?.notices).toEqual([]);
  });

  it('keeps the gallery theme of the link while the examples are still loading', async () => {
    const source = new Testland(false);
    const examples = source.contentExamples.bind(source);
    source.contentExamples = (...args) => examples(...args).pipe(delay(50));
    const late = await open(
      { gapind: GDP, gaplevel: 'nuts3', gtheme: 'economy' },
      GAPS_EXAMPLES,
      false,
      source,
    );
    expect(new Set(late.reports.map((r) => r.state.theme))).toEqual(new Set(['economy']));
  });

  it('ignores a gallery theme no example has', async () => {
    const unknown = await open(
      { gapind: GDP, gaplevel: 'nuts3', gtheme: 'no-such' },
      GAPS_EXAMPLES,
    );
    expect(unknown.reports.at(-1)?.state.theme).toBeNull();
    expect(unknown.element.querySelectorAll('lx-gaps-gallery a.example')).toHaveLength(1);
  });

  it('shows what to look for when a shared link is an example', async () => {
    const shared = await open(
      { gapind: GDP, gaplevel: 'nuts3', gapcatch: '1', gapchange: 'diff' },
      GAPS_EXAMPLES,
    );
    const box = shared.element.querySelector('.look-for');
    expect(box?.textContent).toContain('Are the poorer regions catching up?');
    expect(box?.textContent).toContain('Whether the dots slope down.');
    expect(box?.querySelector('.template-caveats')?.textContent).toContain('where it is produced');
    expect(
      shared.element.querySelector('a.example[aria-current="true"]')?.getAttribute('data-example'),
    ).toBe('gdp-catch-up');
  });

  describe('Weight by population (wave 22)', () => {
    it('weights Gini, the CV, the mean and the Lorenz curve by the population of the same year', async () => {
      const { panel, reports, element } = await open({ gapind: GDP, gapw: '1' }, undefined, true);
      const [first, last] = panel.spreads();
      // Σᵢ Σⱼ wᵢwⱼ|xᵢ − xⱼ| / (2 W² μ) over the six regions in 2022: 0.30639; the five with a population in 2012: 0.11504.
      expect(last.gini).toBeCloseTo(0.306389, 5);
      expect(last.cv).toBeCloseTo(0.585802, 5);
      expect(first.gini).toBeCloseTo(0.115036, 5);
      // The fifths still count places.
      expect(last.ratio).toBeCloseTo(42800 / 8800, 10);
      expect(panel.chips().find((c) => c.key === 'gini')?.value).toBe('0.115 → 0.306');
      expect(reports.at(-1)!.state.weighted).toBe(true);
      expect(panel.lorenz()?.[1].places).toBeCloseTo(200 / 1000, 12);
      // Region 6 has no population in 2012: left out and counted, on screen and in the notes.
      const rows = element.querySelectorAll('.gaps-table tbody tr');
      expect(rows[0].querySelectorAll('td')[1].textContent?.trim()).toBe('1');
      expect(rows[0].querySelectorAll('td')[2].textContent?.trim()).toBe('6,900');
      expect(panel.notes().some((n) => n.includes('no population above 0'))).toBe(true);
      expect(
        panel.notes().some((n) => n.startsWith('Weights: Population (Population by region)')),
      ).toBe(true);
      // The population's source is credited next to the switch.
      expect(element.querySelector('.weight-source')).not.toBeNull();
      expect(element.querySelector('#gaps-weight-hint')?.textContent).toContain('fifths');
    });

    it('stays off by default and when the link has no gapw', async () => {
      const { panel, reports } = await open({ gapind: GDP }, undefined, true);
      expect(reports.at(-1)!.state.weighted).toBe(false);
      expect(panel.spreads().at(-1)!.gini).toBeCloseTo(0.3055, 4);
    });

    it('reads the weighted measures from the Gaps series file and loads only the shown year of the values and the population', async () => {
      const source = new PerYearGdp('file', '20260101-abcdef12', 2, 'file');
      const { panel, reports, element } = await open(
        { gapind: GDP, gaplevel: 'nuts3', gapw: '1' },
        undefined,
        true,
        source,
      );
      const [first, last] = panel.spreads();
      expect(last.gini).toBeCloseTo(0.306389, 5);
      expect(first.gini).toBeCloseTo(0.115036, 5);
      expect(reports.at(-1)!.state.weighted).toBe(true);
      // The file's weighted mean (doubled here), not the browser's 6,900.
      const rows = element.querySelectorAll('.gaps-table tbody tr');
      expect(rows[0].querySelectorAll('td')[2].textContent?.trim()).toBe('13,800');
      expect(panel.notes().some((n) => n.includes('no population above 0'))).toBe(true);
      // The Lorenz curve of the shown year is weighted from its loaded values and populations.
      expect(panel.lorenz()?.[1].places).toBeCloseTo(200 / 1000, 12);
      expect(source.gdpYears).toEqual(['2022']);
      expect(source.popYears).toEqual(['2022']);
      expect(source.wholeReads).not.toContain('xx-gdp');
      expect(source.wholeReads).not.toContain('xx-pop');
    });

    it('weights every year itself when the file weights by another population version or not at all', async () => {
      for (const weighting of ['stale', 'none'] as const) {
        TestBed.resetTestingModule();
        const source = new PerYearGdp('file', '20260101-abcdef12', 2, weighting);
        const { panel, element } = await open(
          { gapind: GDP, gaplevel: 'nuts3', gapw: '1' },
          undefined,
          true,
          source,
        );
        expect(panel.spreads()[0].gini).toBeCloseTo(0.115036, 5);
        const rows = element.querySelectorAll('.gaps-table tbody tr');
        expect(rows[0].querySelectorAll('td')[2].textContent?.trim()).toBe('6,900');
        expect([...source.gdpYears].sort()).toEqual(['2012', '2022']);
        expect([...source.popYears].sort()).toEqual(['2012', '2022']);
      }
    });

    it('is not offered for an indicator without a rate, nor without a population, and says why', async () => {
      const total = await open({ gapind: TEMP, gapw: '1' }, undefined, true);
      expect(total.reports.at(-1)!.state.weighted).toBe(false);
      expect(total.reports.at(-1)!.notices.some((n) => n.includes('for rates'))).toBe(true);
      TestBed.resetTestingModule();
      const none = await open({ gapind: GDP, gapw: '1' });
      expect(none.reports.at(-1)!.state.weighted).toBe(false);
      expect(
        none.reports.at(-1)!.notices.some((n) => n.includes('No population of the same year')),
      ).toBe(true);
      expect(none.element.querySelector<HTMLInputElement>('.weight-toggle input')?.disabled).toBe(
        true,
      );
    });
  });
});
