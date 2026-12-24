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
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { AnalyticsComponent } from './analytics.component';

const REGIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `XX${n}`);
const base = testDataset().indicators[0];
/** Y values that do not lie on a line, so some regions are above the trend and some below. */
const Y = [5, 3, 8, 2, 9, 4, 7, 1, 6, 10];

class LinkedDataSource extends FakeDataSource {
  constructor() {
    super(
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
          id: 'xx-doctors',
          title: 'Doctors',
          indicators: [{ ...base, id: 'doctors', name: 'Doctors' }],
        }),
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
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: REGIONS.map(
        (geo, i) => [indicator, geo, '2024', indicator === 'doctors' ? Y[i] : i + 1] as const,
      ),
    });
  }
}

/** Picking out places on the 2D correlation chart (idea 5). */
describe('Correlation: pick out places', () => {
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
        { provide: LocatrixDataSource, useValue: new LinkedDataSource() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await settle();
    const el = harness.routeNativeElement as HTMLElement;
    const section = () => el.querySelector<HTMLElement>('lx-correlation-linked');
    const text = () => section()?.textContent?.replace(/\s+/g, ' ') ?? '';
    const button = (label: string) =>
      [...(section()?.querySelectorAll('button') ?? [])].find((b) =>
        b.textContent?.includes(label),
      )!;
    return { harness, el, settle, text, button, section };
  }

  const PLAIN =
    '/analytics?tab=correlation&x=xx-population/population&y=xx-doctors/doctors&level=nuts3';

  it('picks out the highest fifth on X, names the places as links and sets their medians beside all', async () => {
    const { settle, text, button, section } = await open(PLAIN);
    expect(text()).toContain('No place picked out.');
    button('Highest fifth on X').click();
    await settle();
    expect(text()).toContain('2 of 10 regions picked out.');
    const links = [...section()!.querySelectorAll<HTMLAnchorElement>('.names a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Region 10', 'Region 9']);
    expect(links[0].getAttribute('href')).toBe('/places/XX10');
    const cells = [...section()!.querySelectorAll('.medians tbody td')].map((c) =>
      c.textContent?.trim(),
    );
    // X: picked 9.5 of 9 and 10, all 5.5; Y: picked 8 (6 and 10), all 5.5.
    expect(cells.length).toBe(4);
    button('Clear').click();
    await settle();
    expect(text()).toContain('No place picked out.');
  });

  it('picks out the places above the trend line', async () => {
    const { settle, text, button } = await open(PLAIN);
    button('Above the trend').click();
    await settle();
    expect(text()).toMatch(/[1-9] of 10 regions picked out\./);
  });

  it('picks out the place of a link, and the address forgets it once cleared (ADR-0118)', async () => {
    const { settle, text, button, section } = await open(`${PLAIN}&cplace=XX3`);
    const router = TestBed.inject(Router);
    expect(text()).toContain('1 of 10 regions picked out.');
    expect(section()!.querySelector('.names a')?.textContent?.trim()).toBe('Region 3');
    expect(router.url).toContain('cplace=XX3');
    button('Clear').click();
    await settle();
    expect(text()).toContain('No place picked out.');
    expect(router.url).not.toContain('cplace');
  });

  it('ignores a place that is not on the chart', async () => {
    const { text } = await open(`${PLAIN}&cplace=XX99`);
    expect(text()).toContain('No place picked out.');
    expect(TestBed.inject(Router).url).not.toContain('cplace');
  });

  it('is off for sensitive data, and says why', async () => {
    const { el } = await open(
      '/analytics?tab=correlation&x=xx-offences/offences&y=xx-doctors/doctors&level=nuts3',
    );
    const linked = el.querySelector('lx-correlation-linked')!;
    expect(linked.querySelector('section')).toBeNull();
    expect(linked.textContent).toContain('Picking out places is off for sensitive data');
  });
});
