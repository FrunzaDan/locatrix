import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { DatasetInfo, IndicatorConcept } from '../../../interfaces/catalog';
import { BoundaryCollection } from '../../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { ExploreExport } from '../explore-export.service';
import { ExploreComponent } from '../explore.component';
import { ExploreSwipe } from '../swipe/explore-swipe.service';

const INDICATOR = testDataset().indicators[0];

function dataset(id: string, periods: string[], concept?: IndicatorConcept): DatasetInfo {
  return testDataset({
    id,
    title: id,
    periods,
    indicators: [{ ...INDICATOR, id: 'n', name: id, ...(concept ? { concept } : {}) }],
  });
}

const square = (id: string, west: number) => ({
  type: 'Feature' as const,
  id,
  properties: { id, name: id },
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [west, 0],
        [west + 0.4, 0],
        [west + 0.4, 1],
        [west, 1],
        [west, 0],
      ],
    ],
  },
});

/** Testland with shops in 2023 and 2024 and, with `people`, the residents of 2021: North 100, South 900. */
class Shops extends FakeDataSource {
  readonly asked: string[] = [];
  failing = false;

  constructor(people = true) {
    super(
      testCatalog([
        dataset('xx-shops', ['2023', '2024']),
        ...(people ? [dataset('xx-people', ['2021'], 'population.resident')] : []),
      ]),
    );
  }

  override boundaries(): Observable<BoundaryCollection> {
    return of({
      type: 'FeatureCollection',
      features: [square('XX1', 0), square('XX2', 0.5)],
    } as unknown as BoundaryCollection);
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.asked.push(datasetId);
    if (datasetId === 'xx-people' && this.failing) {
      return throwError(() => new Error('no file'));
    }
    const rows: ObservationRow[] =
      datasetId === 'xx-people'
        ? [
            ['n', 'XX1', '2021', 100],
            ['n', 'XX2', '2021', 900],
          ]
        : ['2023', '2024'].flatMap((year): ObservationRow[] => [
            ['n', 'XX1', year, 5],
            ['n', 'XX2', year, 7],
          ]);
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}

async function open(query = '', source = new Shops()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/explore?dataset=xx-shops&indicator=n${query}`, ExploreComponent);
  const stable = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
    }
  };
  await stable();
  const el = harness.routeNativeElement as HTMLElement;
  const page = harness.routeDebugElement!;
  const map = page.query(By.directive(ChoroplethMapComponent))
    .componentInstance as ChoroplethMapComponent;
  // No WebGL in the test: the zoom a started map reports.
  map.zoomChanged.emit(8);
  await stable();
  const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const button = (name: string) =>
    [
      ...el.querySelectorAll<HTMLButtonElement>('lx-explore-draw-bar mat-button-toggle button'),
    ].find((b) => text(b) === name)!;
  return {
    el,
    map,
    page,
    source,
    stable,
    button,
    bar: () => text(el.querySelector('lx-explore-draw-bar')) ?? '',
    notice: () => text(el.querySelector('lx-link-notice [role="status"]')),
    param: () => new URL(TestBed.inject(Router).url, 'http://x').searchParams.get('draw'),
    pick: async (name: string) => {
      button(name).click();
      await stable();
    },
  };
}

describe('Explore draws places as areas or by their people (ADR-0134)', () => {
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

  it('opens with areas and reads no population for it', async () => {
    const page = await open();
    expect(page.map.circles()).toBeNull();
    expect(page.source.asked).not.toContain('xx-people');
    expect(page.param()).toBeNull();
  });

  it('draws circles once asked, says whom they count and when, and keeps it in the address', async () => {
    const page = await open();
    await page.pick('People');
    expect(page.map.circles()!.places).toEqual([
      { id: 'XX1', at: [expect.closeTo(0.2, 6), expect.closeTo(0.5, 6)], people: 100 },
      { id: 'XX2', at: [expect.closeTo(0.7, 6), expect.closeTo(0.5, 6)], people: 900 },
    ]);
    expect(page.map.circles()!.describe('XX2')).toBe('Residents, 2021: 900');
    expect(page.bar()).toContain('Circle area: residents, 2021');
    expect(page.bar()).toContain(
      'The map shows 2024. The nearest population figures are from 2021.',
    );
    expect(page.el.querySelectorAll('lx-explore-draw-bar li').length).toBeGreaterThan(0);
    expect(page.param()).toBe('people');
    await page.pick('Areas');
    expect(page.map.circles()).toBeNull();
    expect(page.param()).toBeNull();
  });

  it('opens from its link, and says a value it does not know', async () => {
    const page = await open('&draw=people');
    expect(page.map.circles()!.places.length).toBe(2);
    expect(page.notice()).toBeNull();
    TestBed.resetTestingModule();
    const bad = await open('&draw=balloons');
    expect(bad.notice()).toContain('“balloons” is not a way to draw the map; showing areas.');
    expect(bad.map.circles()).toBeNull();
    expect(bad.param()).toBeNull();
  });

  it('puts the size legend and the population’s source under a downloaded image', async () => {
    const page = await open('&draw=people');
    const footer = page.page.injector.get(ExploreExport).imageFooter()!;
    expect(footer.layers![0].title).toBe('Circle area: residents, 2021');
    expect(footer.layers![0].marks.length).toBeGreaterThan(0);
    await page.pick('Areas');
    expect(page.page.injector.get(ExploreExport).imageFooter()!.layers).toBeUndefined();
  });

  it('draws areas while two maps are compared, says why, and circles again after', async () => {
    const page = await open('&draw=people');
    const swipe = page.page.injector.get(ExploreSwipe);
    swipe.start();
    await page.stable();
    expect(page.map.circles()).toBeNull();
    expect(page.button('People').disabled).toBe(true);
    expect(page.bar()).toContain('Close the split map to draw places by their people.');
    expect(page.param()).toBe('people');
    swipe.stop();
    await page.stable();
    expect(page.map.circles()).not.toBeNull();
  });

  it('is off with a reason where no population is published', async () => {
    const page = await open('&draw=people', new Shops(false));
    expect(page.button('People').disabled).toBe(true);
    expect(page.bar()).toContain('on this map is not published.');
    expect(page.map.circles()).toBeNull();
  });

  it('says when the population cannot be loaded, and shows areas', async () => {
    const source = new Shops();
    source.failing = true;
    const page = await open('&draw=people', source);
    expect(page.map.circles()).toBeNull();
    expect(page.bar()).toContain('The population could not be loaded, so the map shows areas.');
  });
});
