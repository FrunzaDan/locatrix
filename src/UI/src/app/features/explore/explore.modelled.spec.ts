import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { ModelledDataSource } from '../../testing/modelled-data';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GeoValueTableComponent } from '../../shared/ui/geo-value-table/geo-value-table.component';
import { ExploreComponent } from './explore.component';

/** A modelled indicator in Explore (ADR-0041): its default period, and "Modelled (scenario)" in words everywhere. */
describe('Explore with a modelled indicator', () => {
  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new ModelledDataSource() },
        provideRouter(
          [{ path: 'explore', component: ExploreComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ExploreComponent);
    await harness.fixture.whenStable();
    harness.detectChanges();
    await harness.fixture.whenStable();
    const map = harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
      .componentInstance as ChoroplethMapComponent;
    const table = harness.fixture.debugElement.query(By.directive(GeoValueTableComponent))
      .componentInstance as GeoValueTableComponent;
    return { el: harness.routeNativeElement as HTMLElement, map, table };
  }

  it('opens on the period containing this year, labelled in the legend, tooltip and table', async () => {
    const { map, table } = await open('/explore?dataset=xx-climate&indicator=hot_days_rcp45');
    const year = new Date().getFullYear();
    const expected = year <= 2050 ? '2021' : '2071';
    expect(map.legendTitle()).toContain(expected);
    expect(map.legendTitle()).toContain('Modelled (RCP4.5)');
    expect(map.valueNote()).toBe('Modelled (RCP4.5)');
    expect(table.valueNote()).toBe('Modelled (RCP4.5)');
  });

  it('keeps an observed indicator unlabelled, on its latest period', async () => {
    const { map, table } = await open('/explore?dataset=xx-population&indicator=population');
    expect(map.legendTitle()).toContain('2024');
    expect(map.legendTitle()).not.toContain('Modelled');
    expect(map.valueNote()).toBeNull();
    expect(table.valueNote()).toBeNull();
  });

  it('opens the period a link names, even the last one', async () => {
    const { map } = await open(
      '/explore?dataset=xx-climate&indicator=hot_days_rcp85&period=2071-2100',
    );
    expect(map.legendTitle()).toContain('2071');
    expect(map.legendTitle()).toContain('Modelled (RCP8.5)');
  });
});
