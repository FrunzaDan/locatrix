import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { CorrelationTemplate } from '../../constants/country-content.constants';
import { GeographyArtifact } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import { LocatrixDataSource } from '../../services/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { AnalyticsComponent } from './analytics.component';

const REGIONS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `XX${n}`);
const base = testDataset().indicators[0];

/**
 * Testland's eight regions with population, doctors and offences recorded (justice, sensitive). Doctors and offences
 * follow the population except Region 2 (well above) and Region 5 (well below), so the trend has places far from it.
 */
class GalleryDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset(),
        testDataset({
          id: 'xx-doctors',
          title: 'Doctors by region',
          indicators: [{ ...base, id: 'doctors', name: 'Doctors' }],
        }),
        testDataset({
          id: 'xx-offences',
          title: 'Offences by region',
          indicators: [
            { ...base, id: 'offences', name: 'Offences recorded', sensitivity: 'justice' },
          ],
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        ...REGIONS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: {},
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const indicator = datasetId.replace('xx-', '');
    const value = (geo: string, i: number, j: number) => {
      if (indicator === 'population') {
        return (i + 1) * 10 + j;
      }
      // Offences: one region far above, so the chart names it (at least two standard deviations from the trend).
      const off =
        indicator === 'offences'
          ? geo === 'XX7'
            ? 30
            : 0
          : geo === 'XX2'
            ? 12
            : geo === 'XX5'
              ? -9
              : 0;
      return (i + 1) * 3 + j + off;
    };
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: REGIONS.flatMap((geo, i) =>
        ['2023', '2024'].map((period, j) => [indicator, geo, period, value(geo, i, j)] as const),
      ),
    });
  }
}

const axis = (datasetId: string, indicatorId: string, period: string) => ({
  ref: { datasetId, indicatorId },
  period,
});

const TEMPLATES: CorrelationTemplate[] = [
  {
    id: 'doctors-people',
    title: 'Doctors and people',
    question: 'Do regions with more people have more doctors?',
    x: axis('xx-population', 'population', '2023'),
    y: axis('xx-doctors', 'doctors', '2023'),
    level: 'nuts3',
    lookFor: 'The regions far from the line.',
    theme: 'health',
  },
  {
    id: 'doctors-later',
    title: 'Doctors a year later',
    question: 'Does the pattern hold in 2024?',
    x: axis('xx-population', 'population', '2024'),
    y: axis('xx-doctors', 'doctors', '2024'),
    level: 'nuts3',
    lookFor: 'Whether the same regions stand out.',
    theme: 'health',
  },
  {
    id: 'offences-people',
    title: 'Offences and people',
    question: 'Are more offences recorded where more people live?',
    x: axis('xx-population', 'population', '2023'),
    y: axis('xx-offences', 'offences', '2023'),
    level: 'nuts3',
    lookFor: 'Where the police record more.',
    theme: 'safety-justice',
  },
  {
    id: 'brasov',
    title: 'A Brașov question',
    question: 'Do doctors follow the people a year later?',
    x: axis('xx-doctors', 'doctors', '2023'),
    y: axis('xx-population', 'population', '2024'),
    level: 'nuts3',
    lookFor: 'Nothing in particular.',
  },
];

describe('Correlation examples gallery and stepping through cases', () => {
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
        { provide: LocatrixDataSource, useValue: new GalleryDataSource() },
        {
          provide: APP_CONFIG,
          useValue: {
            ...TEST_CONFIG,
            countryContent: {
              ...TEST_CONFIG.countryContent,
              correlationTemplates: async () => TEMPLATES,
            },
          },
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
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const router = TestBed.inject(Router);
    const el = harness.routeNativeElement as HTMLElement;
    const panel = () => el.querySelector('lx-correlation-panel')!;
    // The gallery draws its cards only while open.
    const details = panel().querySelector<HTMLDetailsElement>('details.examples')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await stable();
    const text = (selector: string) =>
      [...panel().querySelectorAll(selector)].map((e) =>
        e.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const button = (label: string) =>
      [...panel().querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.includes(label),
      )!;
    const click = async (label: string) => {
      button(label).click();
      await stable();
    };
    const search = async (value: string) => {
      const input = panel().querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await stable();
      return input;
    };
    return {
      el,
      stable,
      panel,
      text,
      button,
      click,
      search,
      param: (name: string) => router.parseUrl(router.url).queryParamMap.get(name),
      cards: () => text('a.example .example-title'),
      current: () => text('a.example[aria-current="true"] .example-title'),
      position: () => text('.stepper .position')[0],
    };
  }

  it('shows the examples as cards with their theme, indicators and badges, and theme chips with counts', async () => {
    const { text, cards } = await open('/analytics?tab=correlation');
    expect(cards()).toEqual([
      'Doctors and people',
      'Doctors a year later',
      'Offences and people',
      'A Brașov question',
    ]);
    // Only themes with examples, in the themes' order, "Other" last.
    expect(text('.theme-chip')).toEqual(['All 4', 'Health 2', 'Safety and justice 1', 'Other 1']);
    expect(text('a.example .example-theme')).toEqual([
      'Health',
      'Health',
      'Safety and justice',
      'Other',
    ]);
    expect(text('a.example .axis').slice(0, 2)).toEqual(['X Population', 'Y Doctors']);
    // Sensitive data is marked on its card (ADR-0048), and only there.
    expect(text('a.example .badge')).toEqual(['Sensitive data']);
    expect(text('.gallery-status [aria-live]')).toEqual(['4 examples']);
  });

  it('steps through the cases with Previous and Next, saying the position, and slides the case in', async () => {
    // Not an example: Y's period differs from every example's.
    const { click, param, position, current, button, text } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2024&level=nuts3',
    );
    expect(position()).toBe('4 examples');
    expect(text('.look-for')).toEqual([]);

    await click('Next example');
    expect(param('x')).toBe('xx-population/population');
    expect(param('y')).toBe('xx-doctors/doctors');
    expect(param('xperiod')).toBe('2023');
    expect(position()).toBe('Example 1 of 4');
    expect(current()).toEqual(['Doctors and people']);
    expect(text('.look-for h3')).toEqual(['Example: Doctors and people']);
    expect(button('Previous example').disabled).toBe(true);

    await click('Next example');
    expect(param('xperiod')).toBe('2024');
    expect(position()).toBe('Example 2 of 4');
    expect(text('.look-for h3')).toEqual(['Example: Doctors a year later']);

    await click('Previous example');
    expect(position()).toBe('Example 1 of 4');
    expect(text('.look-for h3')).toEqual(['Example: Doctors and people']);
  });

  it('steps within the chosen theme, and surprises with another example', async () => {
    const { click, position, current } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2023&level=nuts3',
    );
    expect(position()).toBe('Example 1 of 4');
    await click('Health');
    expect(position()).toBe('Example 1 of 2 in Health');
    await click('Next example');
    expect(current()).toEqual(['Doctors a year later']);
    expect(position()).toBe('Example 2 of 2 in Health');

    vi.spyOn(Math, 'random').mockReturnValue(0);
    await click('Surprise me');
    // The only other example of the theme.
    expect(current()).toEqual(['Doctors and people']);
    vi.restoreAllMocks();
  });

  it('opens the next or previous example with ↑ and ↓ on a card, moving the focus with it', async () => {
    const { panel, stable, current } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2023&level=nuts3',
    );
    const card = (title: string) =>
      [...panel().querySelectorAll<HTMLAnchorElement>('a.example')].find((a) =>
        a.textContent?.includes(title),
      )!;
    card('Doctors and people').focus();
    card('Doctors and people').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    );
    await stable();
    expect(current()).toEqual(['Doctors a year later']);
    expect(document.activeElement).toBe(card('Doctors a year later'));
    card('Doctors a year later').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
    );
    await stable();
    expect(current()).toEqual(['Doctors and people']);
  });

  it('searches the examples as you type, diacritics folded, marking the words found', async () => {
    const { search, cards, text, click, stable, panel } = await open('/analytics?tab=correlation');
    await search('brasov');
    expect(cards()).toEqual(['A Brașov question']);
    expect(text('a.example mark')).toEqual(['Brașov']);
    expect(text('.gallery-status [aria-live]')).toEqual(['1 example']);
    // The indicators' and datasets' names are searched too.
    await search('offences region');
    expect(cards()).toEqual(['Offences and people']);
    // With a theme: both filters together.
    await search('doctors');
    expect(cards()).toHaveLength(3);
    await click('Health');
    expect(cards()).toEqual(['Doctors and people', 'Doctors a year later']);
    await click('Health');

    // Escape clears the search.
    const input = await search('zzz');
    expect(cards()).toEqual([]);
    expect(text('.no-match p')).toEqual(['No example matches “zzz”.']);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await stable();
    expect(cards()).toHaveLength(4);
    expect(panel().querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('');

    await search('zzz');
    await click('Clear search');
    expect(cards()).toHaveLength(4);
  });

  it('lists the places furthest above and below the trend under the chart, linked to their pages', async () => {
    const { panel, text } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-doctors/doctors&yperiod=2023&level=nuts3',
    );
    expect(text('.extremes h4')).toEqual(['Furthest above the trend', 'Furthest below the trend']);
    const sides = panel().querySelectorAll('.extreme-side ol');
    expect(sides).toHaveLength(2);
    const first = (i: number) => sides[i].querySelector('li a') as HTMLAnchorElement;
    expect(first(0).textContent?.trim()).toBe('Region 2');
    expect(first(0).getAttribute('href')).toBe('/places/XX2');
    expect(first(1).textContent?.trim()).toBe('Region 5');
    // Each with its published values.
    expect(sides[0].querySelector('li')?.textContent).toContain('X 20');
  });

  it('never ranks a sensitive indicator: the places the chart names, alphabetically, with no ordering words', async () => {
    const { panel, text } = await open(
      '/analytics?tab=correlation&x=xx-population/population&xperiod=2023&y=xx-offences/offences&yperiod=2023&level=nuts3',
    );
    const headings = text('.extremes h4');
    expect(headings.every((h) => !h?.includes('Furthest'))).toBe(true);
    expect(headings).toEqual(['Above the trend']);
    expect(text('.extremes li a')).toEqual(['Region 7']);
    expect(panel().querySelectorAll('.extremes ol')).toHaveLength(0);
    expect(text('.extremes-note')[0]).toContain('sensitive data is not ranked');
  });
});
