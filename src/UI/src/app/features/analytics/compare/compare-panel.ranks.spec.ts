import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of } from 'rxjs';
import { provideEchartsCore } from 'ngx-echarts';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ObservationsArtifact } from '../../../interfaces/observations';
import {
  provideFakeData,
  FakeDataSource,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { RankChartComponent } from '../../../shared/charts/rank-chart/rank-chart.component';
import { ComparePanelComponent } from './compare-panel.component';

/** Testland with a direction: the two regions swap places between 2022 and 2024. */
function catalog(direction?: 'higher-is-better') {
  return testCatalog([
    testDataset({
      periods: ['2022', '2023', '2024'],
      indicators: [
        {
          id: 'population',
          name: 'Population',
          unit: 'persons',
          aggregation: direction ? 'none' : 'sum',
          decimals: 0,
          derivedLevels: [],
          ...(direction ? { direction } : {}),
        },
      ],
    }),
  ]);
}

class RankingDataSource extends FakeDataSource {
  constructor(direction?: 'higher-is-better') {
    super(catalog(direction));
  }
  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2022', 300],
        ['population', 'XX1', '2022', 100],
        ['population', 'XX2', '2022', 200],
        ['population', 'XX1', '2023', 150],
        ['population', 'XX2', '2023', 140],
        ['population', 'XX1', '2024', 160],
        ['population', 'XX2', '2024', 150],
      ],
    });
  }
}

describe('ComparePanelComponent ranks', () => {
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

  async function open(source: RankingDataSource, places = 'XX1,XX2') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      ],
    });
    const fixture = TestBed.createComponent(ComparePanelComponent);
    fixture.componentRef.setInput('indicator', 'xx-population/population');
    fixture.componentRef.setInput('places', places);
    const panel = fixture.componentInstance as unknown as {
      switching(): boolean;
      rankLoading(): boolean;
    };
    const settle = async () => {
      // The chart is drawn a frame and a task after the click (the pressed button paints first), then the ranks load:
      // wait for that, not for a fixed time a busy machine can overrun.
      await vi.waitFor(
        async () => {
          await fixture.whenStable();
          fixture.detectChanges();
          expect(panel.switching() || panel.rankLoading()).toBe(false);
        },
        { timeout: 5000, interval: 10 },
      );
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
        fixture.detectChanges();
      }
    };
    await settle();
    return { fixture, el: fixture.nativeElement as HTMLElement, settle };
  }

  it('offers the switch, ranks places of the same level and lists the movers', async () => {
    const { fixture, el, settle } = await open(new RankingDataSource('higher-is-better'));
    const ranks = [...el.querySelectorAll<HTMLButtonElement>('.view-option')].find((b) =>
      b.textContent?.includes('Ranks'),
    );
    expect(ranks).toBeTruthy();
    ranks!.click();
    await settle();
    expect(ranks!.getAttribute('aria-pressed')).toBe('true');

    const chart = fixture.debugElement.query(By.directive(RankChartComponent))
      .componentInstance as RankChartComponent;
    const north = chart.series().find((s) => s.id === 'XX1');
    expect(north?.points.map((p) => [p.period, p.rank, p.of])).toEqual([
      ['2022', 2, 2],
      ['2023', 1, 2],
      ['2024', 1, 2],
    ]);
    // Rank 1 is the best with a direction.
    expect(el.querySelector('.rank-note')?.textContent).toContain('Rank 1 is the best value');

    const movers = [...el.querySelectorAll('.mover')].map((m) =>
      m.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(movers[0]).toContain('North');
    expect(movers[0]).toContain('Up 1 place');
    expect(movers[1]).toContain('South');
    expect(movers[1]).toContain('Down 1 place');

    const rows = [...el.querySelectorAll('tbody tr')].map((r) =>
      [...r.querySelectorAll('th, td')].map((c) => c.textContent?.trim()),
    );
    expect(rows[0]).toEqual(['2024', '1 of 2', '2 of 2']);
    expect(rows.at(-1)).toEqual(['2022', '2 of 2', '1 of 2']);
  });

  const chooseRanks = async (el: HTMLElement, settle: () => Promise<void>) => {
    [...el.querySelectorAll<HTMLButtonElement>('.view-option')]
      .find((b) => b.textContent?.includes('Ranks'))!
      .click();
    await settle();
  };

  it('does not rank the only place of its level, and names it', async () => {
    const { fixture, el, settle } = await open(new RankingDataSource(), 'XX,XX1,XX2');
    await chooseRanks(el, settle);
    const chart = fixture.debugElement.query(By.directive(RankChartComponent))
      .componentInstance as RankChartComponent;
    expect(chart.series().map((s) => s.id)).toEqual(['XX1', 'XX2']);
    expect(el.querySelector('.rank-note')?.textContent).toContain(
      'Not ranked, as the only place of its level',
    );
  });

  it('asks for counties or municipalities when only the country is compared', async () => {
    const { fixture, el, settle } = await open(new RankingDataSource(), 'XX');
    await chooseRanks(el, settle);
    expect(fixture.debugElement.query(By.directive(RankChartComponent))).toBeNull();
    expect(el.textContent).toContain('Ranks compare a place with the others of its level');
    expect(el.querySelector('.mover')).toBeNull();
  });

  it('says highest without a direction', async () => {
    const { el, settle } = await open(new RankingDataSource());
    [...el.querySelectorAll<HTMLButtonElement>('.view-option')]
      .find((b) => b.textContent?.includes('Ranks'))!
      .click();
    await settle();
    expect(el.querySelector('.rank-note')?.textContent).toContain('Rank 1 is the highest');
  });

  it('steps the play one real period at a time under reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const { fixture, el, settle } = await open(new RankingDataSource());
      [...el.querySelectorAll<HTMLButtonElement>('.view-option')]
        .find((b) => b.textContent?.includes('Ranks'))!
        .click();
      await settle();
      const chart = fixture.debugElement.query(By.directive(RankChartComponent))
        .componentInstance as RankChartComponent;
      expect(chart.reveal()).toBeNull();
      const next = el.querySelector<HTMLButtonElement>('.play button')!;
      expect(next.textContent).toContain('Next period');
      next.click();
      await settle();
      expect(chart.reveal()).toBe(1);
      next.click();
      await settle();
      expect(chart.reveal()).toBe(2);
      expect(el.querySelector('p.lx-visually-hidden')?.textContent).toContain('2023');
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe = vi.fn();
          unobserve = vi.fn();
          disconnect = vi.fn();
        },
      );
    }
  });

  it('does not offer ranks for a sensitive indicator and says why', async () => {
    const sensitive = new RankingDataSource();
    const base = sensitive.catalog;
    sensitive.catalog = () =>
      of({
        ...testCatalogWithSensitivity(),
      });
    void base;
    const { el } = await open(sensitive);
    expect(el.querySelector('.view-toggle')).toBeNull();
    expect(el.querySelector('.rank-why')?.textContent).toContain('sensitive');
  });
});

function testCatalogWithSensitivity() {
  return testCatalog([
    testDataset({
      periods: ['2022', '2023', '2024'],
      indicators: [
        {
          id: 'population',
          name: 'Population',
          unit: 'persons',
          aggregation: 'sum',
          decimals: 0,
          derivedLevels: [],
          sensitivity: 'civic',
        },
      ],
    }),
  ]);
}
