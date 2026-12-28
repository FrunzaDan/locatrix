import { Component, signal } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { map, NEVER, Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { iconPath, loadMoreIcons } from '../../../core/config/icon-loader';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { PageTabsService } from '../../../core/stores/page-tabs.service';
import { GeoEntity, GeographyArtifact } from '../../../interfaces/geography';
import { FakeDataSource, TEST_CONFIG, testDataset } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { TEST_KNOWLEDGE } from '../../../testing/test-knowledge';
import { CommandPaletteComponent } from './command-palette.component';

@Component({ template: '' })
class StubPageComponent {}

/** Testland's regions and municipalities (two "Florești"), a jobs dataset, populations with their concept. */
class PaletteDataSource extends FakeDataSource {
  geographyRequests = 0;

  constructor() {
    const catalog = placeCatalog();
    const country = catalog.countries[0];
    super({
      ...catalog,
      categories: [
        ...(catalog.categories ?? []),
        { id: 'labour', name: 'Labour market', parent: 'economy' },
      ],
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
        },
      ],
      datasets: [
        ...catalog.datasets.map((d) =>
          d.id === 'xx-population'
            ? {
                ...d,
                indicators: d.indicators.map((i) => ({
                  ...i,
                  concept: 'population.resident' as const,
                })),
              }
            : d,
        ),
        testDataset({
          id: 'xx-jobs',
          title: 'Registered jobless',
          category: 'labour',
          tags: ['unemployment'],
          periods: ['2019', '2024'],
          indicators: [
            {
              id: 'rate',
              name: 'Unemployment rate',
              unit: 'percent',
              aggregation: 'none',
              decimals: 1,
              derivedLevels: [],
            },
          ],
        }),
      ],
    });
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    this.geographyRequests++;
    const lau = (id: string, name: string, parentId: string): GeoEntity => ({
      id,
      countryCode,
      name,
      level: 'lau',
      parentId,
    });
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX' },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX' },
        lau('XX_11', 'Florești', 'XX1'),
        lau('XX_21', 'Florești', 'XX2'),
        lau('XX_12', 'Northfield', 'XX1'),
      ],
    });
  }
}

/** Provides tabs as a page with tabs does. */
@Component({ template: '' })
class TabsPageComponent {
  constructor() {
    TestBed.inject(PageTabsService).provide(
      signal([
        {
          id: 'data',
          label: 'Data and sources',
          link: { commands: ['/places', 'XX1'], queryParams: { tab: 'data' } },
        },
      ]),
    );
  }
}

/** Lets the page draw without waiting for the places, which never arrive here (`whenStable()` would wait for them). */
async function draw(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

describe('CommandPaletteComponent', () => {
  let fixture: ComponentFixture<CommandPaletteComponent>;
  let el: HTMLElement;
  let router: Router;
  let matchMedia: typeof window.matchMedia;
  const close = vi.fn();

  async function render(
    wide = false,
    source = new PaletteDataSource(),
    settled: () => Promise<unknown> = () => fixture.whenStable(),
  ): Promise<void> {
    window.matchMedia = ((query: string) => ({
      matches: wide,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    await TestBed.configureTestingModule({
      imports: [CommandPaletteComponent],
      providers: [
        provideRouter([{ path: '**', component: StubPageComponent }]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: source },
        { provide: DialogRef, useValue: { close } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CommandPaletteComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    router = TestBed.inject(Router);
    await settled();
  }

  beforeEach(() => {
    localStorage.removeItem('lx-recent');
    close.mockClear();
    matchMedia = window.matchMedia;
  });

  afterEach(() => {
    el?.remove();
    window.matchMedia = matchMedia;
  });

  const input = () => el.querySelector<HTMLInputElement>('input')!;

  async function type(
    text: string,
    settled: () => Promise<unknown> = () => fixture.whenStable(),
  ): Promise<void> {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    await settled();
  }

  async function key(name: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    input().dispatchEvent(event);
    await fixture.whenStable();
    return event;
  }

  /** Each group's heading and its options' accessible names, as shown. */
  function shown(): { label: string; options: string[] }[] {
    return [...el.querySelectorAll('[role="group"]')].map((g) => ({
      label: g.querySelector('.group-label')?.textContent?.trim() ?? '',
      options: [...g.querySelectorAll('[role="option"]')].map(nameOf),
    }));
  }

  const active = () => document.getElementById(input().getAttribute('aria-activedescendant') ?? '');

  /**
   * An option's accessible name as the browser builds it: the text of its parts (flex items, joined by a space) without
   * what is hidden from screen readers.
   */
  function nameOf(option: Element | null): string {
    const copy = option?.cloneNode(true) as Element | undefined;
    copy?.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
    return [...(copy?.children ?? [])]
      .map((part) => (part.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((text) => text.length > 0)
      .join(' ');
  }

  it('shows what each result is about, and loads nothing for it', async () => {
    const source = new PaletteDataSource();
    await render(false, source);
    await loadMoreIcons();
    const requests = source.geographyRequests;
    const iconOf = (name: string) =>
      [...el.querySelectorAll('[role="option"]')]
        .find((o) => nameOf(o).startsWith(name))
        ?.querySelector('.option-icon');
    await type('unemployment');
    expect(iconOf('Unemployment rate')?.getAttribute('aria-hidden')).toBe('true');
    // No word of "rate" is a picture: the category's (labour); so for the dataset.
    expect(iconOf('Unemployment rate')?.querySelector('path')?.getAttribute('d')).toBe(
      iconPath('work'),
    );
    expect(iconOf('Registered jobless')?.querySelector('path')?.getAttribute('d')).toBe(
      iconPath('work'),
    );
    await type('north');
    expect(iconOf('North')?.querySelector('path')?.getAttribute('d')).toBe(iconPath('location_on'));
    expect(source.geographyRequests).toBe(requests);
  });

  it('is a labelled combobox over a listbox of labelled groups', async () => {
    await render();
    const field = input();
    expect(el.querySelector(`label[for="${field.id}"]`)?.textContent).toBe(
      'Search places, data and pages',
    );
    expect(field.getAttribute('role')).toBe('combobox');
    expect(field.getAttribute('aria-controls')).toBe('lx-palette-list');
    expect(el.querySelector('#lx-palette-list')?.getAttribute('role')).toBe('listbox');
    const group = el.querySelector('[role="group"]')!;
    expect(document.getElementById(group.getAttribute('aria-labelledby')!)).not.toBeNull();
    expect(active()?.getAttribute('aria-selected')).toBe('true');
  });

  it('offers the pages and the recent choices while empty, and clears the recent ones', async () => {
    localStorage.setItem(
      'lx-recent',
      JSON.stringify([
        { kind: 'indicator', id: 'xx-jobs/rate' },
        { kind: 'category', id: 'labour' },
        { kind: 'dataset', id: 'gone' },
      ]),
    );
    await render();
    const groups = shown();
    expect(groups.map((g) => g.label)).toEqual(['Recent', 'Pages']);
    expect(groups[0].options).toEqual([
      'Unemployment rate Registered jobless',
      'Labour market Economy · 1 dataset',
      'Clear recent',
    ]);
    expect(groups[1].options).toContain('Explore');
    // Up from the first result wraps to the last.
    await key('ArrowUp');
    expect(active()?.textContent).toContain('Data operations');
    // Page Up: the first page; up from it, the last recent option.
    await key('PageUp');
    expect(active()?.textContent).toContain('Dashboard');
    await key('ArrowUp');
    expect(nameOf(active())).toBe('Clear recent');
    await key('Enter');
    expect(localStorage.getItem('lx-recent')).toBeNull();
    expect(shown().map((g) => g.label)).toEqual(['Pages']);
  });

  it('names places with their level and parent, coarse first, ignoring diacritics, and marks the match', async () => {
    await render();
    await type('NOR');
    expect(shown()).toEqual([
      { label: 'Places', options: ['North Region', 'Northfield Municipality · North'] },
    ]);
    expect(el.querySelector('[role="option"] mark')?.textContent).toBe('Nor');
    await type('floresti');
    expect(shown()[0].options).toEqual([
      'Florești Municipality · North',
      'Florești Municipality · South',
    ]);
    expect(el.querySelector('[role="option"] mark')?.textContent).toBe('Florești');
    await type('floresti south');
    expect(shown()[0].options).toEqual(['Florești Municipality · South']);
  });

  it('finds indicators, datasets, categories and pages, best-matching group first', async () => {
    await render();
    await type('unemploy');
    expect(shown()).toEqual([
      { label: 'Indicators', options: ['Unemployment rate Registered jobless'] },
      { label: 'Datasets', options: ['Registered jobless Labour market'] },
    ]);
    await type('labour');
    expect(shown()[0]).toEqual({
      label: 'Categories',
      options: ['Labour market Economy · 1 dataset'],
    });
    await type('explore');
    expect(shown()).toEqual([{ label: 'Pages', options: ['Explore'] }]);
  });

  it("finds the current page's tabs", async () => {
    await render();
    await router.navigateByUrl('/places/XX1');
    TestBed.createComponent(TabsPageComponent);
    await type('sources');
    expect(shown()[0]).toEqual({ label: 'On this page', options: ['Data and sources'] });
    await key('Enter');
    expect(router.url).toBe('/places/XX1?tab=data');
  });

  it('says how many results there are in a polite live region, and when there are none', async () => {
    await render();
    const live = el.querySelector('.status[aria-live="polite"]')!;
    expect(live.textContent?.trim()).toBe('');
    await type('unemploy');
    expect(live.textContent?.trim()).toBe('2 results');
    await type('zzz');
    expect(live.textContent?.trim()).toBe('No results');
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.empty')).not.toBeNull();
  });

  it('opens results with Enter (Shift+Enter: an indicator in Explore) and remembers them by id', async () => {
    await render();
    await type('south');
    await key('Enter');
    expect(router.url).toBe('/places/XX2');
    expect(JSON.parse(localStorage.getItem('lx-recent') ?? '[]')).toEqual([
      { kind: 'place', id: 'XX2' },
    ]);
    expect(localStorage.getItem('lx-recent')).not.toContain('south');

    await type('unemployment rate');
    await key('Enter');
    expect(router.url).toBe('/datasets/xx-jobs#indicator-rate');

    await type('unemployment rate');
    await key('Enter', { shiftKey: true });
    expect(router.url).toBe('/explore?dataset=xx-jobs&indicator=rate');

    await type('jobless');
    await key('ArrowDown');
    expect(nameOf(active())).toBe('Registered jobless Labour market');
    (active() as HTMLElement).click();
    await fixture.whenStable();
    expect(router.url).toBe('/datasets/xx-jobs');
  });

  it('previews a dataset and an indicator with their published facts and sources (wide screens)', async () => {
    await render(true);
    await type('unemploy');
    const preview = () => el.querySelector('lx-palette-preview')!;
    expect(preview().querySelector('h2')?.textContent).toBe('Unemployment rate');
    expect(preview().textContent).toContain('Registered jobless');
    expect(preview().textContent).toContain('Region');
    const explore = [...preview().querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Open in Explore'),
    );
    expect(explore?.getAttribute('href')).toBe('/explore?dataset=xx-jobs&indicator=rate');

    await key('ArrowDown');
    expect(preview().querySelector('h2')?.textContent).toBe('Registered jobless');
    expect(preview().textContent).toContain('Labour market');
    expect(preview().textContent).toContain('2019 – 2024');
    expect(preview().textContent).toContain('CC BY 4.0');
    expect(preview().querySelector('lx-source-chip')?.textContent).toContain('Test statistics');
  });

  it("loads a place's population only once the reader rests on it", async () => {
    await render(true);
    await type('north');
    expect(el.querySelector('lx-palette-preview')?.textContent).not.toContain('100');
    await new Promise((resolve) => setTimeout(resolve, 300));
    await fixture.whenStable();
    const preview = el.querySelector('lx-palette-preview')!;
    expect(preview.textContent).toContain('Region');
    expect(preview.textContent).toContain('Population');
    expect(preview.textContent).toContain('100');
    expect(preview.textContent).toContain('(2024)');
    expect(preview.querySelector('lx-source-chip')).not.toBeNull();
  });

  it("on narrow screens shows no preview, only an indicator's Explore link", async () => {
    await render(false);
    await type('unemploy');
    const preview = el.querySelector('lx-palette-preview')!;
    expect(preview.classList).toContain('compact');
    expect(preview.querySelector('h2')).toBeNull();
    expect(preview.textContent).toContain('Open in Explore');
    await key('ArrowDown');
    expect(el.querySelector('lx-palette-preview')).toBeNull();
  });

  it('stays open while the page shown writes its own query, and closes when another page opens', async () => {
    await render();
    await router.navigateByUrl('/explore');
    expect(close).not.toHaveBeenCalled();
    await type('nor');
    await router.navigateByUrl('/explore?period=2023', { replaceUrl: true });
    await router.navigateByUrl('/explore?period=2024', { replaceUrl: true });
    expect(close).not.toHaveBeenCalled();
    await router.navigateByUrl('/datasets');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes on a link of its preview, also one to the page shown, but not on one that opens a new tab', async () => {
    await render(true);
    await router.navigateByUrl('/explore?dataset=xx-income&indicator=income');
    await type('unemploy');
    const explore = [...el.querySelectorAll<HTMLAnchorElement>('lx-palette-preview a')].find((a) =>
      a.textContent?.includes('Open in Explore'),
    )!;
    explore.addEventListener('click', (e) => e.preventDefault());
    explore.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
    );
    expect(close).not.toHaveBeenCalled();
    explore.click();
    await fixture.whenStable();
    expect(router.url).toBe('/explore?dataset=xx-jobs&indicator=rate');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('says why no place is found while the places load, and when they could not be', async () => {
    const waiting = new PaletteDataSource();
    waiting.geography = () => NEVER;
    await render(false, waiting, draw);
    await type('zzz', draw);
    const live = () => el.querySelector('.status[aria-live="polite"]')!.textContent!.trim();
    expect(live()).toBe('Loading the places…');
    expect(el.querySelector('.empty')!.textContent).not.toContain('Nothing found');
    el.remove();
    TestBed.resetTestingModule();

    const broken = new PaletteDataSource();
    broken.geography = () => throwError(() => new Error('offline'));
    await render(false, broken);
    await type('unemploy');
    expect(el.querySelector('.empty')!.textContent).toContain('list of places could not be loaded');
    expect(live()).toContain('2 results. The list of places could not be loaded.');
  });

  it('finds a thing measured once, and shows its figures (ADR-0100)', async () => {
    const source = new PaletteDataSource();
    source.knowledgeValue = TEST_KNOWLEDGE;
    const catalog = source.catalog.bind(source);
    source.catalog = () =>
      catalog().pipe(
        map((c) => ({
          ...c,
          countries: c.countries.map((k) => ({ ...k, knowledge: 'knowledge/XX.json' })),
        })),
      );
    await render(true, source);
    await type('income');
    const group = shown().find((g) => g.label === 'What is measured')!;
    expect(group.options).toEqual(['Income Figures: 1 · Datasets: 1']);
    expect(shown()[0].label).toBe('What is measured');
    expect(el.querySelector('lx-palette-preview')?.textContent).toContain('What people earn.');
    expect(el.querySelector('lx-palette-preview a')?.getAttribute('href')).toBe(
      '/datasets/xx-income#indicator-income',
    );
    await key('Enter');
    expect(router.url).toBe('/datasets/xx-income#connected-income');
  });
});
