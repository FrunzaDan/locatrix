import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { Catalog, DatasetInfo } from '../../../../interfaces/catalog';
import { GeographyArtifact } from '../../../../interfaces/geography';
import { LinksArtifact } from '../../../../interfaces/links';
import { ObservationsArtifact } from '../../../../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../../../testing/fake-data-source';
import { PanelUrlReport } from '../../analytics-url-state';
import { MatrixPanelComponent } from './matrix-panel.component';
import { MatrixUrlState } from './matrix-url-state';

/** Testland: 14 parishes and four numeric indicators (rising, squared, falling, and a justice count) plus a civic one. */
const PLACES = Array.from({ length: 14 }, (_, i) => i + 1);

function indicator(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: id.toUpperCase(),
    unit: 'units',
    aggregation: 'none' as const,
    decimals: 0,
    derivedLevels: [],
    ...extra,
  };
}

const DATASETS: DatasetInfo[] = [
  testDataset({
    id: 'xx-set',
    title: 'A set',
    geoLevels: ['country', 'nuts3', 'lau'],
    periods: ['2024'],
    indicators: [indicator('up'), indicator('square'), indicator('down')],
  }),
  testDataset({
    id: 'xx-crime',
    title: 'Offences',
    sourceIds: ['police'],
    geoLevels: ['lau'],
    periods: ['2024'],
    indicators: [indicator('offences', { sensitivity: 'justice' })],
  }),
  testDataset({
    id: 'xx-vote',
    title: 'Turnout',
    geoLevels: ['lau'],
    periods: ['2024'],
    indicators: [indicator('turnout', { sensitivity: 'civic' })],
  }),
  // In a category of its own: the three lowest parishes are a flagged 0 ("none mapped"), no measurement.
  testDataset({
    id: 'xx-shops',
    title: 'Shops',
    category: 'environment',
    geoLevels: ['lau'],
    periods: ['2024'],
    flags: [{ code: 'unmapped', label: 'none mapped', count: 3, coverageGap: true }],
    indicators: [indicator('shops'), indicator('stalls')],
  }),
];

function catalog(): Catalog {
  const base = testCatalog(DATASETS);
  const country = base.countries[0];
  return {
    ...base,
    sources: [...base.sources, { ...base.sources[0], id: 'police', name: 'Police' }],
    countries: [
      {
        ...country,
        levels: [...country.levels, { id: 'lau', name: 'Parish', hasBoundaries: true }],
        boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
      },
    ],
  };
}

const LINKS: LinksArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-01-01T00:00:00Z',
  levels: [
    {
      countryCode: 'XX',
      level: 'lau',
      indicatorsTested: 3,
      pairsTested: 3,
      pairsStrong: 1,
      controls: [],
      links: [
        {
          x: { datasetId: 'xx-set', indicatorId: 'down', period: '2024' },
          y: { datasetId: 'xx-set', indicatorId: 'up', period: '2024' },
          n: 14,
          pearsonR: -1,
          spearmanRho: -1,
          controls: [],
        },
      ],
    },
  ],
};

class Testland extends FakeDataSource {
  constructor() {
    super(catalog());
  }

  override links(): Observable<LinksArtifact> {
    return of(LINKS);
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...PLACES.map((i) => ({
          id: `XX_${i}`,
          countryCode,
          name: `Parish ${i}`,
          level: 'lau' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: [string, string, string, number][] = [];
    for (const i of PLACES) {
      const id = `XX_${i}`;
      if (datasetId === 'xx-set') {
        rows.push(
          ['up', id, '2024', i],
          ['square', id, '2024', i * i],
          ['down', id, '2024', 20 - i],
        );
      } else if (datasetId === 'xx-crime') {
        rows.push(['offences', id, '2024', (i * 7) % 11]);
      } else if (datasetId === 'xx-vote') {
        rows.push(['turnout', id, '2024', (i * 5) % 13]);
      }
    }
    if (datasetId === 'xx-shops') {
      return of({
        datasetId,
        version: 'test',
        columns: ['indicator', 'geo', 'period', 'value', 'flag'],
        rows: PLACES.flatMap((i): ObservationsArtifact['rows'] => [
          i <= 3
            ? ['shops', `XX_${i}`, '2024', 0, 'unmapped']
            : ['shops', `XX_${i}`, '2024', 30 - i, null],
          ['stalls', `XX_${i}`, '2024', i, null],
        ]),
      });
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}

interface Internals {
  rows: () => readonly {
    kind: string;
    text: string;
    n: string;
    found: boolean;
    words: string;
    link: { queryParams: Record<string, string | null> } | null;
  }[][];
  notes: () => readonly string[];
}

async function open(inputs: Record<string, string>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new Testland() },
    ],
  });
  const fixture = TestBed.createComponent(MatrixPanelComponent);
  const reports: PanelUrlReport<MatrixUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 6; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return {
    panel: fixture.componentInstance as unknown as Internals,
    last: reports.at(-1)!,
    element: fixture.nativeElement as HTMLElement,
  };
}

describe('MatrixPanelComponent (wave 20b, agent A3)', () => {
  it('computes ρ and n of every pair, marks the pair the build found, leaves a forbidden pair empty', async () => {
    const { panel, last, element } = await open({
      cview: 'matrix',
      mcat: 'Demography',
      mlevel: 'lau',
    });
    expect(last.notices).toEqual([]);
    expect(last.state.level).toBe('lau');
    const rows = panel.rows();
    expect(rows.length).toBe(5);
    // Order: the set's three, then the justice and the civic one (catalog order).
    expect(rows[0][0].kind).toBe('self');
    expect(rows[0][1]).toMatchObject({ kind: 'rho', text: '1.00', n: '14', found: false });
    expect(rows[0][2]).toMatchObject({ kind: 'rho', text: '-1.00', found: true });
    expect(rows[2][0].found).toBe(true);
    // Justice against civic: empty, with its reason.
    expect(rows[3][4].kind).toBe('forbidden');
    expect(rows[4][3].kind).toBe('forbidden');
    expect(rows[3][4].words).toContain('never combined');
    // A justice indicator against a plain one is shown.
    expect(rows[3][0].kind).toBe('rho');
    // A click opens the 2D chart of the pair: column is X, row is Y, with matrix and option keys cleared.
    expect(rows[0][1].link?.queryParams).toMatchObject({
      tab: 'correlation',
      cview: null,
      x: 'xx-set/square',
      y: 'xx-set/up',
      xperiod: '2024',
      yperiod: '2024',
      level: 'lau',
      lag: null,
    });
    expect(panel.notes().join('\n')).toContain('ecological');
    expect(panel.notes().join('\n')).toContain('never set against');
    // Text for every value, a table of indicators with a source chip per row.
    expect(element.querySelectorAll('[data-testid="matrix-table"] tbody tr').length).toBe(5);
    expect(element.querySelectorAll('.indicators lx-source-chip').length).toBe(5);
    expect(element.querySelector('.cell-link .rho')?.textContent).toContain('1.00');
    // Each row credits its own dataset's sources, not every source of the matrix.
    const chips = [...element.querySelectorAll('.indicators lx-source-chip')].map(
      (c) => c.textContent ?? '',
    );
    expect(chips[3]).toContain('Police');
    expect(chips.filter((c) => c.includes('Police')).length).toBe(1);
    // The default year is named in its select.
    expect(element.querySelector('[data-testid="matrix-year"]')?.textContent).toContain(
      'Latest of each indicator',
    );
  });

  it('leaves coverage gaps out of ρ and n, as the 2D chart does, and says so', async () => {
    const { panel, element } = await open({
      cview: 'matrix',
      mcat: 'environment',
      mlevel: 'lau',
    });
    // With the three flagged zeros counted ρ would not be −1 and n would be 14.
    expect(panel.rows()[0][1]).toMatchObject({ kind: 'rho', text: '-1.00', n: '11' });
    expect(element.querySelector('.indicators tbody tr')?.textContent).toContain('11');
    expect(panel.notes()).toContain(
      'Values flagged “none mapped” are not measured: they are left out of ρ and n, as in the chart of the pair.',
    );
  });

  it('keeps an empty choice of categories or indicators instead of going back to the default', async () => {
    const { last, element } = await open({ cview: 'matrix', mcat: '', mlevel: 'lau' });
    expect(last.state.categories).toEqual([]);
    expect(last.notices).toEqual([]);
    expect(element.textContent).toContain('Choose at least two indicators.');
    TestBed.resetTestingModule();
    const none = await open({ cview: 'matrix', mcat: 'Demography', mlevel: 'lau', mind: '' });
    expect(none.last.state.indicators).toEqual([]);
    expect(none.element.textContent).toContain('Choose at least two indicators.');
  });

  it('writes the bounds of the colour key as the page language does', async () => {
    const localize = $localize as unknown as { locale?: string };
    const before = localize.locale;
    localize.locale = 'ro';
    try {
      const { element } = await open({ cview: 'matrix', mcat: 'Demography', mlevel: 'lau' });
      const key = element.querySelector('.key li')?.textContent?.replace(/\s+/g, ' ').trim();
      expect(key).toBe('+ 0,2–0,4');
    } finally {
      localize.locale = before;
    }
  });

  it('says what it could not use from the link and falls back', async () => {
    const { last } = await open({
      cview: 'matrix',
      mcat: 'Nope,Demography',
      mlevel: 'lau',
      mind: 'xx-set/up,xx-set/ghost',
      mperiod: '1999',
    });
    expect(last.notices.length).toBe(3);
    expect(last.state.indicators).toEqual(['xx-set/up']);
    expect(last.state.period).toBeNull();
  });
});
