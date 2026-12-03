import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { DashboardComponent } from './dashboard.component';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { ProvincesAndParishes } from '../../testing/other-levels';

const { kpis: KPIS, rankings: RANKINGS } = TEST_CONFIG.countryContent.dashboard;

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
    expect(card?.querySelector('.label')?.textContent).toContain(kpi.label);
    expect(card?.querySelector('.value lx-value-flag')?.textContent).toContain('provisional');
    expect(card?.querySelector('.value lx-value-flag')?.getAttribute('title')).toBe(
      'Source flag “p”: provisional',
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
    const cards = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.rankings article')];
    const card = (title: string) =>
      cards.find((c) => c.querySelector('h2')?.textContent?.includes(title));
    const flagsOf = (title: string) =>
      [...(card(title)?.querySelectorAll('li') ?? [])].map((li) =>
        [...li.querySelectorAll('lx-value-flag')].map((f) => f.textContent?.trim()),
      );

    expect(flagsOf(valueRanking.title)).toContainEqual(['Source flag: provisional']);
    expect(flagsOf(valueRanking.title)).toContainEqual([]);
    expect(flagsOf(changeRanking.title).flat()).toEqual(
      expect.arrayContaining([
        `Source flag: estimated, ${2024 - (changeRanking.lag ?? 1)}`,
        'Source flag: provisional, 2024',
      ]),
    );
  });
});

describe('DashboardComponent levels', () => {
  it('counts and ranks the catalog’s boundary levels by their published and configured names', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new ProvincesAndParishes() },
        {
          provide: APP_CONFIG,
          useValue: {
            ...TEST_CONFIG,
            countryContent: {
              levelPlurals: { nuts2: 'Provinces' },
              dashboard: {
                kpis: [],
                rankings: [
                  {
                    ref: { datasetId: 'xx-population', indicatorId: 'population' },
                    title: 'Most people',
                    mode: 'value',
                  },
                ],
              },
            },
          },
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
    expect(el.querySelector('lx-kpi-card .caption')?.textContent?.trim()).toBe(
      '2 provinces · 3 parish (local)',
    );
    expect(el.querySelector('lx-page-header')?.textContent).toContain(
      'explore provinces and parish (local), compare trends',
    );
    // Ranked over the coarsest boundary level only, never its parishes.
    const ranked = [...el.querySelectorAll('.rankings li')].map((li) => li.textContent ?? '');
    expect(ranked.map((t) => t.match(/Lowland|Upland|Ash|Elm/)?.[0])).toEqual([
      'Lowland',
      'Upland',
    ]);
    expect(el.textContent).not.toMatch(/count(y|ies)|municipalit|UAT/i);
  });

  it('counts a level’s places by its configured coverage label when there is one', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new ProvincesAndParishes() },
        {
          provide: APP_CONFIG,
          useValue: {
            ...TEST_CONFIG,
            countryContent: {
              levelPlurals: { nuts2: 'Provinces' },
              dashboard: {
                kpis: [],
                rankings: [
                  {
                    ref: { datasetId: 'xx-population', indicatorId: 'population' },
                    title: 'Most people',
                    mode: 'value',
                  },
                ],
                coverageLabels: { lau: 'parishes (local units)' },
              },
            },
          },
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
    expect(el.querySelector('lx-kpi-card .caption')?.textContent?.trim()).toBe(
      '2 provinces · 3 parishes (local units)',
    );
  });
});
