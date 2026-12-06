import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { DashboardComponent } from './dashboard.component';

/** The featured population turned into a projection: no KPI, no movers, and its tile says so (ADR-0041). */
class ModelledPopulation extends FakeDataSource {
  constructor(kind?: 'modelled') {
    super(
      testCatalog([
        testDataset({
          category: 'demography',
          periods: ['2021-2050', '2071-2100'],
          indicators: [
            {
              ...testDataset().indicators[0],
              ...(kind ? { kind, scenario: 'RCP4.5' } : {}),
            },
          ],
        }),
      ]),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2021-2050', 300],
        ['population', 'XX', '2071-2100', 250],
        ['population', 'XX1', '2021-2050', 100],
        ['population', 'XX1', '2071-2100', 90],
        ['population', 'XX2', '2021-2050', 200],
        ['population', 'XX2', '2071-2100', 160],
      ],
    });
  }
}

async function render(source: FakeDataSource): Promise<HTMLElement> {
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

describe('DashboardComponent with a modelled indicator', () => {
  it('shows no KPI and no movers for it, and its category tile says it includes modelled data', async () => {
    const el = await render(new ModelledPopulation('modelled'));
    // Only the coverage tile, never one for the modelled population.
    expect(el.querySelectorAll('lx-kpi-card').length).toBe(1);
    expect(el.querySelector('.kpis')?.textContent).not.toContain('Population');
    expect(el.querySelectorAll('.movers article').length).toBe(0);
    const tile = el.querySelector('.tiles .tile')?.textContent ?? '';
    expect(tile).toContain('Includes modelled data');
    expect(tile).not.toContain('Latest period');
  });

  it('shows the same indicator observed as before', async () => {
    const el = await render(new ModelledPopulation());
    expect(el.querySelectorAll('.movers article').length).toBe(1);
    expect(el.querySelector('.kpis')?.textContent).toContain('Population');
    expect(el.querySelector('.tiles .tile')?.textContent).not.toContain('Includes modelled data');
  });
});
