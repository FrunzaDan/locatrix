import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyArtifact, GeoLevel } from '../../interfaces/geography';
import { TwinsArtifact } from '../../interfaces/twins';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { AnalyticsComponent } from './analytics.component';

/** Testland with twelve regions; twins are published by region. */
class TwinsSource extends FakeDataSource {
  readonly asked: GeoLevel[] = [];

  constructor() {
    super(testCatalog([testDataset({ geoLevels: ['country', 'nuts3'] })]));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...Array.from({ length: 12 }, (_, i) => ({
          id: `XX${i + 1}`,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override twins(countryCode: string, level: GeoLevel): Observable<TwinsArtifact> {
    this.asked.push(level);
    return level === 'nuts3'
      ? of({
          countryCode,
          level,
          startYear: 2010,
          basis: [],
          places: [],
        } as unknown as TwinsArtifact)
      : throwError(() => new Error('none'));
  }
}

async function open(url: string) {
  const source = new TwinsSource();
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Manual,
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
  const harness = await RouterTestingHarness.create(url);
  for (let i = 0; i < 6; i++) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  return { harness, source, el: harness.routeNativeElement as HTMLElement };
}

const link = (el: HTMLElement) => el.querySelector('.twins-link a')?.getAttribute('href') ?? null;

describe('AnalyticsComponent: the link to the places that started alike', () => {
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

  it('shows on Compare for a place whose level has twins', async () => {
    const { el } = await open('/analytics?places=XX2,XX3');
    expect(link(el)).toBe('/places/XX2?twins=1');
  });

  it('shows neither for the country, which has none, nor asks for its file', async () => {
    const { el, source } = await open('/analytics?places=XX');
    expect(link(el)).toBeNull();
    expect(source.asked).toEqual([]);
  });

  it('shows on no other tab, though the places stay in the address', async () => {
    const { el } = await open('/analytics?tab=links&places=XX2');
    expect(link(el)).toBeNull();
  });
});

describe('AnalyticsComponent: a tab whose code loads apart', () => {
  it.each(['gaps', 'clusters', 'standouts', 'relations'])(
    'says %s is loading, and that it could not be loaded',
    async (tab) => {
      const { harness, el } = await open(`/analytics?tab=${tab}`);
      const [block] = await harness.fixture.getDeferBlocks();
      expect(el.querySelector('lx-view-state')?.textContent).toContain('Loading');
      await block.render(DeferBlockState.Error);
      expect(el.querySelector('[role="alert"]')?.textContent).toContain(
        'This tab could not be loaded. Reload the page to try again.',
      );
    },
  );
});
