import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { GeoEntity, GeographyArtifact } from '../../interfaces/geography';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { GlobalSearchComponent } from './global-search.component';

@Component({ template: '' })
class StubPageComponent {}

/** Testland with municipalities: two "Florești" in different regions, and counts of geography requests. */
class SearchDataSource extends FakeDataSource {
  geographyRequests = 0;

  constructor() {
    const catalog = testCatalog([
      testDataset(),
      testDataset({
        id: 'xx-jobs',
        title: 'Registered jobless',
        category: 'environment',
        tags: ['unemployment'],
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
    ]);
    const country = catalog.countries[0];
    super({
      ...catalog,
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: true }],
        },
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
      codes: [],
    });
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX', codes: [] },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX', codes: [] },
        lau('XX_11', 'Florești', 'XX1'),
        lau('XX_21', 'Florești', 'XX2'),
        lau('XX_12', 'Northfield', 'XX1'),
      ],
    });
  }
}

describe('GlobalSearchComponent', () => {
  let fixture: ComponentFixture<GlobalSearchComponent>;
  let source: SearchDataSource;
  let el: HTMLElement;
  let router: Router;
  let matchMedia: typeof window.matchMedia;

  /** Renders the search; `compact` makes the small-screen media query match. */
  async function render(compact = false): Promise<void> {
    window.matchMedia = ((query: string) => ({
      matches: compact,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    source = new SearchDataSource();
    await TestBed.configureTestingModule({
      imports: [GlobalSearchComponent],
      providers: [
        provideRouter([{ path: '**', component: StubPageComponent }]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: source },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GlobalSearchComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    router = TestBed.inject(Router);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.removeItem('lx-recent');
    matchMedia = window.matchMedia;
  });

  afterEach(() => {
    el.remove();
    window.matchMedia = matchMedia;
  });

  const input = () => el.querySelector<HTMLInputElement>('input')!;

  async function type(text: string): Promise<void> {
    input().focus();
    input().value = text;
    input().dispatchEvent(new Event('focusin'));
    input().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  /** Each group's heading and its options' text, as shown. */
  function shown(): { label: string; options: string[] }[] {
    return [...document.querySelectorAll('mat-optgroup')].map((g) => ({
      label:
        g.querySelector('[role="presentation"], .mat-mdc-optgroup-label')?.textContent?.trim() ??
        '',
      // The accessible name: name, then level and parent, category or dataset.
      options: [...g.querySelectorAll('mat-option')].map((o) => o.getAttribute('aria-label') ?? ''),
    }));
  }

  async function choose(text: string): Promise<void> {
    [...document.querySelectorAll<HTMLElement>('mat-option')]
      .find((o) => o.textContent?.includes(text))!
      .click();
    await fixture.whenStable();
  }

  it('offers the last chosen places and datasets when the field is empty, and clears them', async () => {
    localStorage.removeItem('lx-recent');
    await render();
    await type('northfield');
    await choose('Northfield');
    expect(JSON.parse(localStorage.getItem('lx-recent') ?? '[]')).toEqual([
      { kind: 'place', id: 'XX_12' },
    ]);
    // Only ids are stored, never the typed text.
    expect(localStorage.getItem('lx-recent')).not.toContain('northfield');

    await type('');
    expect(shown()[0].label).toBe('Recent');
    expect(shown()[0].options[0]).toContain('Northfield');
    await choose('Clear recent');
    expect(localStorage.getItem('lx-recent')).toBeNull();
  });

  it('has a label, a placeholder and the combobox role', async () => {
    await render();
    const field = input();
    expect(el.querySelector(`label[for="${field.id}"]`)?.textContent).toContain(
      'Search places, datasets and indicators',
    );
    expect(field.placeholder).toBe('Search…');
    expect(field.getAttribute('role')).toBe('combobox');
    expect(field.getAttribute('aria-keyshortcuts')).toBe('/');
  });

  it('loads the places only once the search is used', async () => {
    await render();
    expect(source.geographyRequests).toBe(0);
    await type('nor');
    expect(source.geographyRequests).toBe(1);
  });

  it('names places with their level and parent, coarser levels first, ignoring diacritics', async () => {
    await render();
    await type('NOR');
    expect(shown()).toEqual([
      { label: 'Places', options: ['North, Region', 'Northfield, Municipality · North'] },
    ]);
    await type('floresti');
    expect(shown()[0].options).toEqual([
      'Florești, Municipality · North',
      'Florești, Municipality · South',
    ]);
    await type('floresti south');
    expect(shown()[0].options).toEqual(['Florești, Municipality · South']);
  });

  it('groups datasets (by title, tag and category) and indicators (with their dataset)', async () => {
    await render();
    await type('unemploy');
    expect(shown()).toEqual([
      { label: 'Datasets', options: ['Registered jobless, Environment'] },
      { label: 'Indicators', options: ['Unemployment rate, Registered jobless'] },
    ]);
  });

  it('says how many results there are in a polite live region', async () => {
    await render();
    const live = el.querySelector('.status[aria-live="polite"]')!;
    expect(live.textContent?.trim()).toBe('');
    await type('unemploy');
    expect(live.textContent?.trim()).toBe('2 results');
    await type('nort');
    expect(live.textContent?.trim()).toBe('2 results');
    await type('zzz');
    expect(live.textContent?.trim()).toBe('No results');
  });

  it('opens the place page, the dataset page or Explore with the indicator', async () => {
    await render();
    await type('south');
    await choose('South');
    expect(router.url).toBe('/places/XX2');
    expect(input().value).toBe('');

    await type('jobless');
    await choose('Registered jobless');
    expect(router.url).toBe('/datasets/xx-jobs');

    await type('unemployment rate');
    await choose('Unemployment rate');
    expect(router.url).toBe('/explore?dataset=xx-jobs&indicator=rate');
  });

  it('focuses the field with / unless focus is in a text field', async () => {
    await render();
    const other = document.createElement('input');
    document.body.append(other);
    other.focus();
    other.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    expect(document.activeElement).toBe(other);

    other.blur();
    const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    await fixture.whenStable();
    expect(document.activeElement).toBe(input());
    expect(event.defaultPrevented).toBe(true);
    // Wide screens: the field is always shown, nothing unfolds.
    expect(el.classList).not.toContain('open');

    // A modified slash (or ? on the maps) is left alone.
    input().blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true }),
    );
    expect(document.activeElement).not.toBe(input());
    other.remove();
  });

  it('clears the text with Escape, then folds the small-screen field back to its button', async () => {
    await render(true);
    const toggle = el.querySelector<HTMLButtonElement>('button[aria-controls]')!;
    // jsdom applies no media queries: show the button as the small-screen styles do.
    toggle.style.display = 'inline-flex';
    expect(toggle.getAttribute('aria-label')).toBe('Search');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await type('zzz');
    const escape = () =>
      input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    escape();
    await fixture.whenStable();
    expect(input().value).toBe('');
    expect(el.classList).toContain('open');

    escape();
    await fixture.whenStable();
    expect(el.classList).not.toContain('open');
    expect(document.activeElement).toBe(toggle);
  });
});
