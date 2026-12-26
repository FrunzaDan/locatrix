import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { WrittenView } from '../../../core/stores/country-content';
import { GeoEntity } from '../../../interfaces/geography';
import { TimetableStopsArtifact } from '../../../interfaces/timetable-stops';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import type { SectionView } from '../place-page.views';
import { PlaceTransportComponent, railwaySection } from './place-transport.component';

class StopsSource extends FakeDataSource {
  constructor(private readonly stops: { id: string; rail: number; transit: number }[] | null) {
    super();
  }
  override timetableStops(): Observable<TimetableStopsArtifact> {
    return this.stops
      ? of({
          schemaVersion: 5,
          version: '1',
          countryCode: 'XX',
          levels: [{ level: 'nuts3', places: this.stops }],
        } as unknown as TimetableStopsArtifact)
      : throwError(() => new Error('none'));
  }
}

async function render(stops: { id: string; rail: number; transit: number }[] | null) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: new StopsSource(stops) },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceTransportComponent);
  fixture.componentRef.setInput('place', { id: 'XX1', level: 'nuts3', name: 'North' } as GeoEntity);
  await fixture.whenStable();
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')].map((a) =>
    a.getAttribute('href'),
  );
}

describe('PlaceTransportComponent', () => {
  it('leads to the trains and to the city buses, each only where the place has a stop', async () => {
    expect(await render([{ id: 'XX1', rail: 2, transit: 5 }])).toEqual([
      '/gods-eye?trains=1&place=XX1',
      '/gods-eye?trains=1',
      '/gods-eye?transit=1&place=XX1',
    ]);
  });

  it('shows no city buses for a place with trains only', async () => {
    expect(await render([{ id: 'XX1', rail: 1, transit: 0 }])).toEqual([
      '/gods-eye?trains=1&place=XX1',
      '/gods-eye?trains=1',
    ]);
  });

  it('shows nothing without a stop, and nothing when it is not known', async () => {
    expect(await render([{ id: 'XX2', rail: 1, transit: 0 }])).toEqual([]);
    TestBed.resetTestingModule();
    expect(await render(null)).toEqual([]);
  });
});

describe('railwaySection', () => {
  const section = (id: string, dataset: string) =>
    ({
      id,
      datasets: [{ from: null, rows: [{ row: { dataset: { id: dataset } } }] }],
      children: [],
    }) as unknown as SectionView;
  const counts = {
    figures: [{ id: 'rail-stations', refs: [{ datasetId: 'rail', indicatorId: 'stations' }] }],
  } as unknown as WrittenView;

  it('is the section with the railway figures, or none', () => {
    expect(railwaySection([section('a', 'x'), section('b', 'rail')], counts)).toBe('b');
    expect(railwaySection([section('a', 'x')], counts)).toBeNull();
    expect(railwaySection([section('a', 'x')], undefined)).toBeNull();
  });
});
