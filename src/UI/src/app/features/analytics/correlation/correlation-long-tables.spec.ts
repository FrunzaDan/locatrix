import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyArtifact } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { AnalyticsComponent } from '../analytics.component';

/** 120 regions, more than a table draws at once: names in one order, X in the opposite one, Y in neither. */
const PLACES = Array.from({ length: 120 }, (_, i) => ({
  id: `XX${i + 1}`,
  name: `Region ${String(i + 1).padStart(3, '0')}`,
  x: 500 - i,
  y: ((i * 37) % 113) + 1,
}));

class LongData extends FakeDataSource {
  constructor() {
    const base = testDataset().indicators[0];
    const dataset = (id: string) =>
      testDataset({
        id: `xx-${id}`,
        title: `Dataset ${id}`,
        geoLevels: ['nuts3'],
        periods: ['2023', '2024'],
        indicators: [{ ...base, id, name: id.toUpperCase(), aggregation: 'none' }],
      });
    super(testCatalog([dataset('x'), dataset('y')]));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...PLACES.map(({ id, name }) => ({
          id,
          countryCode,
          name,
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const id = datasetId.replace('xx-', '');
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: ['2023', '2024'].flatMap((period) =>
        PLACES.map((p) => [id, p.id, period, id === 'x' ? p.x : p.y] as const),
      ),
    });
  }
}

describe('Correlation: tables of more places than are drawn at once', () => {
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

  const url = (period: string) =>
    `/analytics?tab=correlation&x=xx-x/x&xperiod=${period}&y=xx-y/y&yperiod=2024&level=nuts3`;
  const names = PLACES.map((p) => p.name);

  async function open() {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new LongData() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url('2024'), AnalyticsComponent);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await settle();
    return { harness, settle, el: harness.routeNativeElement as HTMLElement };
  }

  const namesOf = (el: Element) =>
    [...el.querySelectorAll('tbody a')].map((a) => a.textContent?.trim());
  const more = (el: Element) => el.querySelector<HTMLButtonElement>('lx-more-rows button');

  async function csvPlaces(el: Element): Promise<number> {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      el.querySelector<HTMLButtonElement>('.table-head button')!.click();
      return (await blobs[0].text()).split('\r\n').filter((l) => l.startsWith('XX')).length;
    } finally {
      vi.restoreAllMocks();
    }
  }

  it('Table view: 50 rows, more on request, sorted over all the places, every place in the CSV', async () => {
    const { el, harness, settle } = await open();
    const table = () => el.querySelector('lx-correlation-table')!;
    expect(namesOf(table())).toEqual(names.slice(0, 50));
    expect(await csvPlaces(table())).toBe(120);

    // The lowest X are the last places by name: none was drawn before.
    const heading = table().querySelectorAll<HTMLElement>('th')[1];
    const sorter = heading.querySelector<HTMLElement>('.mat-sort-header-container') ?? heading;
    sorter.click();
    await settle();
    expect(namesOf(table())).toEqual([...names].reverse().slice(0, 50));
    more(table())!.click();
    await settle();
    expect(namesOf(table())).toEqual([...names].reverse().slice(0, 100));
    more(table())!.click();
    await settle();
    expect(namesOf(table())).toHaveLength(120);
    expect(more(table())).toBeNull();

    // Another period: the first page again.
    await harness.navigateByUrl(url('2023'));
    await settle();
    expect(namesOf(table())).toHaveLength(50);
  });

  it('Above or below the trend: 50 rows, more on request, every place in the CSV', async () => {
    const { el, settle } = await open();
    const section = el.querySelector('lx-correlation-residuals')!;
    const details = section.querySelector('details')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await settle();
    const first = namesOf(section);
    expect(first).toHaveLength(50);
    expect(await csvPlaces(section)).toBe(120);
    more(section)!.click();
    await settle();
    expect(namesOf(section)).toHaveLength(100);
    expect(namesOf(section).slice(0, 50)).toEqual(first);
  });
});
