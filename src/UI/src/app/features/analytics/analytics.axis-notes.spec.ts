import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { ImageExportComponent } from '../../shared/export/image-export/image-export.component';
import { AnalyticsComponent } from './analytics.component';

const REGIONS = [1, 2, 3, 4, 5].map((n) => `XX${n}`);
const base = testDataset().indicators[0];

/** Testland with population, offences recorded (justice) and grants paid (money basis `paid`) per region. */
function notedCatalog(edit: (catalog: Catalog) => Catalog): Catalog {
  return edit(
    testCatalog([
      testDataset(),
      testDataset({
        id: 'xx-offences',
        title: 'Offences',
        indicators: [
          { ...base, id: 'offences', name: 'Offences recorded', sensitivity: 'justice' },
        ],
      }),
      testDataset({
        id: 'xx-grants',
        title: 'Grants',
        indicators: [
          { ...base, id: 'grants', name: 'Grants paid', unit: 'lei', moneyBasis: 'paid' },
        ],
      }),
    ]),
  );
}

class NotedDataSource extends FakeDataSource {
  constructor(edit: (catalog: Catalog) => Catalog = (c) => c) {
    super(notedCatalog(edit));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...REGIONS.map((id, i) => ({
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
    const indicator = datasetId.replace('xx-', '');
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: REGIONS.flatMap((geo, i) =>
        ['2023', '2024'].map(
          (period, j) => [indicator, geo, period, (i + 1) * (indicator.length + j)] as const,
        ),
      ),
    });
  }
}

/** The correlation panel says its axes' notes on the screen, in the CSV and under the PNG (wave 16). */
describe('Correlation axis notes', () => {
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

  async function open(url: string, source = new NotedDataSource()) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
    return harness;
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

  const JUSTICE = [
    'X: Counts recorded by the police and courts measure their activity, not how much crime there is. Not ranked.',
    'X: An indictment is not a conviction.',
  ];
  const MONEY = [
    'Y: Paid in the period',
    "Y: A programme's money is not a measure of need or of wrongdoing.",
  ];

  it('says each axis note on the screen, in the CSV and in the PNG footer, with the sources', async () => {
    const harness = await open(
      '/analytics?tab=correlation&x=xx-offences/offences&y=xx-grants/grants',
    );
    const el = harness.routeNativeElement as HTMLElement;
    const shown = [...el.querySelectorAll('lx-correlation-panel .axis-note')].map((n) =>
      n.textContent?.trim(),
    );
    expect(shown).toEqual([...JUSTICE, ...MONEY]);

    const notes = (await csvLines(el)).filter((l) => l.startsWith('#,'));
    for (const line of [...JUSTICE, ...MONEY]) {
      expect(notes.some((n) => n.includes(line))).toBe(true);
    }
    expect(notes.join('\n')).toContain('Dataset “Offences” (xx-offences)');
    expect(notes.join('\n')).toContain('Dataset “Grants” (xx-grants)');

    const footer = harness.fixture.debugElement
      .query(By.directive(ImageExportComponent))
      .componentInstance.footer();
    expect(footer.caveats).toEqual([...JUSTICE, ...MONEY]);
    expect(footer.attributions.length).toBeGreaterThan(0);
  });

  it('names every axis that shares a note on the 3D tab, and none for a plain indicator', async () => {
    const harness = await open(
      '/analytics?tab=correlation3d&x=xx-population/population&y=xx-grants/grants&z=xx-offences/offences',
    );
    const el = harness.routeNativeElement as HTMLElement;
    const shown = [...el.querySelectorAll('lx-correlation-panel .axis-note')].map((n) =>
      n.textContent?.trim(),
    );
    expect(shown).toEqual([...MONEY, ...JUSTICE.map((l) => l.replace('X:', 'Z:'))]);
  });

  it("opens the 3D tab on the country's featured indicators, never on a justice one first (wave 16)", async () => {
    const featured = new NotedDataSource((c) => ({
      ...c,
      countries: [
        {
          ...c.countries[0],
          featured: {
            kpis: [{ datasetId: 'xx-grants', indicatorId: 'grants', label: 'Grants', lag: 1 }],
            rankings: [
              {
                datasetId: 'xx-offences',
                indicatorId: 'offences',
                title: 'Offences',
                mode: 'value',
              },
              {
                datasetId: 'xx-population',
                indicatorId: 'population',
                title: 'People',
                mode: 'value',
              },
            ],
          },
        },
      ],
    }));
    await open('/analytics?tab=correlation3d', featured);
    const router = TestBed.inject(Router);
    const param = (name: string) => router.parseUrl(router.url).queryParamMap.get(name);
    expect(param('x')).toBe('xx-grants/grants');
    expect(param('y')).toBe('xx-population/population');
    expect(param('z')).toBe('xx-offences/offences');
  });
});
