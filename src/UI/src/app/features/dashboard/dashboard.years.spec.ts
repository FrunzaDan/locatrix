import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map, Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { yearOf } from '../../core/data/observation-parts';
import { CountryContentArtifact } from '../../interfaces/content';
import {
  ObservationPart,
  ObservationRow,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../interfaces/observations';
import {
  provideFakeData,
  TEST_CONTENT,
  testDataset,
  withContent,
} from '../../testing/fake-data-source';
import { PerYearDataSource } from '../../testing/per-year-data';
import { manifestOutline } from '../../shared/analytics/dataset-outline';
import { periodBefore, periodsAtAnyLevel, tilePeriods } from './dashboard-periods';
import { DashboardComponent } from './dashboard.component';

const REF = { datasetId: 'xx-population', indicatorId: 'population' };
const COLUMNS = ['indicator', 'geo', 'period', 'value', 'flag'] as const;
const LEVEL: Readonly<Record<string, 'country' | 'nuts3'>> = {
  XX: 'country',
  XX1: 'nuts3',
  XX2: 'nuts3',
};

/** Every month from 2020 to June 2024; the country starts in 2021 and the regions miss May 2023. */
const MONTHLY: ObservationRow[] = Array.from({ length: 54 }, (_, i) => {
  const period = `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  const row = (geo: string, value: number): ObservationRow => [
    REF.indicatorId,
    geo,
    period,
    value,
    i % 5 === 0 ? 'p' : null,
  ];
  return [
    ...(period >= '2021' ? [row('XX', 300 + 3 * i)] : []),
    ...(period === '2023-05' ? [] : [row('XX1', 100 + i * i), row('XX2', 200 - i)]),
  ];
}).flat();

/** The same rows as one file, or published per year when `split`; it counts the years fetched. */
class RowsDataSource extends PerYearDataSource {
  constructor(
    private readonly rows: readonly ObservationRow[],
    private readonly split: boolean,
    private readonly breaks = false,
  ) {
    super();
  }

  override catalog() {
    const periods = [...new Set(this.rows.map((r) => r[2]))].sort();
    const flags = [
      { code: 'p', label: 'provisional', count: 1 },
      ...(this.breaks ? [{ code: 'g', label: 'another grid', count: 1, seriesBreak: true }] : []),
    ] as const;
    const base = testDataset({ periods, flags });
    return super.catalog().pipe(map((catalog) => ({ ...catalog, datasets: [base] })));
  }

  override observationsFile(): Observable<ObservationsArtifact | ObservationsManifest> {
    return this.split ? of(manifestOf(this.rows)) : this.observations(REF.datasetId);
  }

  override observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    this.fetchedYears.push(part.year);
    const rows = this.rows.filter((r) => yearOf(r[2]) === part.year);
    return of({ datasetId: manifest.datasetId, year: part.year, columns: COLUMNS, rows });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({ datasetId, version: 'test', columns: COLUMNS, rows: this.rows });
  }
}

function manifestOf(rows: readonly ObservationRow[]): ObservationsManifest {
  const at = (level: string) =>
    [...new Set(rows.filter((r) => LEVEL[r[1]] === level).map((r) => r[2]))].sort();
  return {
    datasetId: REF.datasetId,
    version: 'test',
    columns: COLUMNS,
    parts: [...new Set(rows.map((r) => yearOf(r[2])))].sort().map((year) => ({
      year,
      path: `datasets/xx-population/years/${year}.json`,
      observationCount: rows.filter((r) => yearOf(r[2]) === year).length,
      hash: year,
    })),
    coverage: { [REF.indicatorId]: { country: at('country'), nuts3: at('nuts3') } },
    earlier: {},
  };
}

/** The key figure and the rankings as the page shows them, and the years it fetched. */
async function tiles(rows: readonly ObservationRow[], lag: number, split: boolean, breaks = false) {
  const content: Partial<CountryContentArtifact> = {
    kpis: [{ ...TEST_CONTENT.kpis[0], ref: REF, lag }],
    rankings: [
      { ref: REF, title: { en: 'Highest' }, mode: 'value' },
      { ref: REF, title: { en: 'Fastest growth' }, mode: 'growth', lag },
      { ref: REF, title: { en: 'Fastest decline' }, mode: 'decline', lag },
    ],
  };
  const source = new RowsDataSource(rows, split, breaks);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: withContent(source, content) },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(DashboardComponent);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  return {
    kpi: text('.kpis lx-kpi-card')[0],
    rankings: text('lx-ranking-card article'),
    years: [...new Set(source.fetchedYears)].sort(),
  };
}

describe('Dashboard tiles of a dataset published per year', () => {
  it.each([
    ['a year back, over the year’s end', 12, ['2023', '2024']],
    ['one period back, inside the year', 1, ['2024']],
    ['many years back, the years between not loaded', 40, ['2021', '2024']],
    ['further back than the history', 60, ['2024']],
  ])('show what all the rows give: %s', async (_name, lag, years) => {
    const whole = await tiles(MONTHLY, lag, false);
    const split = await tiles(MONTHLY, lag, true);
    expect(split.kpi).toBe(whole.kpi);
    expect(split.rankings).toEqual(whole.rankings);
    expect(whole.kpi).toContain('Jun 2024');
    expect(whole.rankings).toHaveLength(lag === 60 ? 1 : 3);
    // The movers compare June with June, so they read 2023 too.
    expect(split.years).toEqual([...new Set([...years, '2023'])].sort());
  });

  it('compare with nothing where the lagged period has no value of the place', async () => {
    const rows = MONTHLY.filter((r) => !(r[1] === 'XX' && r[2] === '2023-06'));
    const whole = await tiles(rows, 12, false);
    const split = await tiles(rows, 12, true);
    expect(split).toEqual({ ...whole, years: ['2023', '2024'] });
    expect(whole.kpi).not.toContain('vs');
  });
});

describe('Dashboard tiles across a break in the series', () => {
  /** One value a year; the method changed in 2022. */
  const YEARLY: ObservationRow[] = [2020, 2021, 2022, 2023, 2024].flatMap((year, i) =>
    ['XX', 'XX1', 'XX2'].map((geo, j): ObservationRow => {
      const value = 100 * (j + 1) + i * (j + 3);
      return [REF.indicatorId, geo, String(year), value, year === 2022 ? 'g' : null];
    }),
  );

  it.each([false, true])('give no change and rank none (per year: %s)', async (split) => {
    const { kpi, rankings, years } = await tiles(YEARLY, 3, split, true);
    expect(kpi).toContain('No change given: the method changed in 2022');
    expect(kpi).not.toContain('vs');
    expect(rankings).toHaveLength(1);
    // The years between are read too, for the flag sits there.
    expect(years).toEqual(split ? ['2021', '2022', '2023', '2024'] : []);
  });

  it('compare within the new method, from the year that carries the flag', async () => {
    const { kpi, rankings } = await tiles(YEARLY, 2, true, true);
    expect(kpi).toContain('vs 2022');
    expect(kpi).not.toContain('method');
    expect(rankings).toHaveLength(3);
  });
});

describe('tilePeriods', () => {
  const outline = manifestOutline(manifestOf(MONTHLY));
  const levels = ['country', 'nuts3'] as const;

  it('counts the lag in the periods of every level, as the whole dataset does', () => {
    const { indicatorId } = REF;
    expect(periodsAtAnyLevel(outline, indicatorId, levels)).toHaveLength(54);
    expect(tilePeriods(outline, [{ indicatorId, level: 'nuts3', lag: 14 }], levels)).toEqual([
      '2023-04',
      '2024-06',
    ]);
    expect(tilePeriods(outline, [{ indicatorId, level: 'nuts3', lag: null }], levels)).toEqual([
      '2024-06',
    ]);
    expect(
      tilePeriods(outline, [{ indicatorId: 'other', level: 'nuts3', lag: 1 }], levels),
    ).toEqual([]);
  });

  it('has no period before the first', () => {
    expect(periodBefore(['2023', '2024'], '2024', 1)).toBe('2023');
    expect(periodBefore(['2023', '2024'], '2024', 2)).toBeUndefined();
  });

  it('counts months and quarters on the calendar, also over one the source skipped', () => {
    const months = ['2025-05', '2025-06', '2025-10', '2025-12', '2026-01', '2026-06'];
    expect(periodBefore(months, '2026-06', 12)).toBe('2025-06');
    expect(periodBefore(months, '2026-01', 1)).toBe('2025-12');
    expect(periodBefore(months, '2025-12', 1)).toBeUndefined();
    const quarters = ['2024-Q2', '2024-Q4', '2025-Q1', '2025-Q2'];
    expect(periodBefore(quarters, '2025-Q2', 4)).toBe('2024-Q2');
    expect(periodBefore(quarters, '2025-Q1', 1)).toBe('2024-Q4');
    expect(periodBefore(['2020-2021', '2024-2025'], '2024-2025', 1)).toBe('2020-2021');
  });
});
