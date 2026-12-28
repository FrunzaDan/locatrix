import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map, NEVER, Observable, of, throwError } from 'rxjs';
import { Changelog } from '../../interfaces/changelog';
import { ContentRanking } from '../../interfaces/content';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { ObservationsArtifact } from '../../interfaces/observations';
import { GeographyArtifact } from '../../interfaces/geography';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONTENT,
  testCatalog,
  testDataset,
  testOverlay,
  withContent,
} from '../../testing/fake-data-source';
import { DashboardComponent } from './dashboard.component';
import { AreasProvincesParishes, ProvincesAndParishes } from '../../testing/other-levels';
import { withSameNames } from '../../testing/same-names';

const { kpis: KPIS, rankings: RANKINGS } = TEST_CONTENT;
const MOST_PEOPLE: ContentRanking = {
  ref: { datasetId: 'xx-population', indicatorId: 'population' },
  title: { en: 'Most people' },
  mode: 'value',
};

// The dashboard's first configured key figure, published by a Testland dataset whose source flags some values.
const kpi = KPIS[0];

class KpiDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset({
          id: kpi.ref.datasetId,
          periods: ['2014', '2024'],
          indicators: [{ ...testDataset().indicators[0], id: kpi.ref.indicatorId }],
          flags: [
            { code: 'e', label: 'estimated', count: 1 },
            { code: 'p', label: 'provisional', count: 1 },
          ],
        }),
      ]),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    // Enough periods for the configured lag; the latest value is provisional, the compared one estimated.
    const years = Array.from({ length: kpi.lag + 1 }, (_, i) => String(2024 - kpi.lag + i));
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: years.map((y, i): ObservationsArtifact['rows'][number] => [
        kpi.ref.indicatorId,
        'XX',
        y,
        100 + i,
        i === years.length - 1 ? 'p' : i === 0 ? 'e' : null,
      ]),
    });
  }
}

describe('DashboardComponent key figures', () => {
  it('shows the source flag of a key figure and of the value it is compared with, in words', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new KpiDataSource() },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const card = (fixture.nativeElement as HTMLElement).querySelector('lx-kpi-card');
    expect(card?.querySelector('.label')?.textContent).toContain(kpi.label['en']);
    expect(card?.querySelector('.value lx-value-flag')?.textContent).toContain('provisional');
    expect(card?.querySelector('.value lx-value-flag')?.getAttribute('title')).toBe(
      'Flag “p”: provisional',
    );
    expect(card?.querySelector('.delta')?.textContent?.trim()).toMatch(
      new RegExp(`vs ${2024 - kpi.lag} \\(estimated\\)$`),
    );
  });
});

// A value ranking and a change ranking from the dashboard's configuration, over Testland's two regions.
const valueRanking = RANKINGS.find((r) => r.mode === 'value')!;
const changeRanking = RANKINGS.find((r) => r.mode !== 'value')!;

class RankingDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog(
        [valueRanking, changeRanking].map((r) =>
          testDataset({
            id: r.ref.datasetId,
            periods: ['2014', '2024'],
            indicators: [{ ...testDataset().indicators[0], id: r.ref.indicatorId }],
            flags: [
              { code: 'e', label: 'estimated', count: 1 },
              { code: 'p', label: 'provisional', count: 1 },
            ],
          }),
        ),
      ),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const spec = [valueRanking, changeRanking].find((r) => r.ref.datasetId === datasetId)!;
    const lag = spec.mode === 'value' ? 0 : (spec.lag ?? 1);
    // `lag` counts periods back, so a change ranking needs every year from 2024 - lag to 2024.
    const years = Array.from({ length: lag + 1 }, (_, i) => String(2024 - lag + i));
    // XX1 is provisional in 2024 and estimated in the first year; XX2 has no flags.
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: years.flatMap((y, i): ObservationsArtifact['rows'] => [
        [spec.ref.indicatorId, 'XX1', y, 100 + 50 * i, y === '2024' ? 'p' : i === 0 ? 'e' : null],
        [spec.ref.indicatorId, 'XX2', y, 100 - 10 * i, null],
      ]),
    });
  }
}

describe('DashboardComponent rankings', () => {
  it('shows the source flags of ranked values, naming the period on a change', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new RankingDataSource() },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const cards = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('lx-ranking-card article'),
    ];
    const card = (title: string) =>
      cards.find((c) => c.querySelector('h2')?.textContent?.includes(title));
    const flagsOf = (title: string) =>
      [...(card(title)?.querySelectorAll('li') ?? [])].map((li) =>
        [...li.querySelectorAll('lx-value-flag')].map((f) => f.textContent?.trim()),
      );

    expect(flagsOf(valueRanking.title['en'])).toContainEqual(['Flag: provisional']);
    expect(flagsOf(valueRanking.title['en'])).toContainEqual([]);
    expect(flagsOf(changeRanking.title['en']).flat()).toEqual(
      expect.arrayContaining([
        `Flag: estimated, ${2024 - (changeRanking.lag ?? 1)}`,
        'Flag: provisional, 2024',
      ]),
    );
  });
});

/** The coverage tile's caption; it is the last stat tile, after any featured ones the catalog publishes. */
function coverageCaption(el: HTMLElement): string | undefined {
  return [...el.querySelectorAll('lx-kpi-card .caption')].at(-1)?.textContent?.trim();
}

describe('DashboardComponent levels', () => {
  it('counts and ranks the catalog’s boundary levels by their published and configured names', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(new ProvincesAndParishes(), {
            levelPlurals: { nuts2: { en: 'Provinces' } },
            kpis: [],
            rankings: [MOST_PEOPLE],
          }),
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    // The plural of a level without a configured one falls back to the catalog's name.
    expect(coverageCaption(el)).toBe('2 provinces · 3 parish (local)');
    expect(el.querySelector('lx-page-header')?.textContent).toContain(
      'explore provinces and parish (local), compare trends',
    );
    // Ranked over the coarsest boundary level only, never its parishes.
    const ranked = [...el.querySelectorAll('lx-ranking-card li')].map((li) => li.textContent ?? '');
    expect(ranked.map((t) => t.match(/Lowland|Upland|Ash|Elm/)?.[0])).toEqual([
      'Lowland',
      'Upland',
    ]);
    expect(el.textContent).not.toMatch(/count(y|ies)|municipalit|UAT/i);
  });

  it('tells ranked places of the same name apart by their parent', async () => {
    const source = withSameNames(new FakeDataSource(testCatalog()));
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(source, { kpis: [], rankings: [MOST_PEOPLE] }),
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    const ranked = [...el.querySelectorAll('lx-ranking-card li')].map((li) => li.textContent ?? '');
    expect(ranked.map((t) => t.match(/Alba, (East|West)/)?.[0])).toEqual([
      'Alba, West',
      'Alba, East',
    ]);
  });

  it('counts no places while the list of places is not here', async () => {
    const source = new FakeDataSource();
    source.geography = () => NEVER;
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('lx-kpi-card')).not.toBeNull();
    });
    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('lx-kpi-card');
    const coverage = [...cards].at(-1)!;
    expect(coverage.textContent).toContain('Datasets and places');
    expect(coverage.querySelector('.caption')).toBeNull();
    fixture.destroy();
  });

  it('counts a level’s places by its configured coverage label when there is one', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(new ProvincesAndParishes(), {
            levelPlurals: { nuts2: { en: 'Provinces' } },
            kpis: [],
            rankings: [MOST_PEOPLE],
            coverageLabels: { lau: { en: 'parishes (local units)' } },
          }),
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    expect(coverageCaption(el)).toBe('2 provinces · 3 parishes (local units)');
  });
});

/** Testland with a single region, so its coverage line counts one place. */
class OneRegion extends FakeDataSource {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super
      .geography(countryCode)
      .pipe(map((g) => ({ ...g, entities: g.entities.filter((e) => e.id !== 'XX2') })));
  }
}

/** Provinces and parishes with a single province; its catalog has no count forms. */
class OneProvince extends ProvincesAndParishes {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      map((g) => {
        const first = g.entities.find((e) => e.level === 'nuts2')!;
        return {
          ...g,
          entities: g.entities.filter((e) => e.level !== 'nuts2' || e.id === first.id),
        };
      }),
    );
  }
}

describe('DashboardComponent with a level above the drill-down pair (ADR-0035)', () => {
  it('counts every boundary level and still ranks the pair’s coarse level', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(new AreasProvincesParishes(), {
            levelPlurals: { nuts2: { en: 'Areas' }, nuts3: { en: 'Provinces' } },
            kpis: [],
            rankings: [
              MOST_PEOPLE,
              {
                ref: { datasetId: 'xx-area-income', indicatorId: 'income' },
                title: { en: 'Highest income' },
                mode: 'value',
              },
            ],
          }),
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    expect(coverageCaption(el)).toBe('2 areas · 3 provinces · 3 parish (local)');
    const lists = [...el.querySelectorAll('lx-ranking-card ol, lx-ranking-card ul')].map((list) =>
      [...list.querySelectorAll('li')].map(
        (li) => li.textContent?.match(/[A-Z][a-z]+( area)?/)?.[0],
      ),
    );
    // A county-level dataset ranks its provinces, a region-only one its areas.
    expect(lists).toEqual([
      ['Lowland', 'Upland', 'Midland'],
      ['Western area', 'Eastern area'],
    ]);
  });
});

describe('DashboardComponent place counts', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  async function coverageOf(
    source: FakeDataSource,
    coverageLabels: Readonly<Record<string, string>> = {},
  ): Promise<string> {
    const labels = Object.fromEntries(
      Object.entries(coverageLabels).map(([l, t]) => [l, { en: t }]),
    );
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(source, { kpis: [], rankings: [], coverageLabels: labels }),
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return coverageCaption(fixture.nativeElement as HTMLElement) ?? '';
  }

  it('counts one place in the singular with the catalog’s count forms, even under a coverage label', async () => {
    expect(await coverageOf(new OneRegion(), { nuts3: 'regions (local)' })).toBe('1 region');
  });

  it('counts with the Romanian forms of the catalog in Romanian', async () => {
    $localize.locale = 'ro';
    expect(await coverageOf(new OneRegion())).toBe('1 regiune');
  });

  it('counts one place by the level’s name when the catalog has no count forms', async () => {
    expect(await coverageOf(new OneProvince())).toBe('1 province · 3 parish (local)');
  });
});

describe('DashboardComponent recently changed', () => {
  const withLayer = { ...testCatalog(), overlays: [testOverlay()] };
  async function recentRows(source: FakeDataSource): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return (fixture.nativeElement as HTMLElement).querySelector('.recent')!;
  }

  // The relative date ("(11 months ago)") depends on today: the rows are compared without it.
  const rows = (card: HTMLElement) =>
    [...card.querySelectorAll('.recent-list li')].map((li) => {
      const copy = li.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.ago').forEach((e) => e.remove());
      return copy.textContent?.replace(/\s+/g, ' ').trim();
    });

  it('lists the changelog’s newest changes in words, each linked to its dataset or layer', async () => {
    const card = await recentRows(new FakeDataSource(withLayer));
    expect(rows(card)).toEqual([
      'Population by region New version · 1 Jan 2026Source: Test statistics',
      'Weather stations Map layer · Current version · 1 Jan 2026',
    ]);
    const links = [...card.querySelectorAll<HTMLAnchorElement>('.recent-list a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/datasets/xx-population',
      '/about#source-src',
      '/gods-eye?overlays=xx-stations',
    ]);
    expect(card.querySelector('time')?.getAttribute('datetime')).toBe('2026-01-01');
    // Each change carries a marker icon and a relative date beside the exact one.
    expect(card.querySelectorAll('.timeline li lx-icon.mark').length).toBe(2);
    expect(card.querySelector('.ago')?.textContent).toMatch(/\(.+\)/);
    expect(card.querySelector('.lx-card-subtitle')?.textContent).toContain('changelog');
  });

  it('falls back to the version dates when no changelog is published', async () => {
    class NoChangelog extends FakeDataSource {
      override changelog(): Observable<Changelog> {
        return throwError(() => new Error('404'));
      }
    }
    const card = await recentRows(new NoChangelog(withLayer));
    expect(rows(card)).toEqual([
      'Population by region Current version · 1 Jan 2026Source: Test statistics',
      'Weather stations Map layer · Current version · 1 Jan 2026',
    ]);
    expect(card.querySelector('.lx-card-subtitle')?.textContent).toContain(
      'dates of the current versions',
    );
  });
});

// Biggest movers: the two featured indicators of the test catalog, each with its last two periods.
class MoversDataSource extends FakeDataSource {
  constructor(direction?: 'higher-is-better' | 'lower-is-better') {
    super(
      testCatalog([
        testDataset({
          id: 'xx-population',
          category: 'demography',
          periods: ['2023', '2024'],
          indicators: [{ ...testDataset().indicators[0], id: 'population', direction }],
        }),
        testDataset({
          id: 'xx-income',
          category: 'economy',
          periods: ['2022'],
          indicators: [{ ...testDataset().indicators[0], id: 'income' }],
          version: '20261201-abcdef12',
        }),
      ]),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows:
        datasetId === 'xx-population'
          ? [
              ['population', 'XX1', '2023', 100],
              ['population', 'XX1', '2024', 150],
              ['population', 'XX2', '2023', 200],
              ['population', 'XX2', '2024', 150],
            ]
          : [['income', 'XX1', '2022', 5]],
    });
  }
}

async function moversDashboard(source: FakeDataSource): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(DashboardComponent);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture.nativeElement as HTMLElement;
}

describe('DashboardComponent biggest movers', () => {
  it('marks the change computed with both periods and the formula, and words it up/down without a direction', async () => {
    const el = await moversDashboard(new MoversDataSource());
    const card = el.querySelector('.movers article');
    expect(card?.querySelector('h3')?.textContent).toContain('Population');
    expect(card?.querySelector('.lx-card-subtitle')?.textContent).toContain(
      'Change 2023–2024 (computed)',
    );
    expect(card?.querySelector('.note')?.textContent).toContain('(b − a) / a × 100');
    const text = card?.textContent ?? '';
    expect(text).toContain('Went up');
    expect(text).toContain('Went down');
    expect(text).not.toContain('for the better');
    expect(text).not.toContain('for the worse');
    expect(card?.querySelector('.lx-verdict-worse')).toBeNull();
    // A single-period dataset has no movers.
    expect(el.querySelectorAll('.movers article').length).toBe(1);
  });

  it('draws what rose and what fell on one scale', async () => {
    const el = await moversDashboard(new MoversDataSource());
    const bars = [...el.querySelectorAll<HTMLElement>('.movers article .bar')];
    // +50 % fills its track, −25 % half of its own.
    expect(bars.map((b) => b.style.width)).toEqual(['100%', '50%']);
  });

  it('says better or worse when the indicator has a direction, red only for worse', async () => {
    const el = await moversDashboard(new MoversDataSource('lower-is-better'));
    const card = el.querySelector('.movers article');
    const rows = [...(card?.querySelectorAll('lx-bar-list li') ?? [])];
    // XX1 rose (worse when lower is better), XX2 fell (better).
    expect(rows[0].textContent).toContain('Change for the worse');
    expect(rows[0].querySelector('.lx-verdict-worse')).not.toBeNull();
    expect(rows[1].textContent).toContain('Change for the better');
    expect(rows[1].querySelector('.lx-verdict-worse')).toBeNull();
  });
});

describe('DashboardComponent category tiles and newest datasets', () => {
  it('counts datasets and indicators per category from the catalog, with the latest period', async () => {
    const el = await moversDashboard(new MoversDataSource());
    const tiles = [...el.querySelectorAll('.tiles .tile')].map((t) => t.textContent ?? '');
    expect(tiles.length).toBe(2);
    expect(tiles[0]).toContain('demography');
    expect(tiles[0]).toContain('1 dataset');
    expect(tiles[0]).toContain('1 indicator');
    expect(tiles[0]).toContain('2024');
    expect(tiles[1]).toContain('2022');
  });

  it('lists the datasets by the date of their version, newest first', async () => {
    const el = await moversDashboard(new MoversDataSource());
    const links = [...el.querySelectorAll('.newest a')].map((a) => a.getAttribute('href'));
    expect(links.filter((l) => l?.startsWith('/datasets'))).toEqual([
      '/datasets/xx-income',
      '/datasets/xx-population',
    ]);
    // Each newest dataset names its source, linked to its entry on About.
    expect(links.filter((l) => l?.startsWith('/about#source-'))).toHaveLength(2);
  });
});
