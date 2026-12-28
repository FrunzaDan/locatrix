import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  publishedExamples,
  testCatalog,
  testDataset,
  withContent,
} from '../../testing/fake-data-source';
import { CorrelationTemplate } from '../../core/config/country-content.constants';
import { AnalyticsComponent } from './analytics.component';

const REGIONS = [1, 2, 3, 4, 5].map((n) => `XX${n}`);
const base = testDataset().indicators[0];

/** Values of region i (1–5): A and B of a computed axis, a zero area in regions 4 and 5. */
const VALUES: Record<string, (i: number) => number> = {
  population: (i) => 100 * i,
  voters: (i) => 50 * i + i * i,
  area: (i) => (i >= 4 ? 0 : 10 * i),
  offences: (i) => 3 * i,
  group: (i) => 7 * i + 1,
};

const dataset = (id: string, name: string, extra: object = {}) =>
  testDataset({
    id: `xx-${id}`,
    title: name,
    indicators: [{ ...base, id, name, ...extra }],
  });

/** Testland: population, voters, area (km², 0 in two regions), offences (justice), a census group (identity). */
class ComputedDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset(),
        dataset('voters', 'Voters'),
        dataset('area', 'Area', { unit: 'km2' }),
        dataset('offences', 'Offences recorded', { sensitivity: 'justice' }),
        dataset('group', 'Group members', { sensitivity: 'identity' }),
      ]),
    );
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...REGIONS.map((id, i) => ({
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
    const indicator = datasetId.replace('xx-', '');
    const value = VALUES[indicator];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: REGIONS.flatMap((geo, i) =>
        ['2023', '2024'].map(
          (period, j) => [indicator, geo, period, value(i + 1) + j * (i + 1)] as const,
        ),
      ),
    });
  }
}

/** An example with a computed X (voters per resident) and one with X as a % change (ADR-0092). */
const TEMPLATES: CorrelationTemplate[] = [
  {
    id: 'voters-per-resident',
    theme: 'civic',
    title: 'Voters per resident',
    question: 'Are there more voters than residents?',
    x: {
      ref: { datasetId: 'xx-voters', indicatorId: 'voters' },
      period: '2024',
      combine: { op: 'over', with: { datasetId: 'xx-population', indicatorId: 'population' } },
    },
    y: { ref: { datasetId: 'xx-area', indicatorId: 'area' }, period: '2024' },
    level: 'nuts3',
    lookFor: 'Regions above one.',
  },
  {
    id: 'voters-change',
    title: 'Voters, change',
    question: 'Did voters grow where people did?',
    x: { ref: { datasetId: 'xx-voters', indicatorId: 'voters' }, period: '2024' },
    xFrom: '2023',
    y: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2024' },
    level: 'nuts3',
    lookFor: 'The steepest growth.',
  },
];

/** Computed axes on the correlation tabs (ADR-0092): values, labels, notices, CSV and examples. */
describe('Correlation computed axes', () => {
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

  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        {
          provide: LocatrixDataSource,
          useValue: withContent(
            new ComputedDataSource(),
            {},
            publishedExamples({ correlations: TEMPLATES }),
          ),
        },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    const stable = async () => {
      for (let i = 0; i < 4; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const router = TestBed.inject(Router);
    const el = harness.routeNativeElement as HTMLElement;
    const text = (selector: string) =>
      [...el.querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
    return {
      el,
      stable,
      text,
      param: (name: string) => router.parseUrl(router.url).queryParamMap.get(name),
      notice: () => el.querySelector('.link-notice')?.textContent?.replace(/\s+/g, ' ') ?? '',
    };
  }

  async function csvLines(el: HTMLElement): Promise<string[]> {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      el.querySelector<HTMLButtonElement>('lx-correlation-panel .table-head button')!.click();
      return (await blobs[0].text()).replace('﻿', '').split('\r\n');
    } finally {
      vi.restoreAllMocks();
    }
  }

  const VOTERS_OVER =
    '/analytics?tab=correlation&x=xx-voters/voters&xperiod=2024&xop=over&xwith=xx-population/population' +
    '&y=xx-group/group&yperiod=2024&level=nuts3';

  it('computes X as A ÷ B, says the formula, credits B and writes both inputs into the CSV', async () => {
    const { el, text, param } = await open(VOTERS_OVER);
    expect([param('xop'), param('xwith')]).toEqual(['over', 'xx-population/population']);
    // B's period follows A's while it is the default: left out of the link.
    expect(param('xwithperiod')).toBeNull();
    expect(text('.axis-combine .option-hint')).toContain(
      'Computed in the browser from published values: Voters (2024) ÷ Population (2024), for each place.',
    );
    expect(text('.axis-combine lx-source-chip').length).toBe(1);

    const lines = await csvLines(el);
    expect(lines[0]).toContain('Voters ÷ Population (2024) [ratio]');
    expect(lines[0]).toContain('Voters (2024) [persons]');
    expect(lines[0]).toContain('Population (2024) [persons]');
    // Region 2 in 2024: voters 50·2 + 4 + 2 = 106, population 200 + 2 = 202.
    const row = lines.find((l) => l.startsWith('XX2,'))!;
    expect(row.split(',').slice(2, 3).map(Number)[0]).toBeCloseTo(106 / 202, 10);
    expect(row).toContain(',106,202');
    expect(lines.join('\n')).toContain(
      'X axis: Computed in the browser from published values: Voters (2024) ÷ Population (2024), for each place. (A ÷ B; A = xx-voters/voters, B = xx-population/population); left out: 0 places with only one of the two values, 0 places where B is 0',
    );
  });

  it('leaves out places where B is 0 and says how many', async () => {
    const { text, param } = await open(
      // Area is 0 in regions 4 and 5 in 2023.
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&xop=share&xwith=xx-area/area' +
        '&y=xx-voters/voters&yperiod=2024&level=nuts3',
    );
    expect(param('xop')).toBe('share');
    expect(text('.axis-combine .option-hint')).toContain('Left out: 2 places where B is 0.');
  });

  it('keeps B’s own period from the link, and falls back with a notice when B lacks it', async () => {
    const kept = await open(`${VOTERS_OVER}&xwithperiod=2023`);
    expect(kept.param('xwithperiod')).toBe('2023');
    expect(kept.text('.axis-combine .option-hint')).toContain(
      'Computed in the browser from published values: Voters (2024) ÷ Population (2023), for each place.',
    );
    TestBed.resetTestingModule();
    const missing = await open(`${VOTERS_OVER}&xwithperiod=1999`);
    expect(missing.param('xwithperiod')).toBeNull();
    expect(missing.notice()).toContain(
      'Population has no region values for “1999”; showing 2024 instead.',
    );
  });

  it('says why an unknown operation or a difference of two units is not used', async () => {
    const unknown = await open(VOTERS_OVER.replace('xop=over', 'xop=times'));
    expect(unknown.param('xop')).toBeNull();
    expect(unknown.param('xwith')).toBeNull();
    expect(unknown.notice()).toContain(
      '“times” is not an operation the X axis can compute (minus, over or share); it shows its own indicator.',
    );
    TestBed.resetTestingModule();
    const units = await open(
      VOTERS_OVER.replace('xop=over', 'xop=minus').replace(
        'xx-population/population',
        'xx-area/area',
      ),
    );
    expect(units.notice()).toContain(
      'Voters and Area are in different units, so the X axis cannot show their difference; it shows Voters.',
    );
  });

  it('never offers B that would pair justice with identity data (ADR-0048)', async () => {
    const { param, notice } = await open(
      '/analytics?tab=correlation&x=xx-group/group&xperiod=2024&xop=share&xwith=xx-offences/offences' +
        '&y=xx-voters/voters&yperiod=2024&level=nuts3',
    );
    expect(param('xwith')).toBe('xx-population/population');
    expect(notice()).toContain(
      '“xx-offences/offences” is not an available second indicator for the X axis',
    );
  });

  it('grades a ratio set against its own denominator as true by definition', async () => {
    const { text } = await open(VOTERS_OVER.replace('xx-group/group', 'xx-population/population'));
    expect(text('.evidence-block .check[data-status="fail"]').join(' ')).toContain(
      'Both are computed from a shared published indicator.',
    );
  });

  it('turns the lag off while an axis is computed', async () => {
    const { param, notice } = await open(`${VOTERS_OVER}&lag=-1`);
    expect(param('lag')).toBeNull();
    expect(notice()).toContain(
      'A lag is not available while an axis is computed from two indicators.',
    );
  });

  it('opens an example with a computed axis or a % change of X, and recognises it from its link', async () => {
    const computed = await open(VOTERS_OVER.replace('xx-group/group', 'xx-area/area'));
    expect(computed.text('.look-for')[0]).toContain('What to look for: Regions above one.');
    TestBed.resetTestingModule();
    const change = await open(
      '/analytics?tab=correlation&x=xx-voters/voters&xperiod=2024&xfrom=2023' +
        '&y=xx-population/population&yperiod=2024&level=nuts3',
    );
    expect(change.text('.look-for')[0]).toContain('What to look for: The steepest growth.');
  });
});
