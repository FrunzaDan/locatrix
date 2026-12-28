import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { map, Observable, of } from 'rxjs';
import { Catalog, IndicatorConcept } from '../../interfaces/catalog';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData, testDataset } from '../../testing/fake-data-source';
import { ProvincesAndParishes } from '../../testing/other-levels';
import { ExploreComponent } from './explore.component';

const sum = (id: string, name: string, concept?: IndicatorConcept) => ({
  ...testDataset().indicators[0],
  id,
  name,
  ...(concept ? { concept } : {}),
});

/**
 * Testland by province and parish (ADR-0057): spending (a sum) by province and parish, a resident population by
 * province only, and the population by domicile of `ProvincesAndParishes` by province and parish.
 */
class SpendingAndPopulations extends ProvincesAndParishes {
  constructor(private readonly withParishPopulation = true) {
    super();
  }

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((base) => {
        const population = base.datasets[0];
        return {
          ...base,
          datasets: [
            testDataset({
              id: 'xx-spend',
              title: 'Spending',
              geoLevels: ['country', 'nuts2', 'lau'],
              indicators: [sum('spend', 'Spending')],
              observationsPath: 'datasets/xx-spend/observations.json',
            }),
            testDataset({
              id: 'xx-regional',
              title: 'Regional population',
              geoLevels: ['country', 'nuts2'],
              indicators: [sum('population', 'Residents', 'population.resident')],
              observationsPath: 'datasets/xx-regional/observations.json',
            }),
            ...(this.withParishPopulation
              ? [
                  {
                    ...population,
                    indicators: [
                      { ...population.indicators[0], concept: 'population.domicile' as const },
                    ],
                  },
                ]
              : []),
          ],
        };
      }),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    if (datasetId === 'xx-population') {
      return super.observations(datasetId);
    }
    const values: [string, number][] =
      datasetId === 'xx-spend'
        ? [
            ['XX', 3000],
            ['P1', 1600],
            ['P2', 1400],
            ['X_1', 400],
            ['X_2', 1200],
            ['X_3', 1400],
          ]
        : [
            ['XX', 310],
            ['P1', 150],
            ['P2', 160],
          ];
    const indicator = datasetId === 'xx-spend' ? 'spend' : 'population';
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: values.map(([geo, v]): ObservationsArtifact['rows'][number] => [
        indicator,
        geo,
        '2024',
        v,
      ]),
    });
  }
}

async function open(url: string, dataSource: LocatrixDataSource) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: dataSource },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, ExploreComponent);
  for (let i = 0; i < 3; i++) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  return {
    el: harness.routeNativeElement as HTMLElement,
    page: () => harness.routeDebugElement!.componentInstance as ExploreComponent,
  };
}

describe("Explore's drill-down per inhabitant (ADR-0057)", () => {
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
  const link =
    '/explore?dataset=xx-spend&indicator=spend&period=2024&values=capita&pop=xx-regional/population' +
    '&level=nuts2&place=P1&tab=uat';
  const rows = (page: () => ExploreComponent) =>
    (page()['drill']().rows as { id: string; value: number | null }[]).map((r) => [r.id, r.value]);
  const drillNotice = (el: HTMLElement) => el.querySelector('.drill-notice')?.textContent?.trim();

  it('divides the parishes by their own population when the one chosen is by province only, and says so', async () => {
    const { el, page } = await open(link, new SpendingAndPopulations());
    // The map keeps the population chosen: P1 1600 / 150.
    expect(page()['viewed']()?.values().get('P1')).toBeCloseTo(1600 / 150);
    // The parishes (2024 by domicile: Ash 50, Elm 70) are not "–".
    expect(rows(page)).toEqual([
      ['X_1', 8],
      ['X_2', 1200 / 70],
    ]);
    expect(drillNotice(el)).toBe(
      'Residents (Regional population) is not published for these places; they are divided by their own Population (Population by region).',
    );
  });

  it('compares the parishes with the average parish, not with the average province', async () => {
    const { page } = await open(
      '/explore?dataset=xx-spend&indicator=spend&period=2024&level=nuts2&place=P1&tab=uat',
      new SpendingAndPopulations(),
    );
    expect(page()['scale']().reference?.value).toBe(1500); // P1 1600, P2 1400
    // Every parish of the country (400, 1200, 1400), also the one outside the selected province.
    expect(page()['drill']().reference?.value).toBe(1000);
  });

  it('says why the parishes cannot be divided when no population is published for them', async () => {
    const { el, page } = await open(link, new SpendingAndPopulations(false));
    expect(rows(page)).toEqual([
      ['X_1', 400],
      ['X_2', 1200],
    ]);
    expect(drillNotice(el)).toBe(
      'No population is published for these places, so they cannot be divided by Residents (Regional population) or any other population.',
    );
  });
});
