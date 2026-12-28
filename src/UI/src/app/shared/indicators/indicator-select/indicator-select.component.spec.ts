import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideFakeData, testCatalog, testDataset } from '../../../testing/fake-data-source';
import { RECENT_INDICATORS_KEY } from '../indicator-search';
import { IndicatorSelectComponent, SelectGroup } from './indicator-select.component';

// Testland's catalog: the population dataset (category "Demography", tag "population") and a jobs dataset whose
// tag "unemployment" and unit "percent" are found only through the catalog, never in the labels passed in.
const CATALOG = testCatalog([
  testDataset(),
  testDataset({
    id: 'xx-jobs',
    title: 'Registered jobless',
    category: 'environment',
    tags: ['joblessness'],
    indicators: [
      {
        id: 'rate',
        name: 'Jobless rate',
        unit: 'percent',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
      },
      {
        id: 'count',
        name: 'Jobless people',
        unit: 'persons',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  }),
]);

const GROUPS: SelectGroup[] = [
  {
    label: 'Population by region',
    items: [{ label: 'Population', value: 'xx-population/population' }],
  },
  {
    label: 'Registered jobless',
    items: [
      { label: 'Jobless rate', value: 'xx-jobs/rate' },
      { label: 'Jobless people', value: 'xx-jobs/count' },
    ],
  },
];

@Component({
  imports: [IndicatorSelectComponent],
  template: `<lx-indicator-select
    [groups]="groups()"
    [value]="value()"
    [noneLabel]="noneLabel()"
    (valueChange)="chosen.push($event); adds() || value.set($event)"
  />`,
})
class HostComponent {
  readonly groups = signal<readonly SelectGroup[]>(GROUPS);
  readonly value = signal<string | null>('xx-population/population');
  readonly noneLabel = signal<string | null>(null);
  /** A picker that adds what is chosen to a list: it keeps no value itself. */
  readonly adds = signal(false);
  readonly chosen: string[] = [];
}

describe('IndicatorSelectComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let el: HTMLElement;

  async function render(setup: (host: HostComponent) => void = () => undefined): Promise<void> {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: provideFakeData(CATALOG),
    });
    fixture = TestBed.createComponent(HostComponent);
    setup(fixture.componentInstance);
    el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    await fixture.whenStable();
  }

  beforeEach(() => localStorage.removeItem(RECENT_INDICATORS_KEY));
  afterEach(() => {
    el?.remove();
    localStorage.removeItem(RECENT_INDICATORS_KEY);
  });

  const input = () => el.querySelector<HTMLInputElement>('input')!;

  async function open(): Promise<void> {
    input().focus();
    input().dispatchEvent(new Event('focusin'));
    await fixture.whenStable();
  }

  async function type(text: string): Promise<void> {
    input().focus();
    input().value = text;
    input().dispatchEvent(new Event('focusin'));
    input().dispatchEvent(new Event('input'));
    await fixture.whenStable();
    // The autocomplete re-activates its first option a task after the options change.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function key(name: string): Promise<KeyboardEvent> {
    const codes: Record<string, number> = {
      Escape: 27,
      Enter: 13,
      ArrowDown: 40,
      Home: 36,
      End: 35,
    };
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'keyCode', { get: () => codes[name] ?? 0 });
    input().dispatchEvent(event);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return event;
  }

  /** Each group's heading and its options' text, as shown. */
  function shown(): { label: string; options: string[] }[] {
    return [...document.querySelectorAll('mat-optgroup')].map((g) => ({
      label:
        g.querySelector('.mat-mdc-optgroup-label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      options: [...g.querySelectorAll('mat-option')].map(
        (o) => o.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      ),
    }));
  }

  async function choose(text: string): Promise<void> {
    [...document.querySelectorAll<HTMLElement>('mat-option')]
      .find((o) => o.textContent?.includes(text))!
      .click();
    await fixture.whenStable();
  }

  it('is a combobox showing the chosen indicator', async () => {
    await render();
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    expect(input().value).toBe('Population');
    expect(el.querySelector('mat-label')?.textContent).toContain('Indicator');
  });

  it('lists every group when opened, the chosen one marked', async () => {
    await render();
    await open();
    expect(shown()).toEqual([
      { label: 'Population by region · Demography', options: ['Population'] },
      { label: 'Registered jobless · Environment', options: ['Jobless rate', 'Jobless people'] },
    ]);
    expect(input().getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('.lx-indicator-select-current')?.textContent).toContain(
      'Population',
    );
  });

  it('finds indicators by name, dataset, category, unit and tags, folded, the words marked', async () => {
    await render();
    await type('JOBLESS RATE');
    expect(shown()).toEqual([
      { label: 'Registered jobless · Environment', options: ['Jobless rate'] },
    ]);
    expect([...document.querySelectorAll('mat-option mark')].map((m) => m.textContent)).toEqual([
      'Jobless',
      'rate',
    ]);
    // The unit code and word, only in the catalog.
    await type('percent');
    expect(shown()[0].options).toEqual(['Jobless rate']);
    await type('%');
    expect(shown()[0].options).toEqual(['Jobless rate']);
    // A tag and a category name.
    await type('joblessness');
    expect(shown()[0].options).toEqual(['Jobless rate', 'Jobless people']);
    await type('démography');
    expect(shown()).toEqual([
      { label: 'Population by region · Demography', options: ['Population'] },
    ]);
    // The status says how many match.
    expect(el.querySelector('.lx-indicator-select-status')?.textContent).toContain(
      '1 indicator matches',
    );
  });

  it('says so when nothing matches', async () => {
    await render();
    await type('zzz');
    expect(shown()).toEqual([]);
    expect(document.querySelector('mat-option')?.textContent).toContain(
      'No indicator matches these words',
    );
    expect(el.querySelector('.lx-indicator-select-status')?.textContent).toContain(
      'No indicator matches',
    );
  });

  it('emits the chosen value, shows its name and remembers it (keys only)', async () => {
    await render();
    await type('jobless people');
    await choose('Jobless people');
    expect(fixture.componentInstance.chosen).toEqual(['xx-jobs/count']);
    expect(input().value).toBe('Jobless people');
    expect(JSON.parse(localStorage.getItem(RECENT_INDICATORS_KEY) ?? '[]')).toEqual([
      'xx-jobs/count',
    ]);
    expect(localStorage.getItem(RECENT_INDICATORS_KEY)).not.toContain('jobless people');
  });

  it('is empty again after a choice when the page keeps no value (a picker that adds)', async () => {
    await render((host) => {
      host.adds.set(true);
      host.value.set(null);
    });
    // Chosen from the open list, nothing typed.
    await open();
    await choose('Jobless rate');
    expect(fixture.componentInstance.chosen).toEqual(['xx-jobs/rate']);
    expect(input().value).toBe('');
  });

  it('offers the recent indicators first when nothing is typed, only those still offered', async () => {
    localStorage.setItem(RECENT_INDICATORS_KEY, JSON.stringify(['gone/x', 'xx-jobs/rate']));
    await render();
    await open();
    expect(shown()[0]).toEqual({
      label: 'Recently used',
      options: ['Jobless rate Registered jobless'],
    });
    await type('pop');
    expect(shown().map((g) => g.label)).toEqual(['Population by region · Demography']);
  });

  it('shows the icon of the chosen indicator in the field and of each choice, the magnifier while typing', async () => {
    await render();
    const icon = () => el.querySelector('.lx-indicator-select-search');
    expect(icon()?.classList).toContain('lx-indicator-select-category');
    await type('job');
    expect(icon()?.classList).not.toContain('lx-indicator-select-category');
    // The group's dataset title carries its category's icon, each choice its own (decoration, hidden).
    expect(document.querySelectorAll('mat-optgroup .lx-indicator-select-option-icon').length).toBe(
      1 + document.querySelectorAll('mat-optgroup mat-option').length,
    );
    expect(
      document
        .querySelector('mat-optgroup .lx-indicator-select-option-icon')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('puts the chosen name back on Escape', async () => {
    await render();
    await type('jobl');
    expect(input().value).toBe('jobl');
    await key('Escape');
    expect(input().value).toBe('Population');
    expect(fixture.componentInstance.chosen).toEqual([]);
  });

  it('chooses the best match with Enter and moves with Home and End', async () => {
    await render();
    await type('jobless');
    const active = () => input().getAttribute('aria-activedescendant');
    const optionId = (text: string) =>
      [...document.querySelectorAll('mat-option')].find((o) => o.textContent?.includes(text))!.id;
    expect(active()).toBe(optionId('Jobless rate'));
    const end = await key('End');
    expect(end.defaultPrevented).toBe(true);
    expect(active()).toBe(optionId('Jobless people'));
    await key('Home');
    expect(active()).toBe(optionId('Jobless rate'));
    await key('Enter');
    expect(fixture.componentInstance.chosen).toEqual(['xx-jobs/rate']);
  });

  it('offers a "none" choice when the page names one', async () => {
    await render((host) => {
      host.noneLabel.set('None (basemap only)');
      host.value.set('none');
    });
    expect(input().value).toBe('None (basemap only)');
    await open();
    expect(document.querySelector('mat-option')?.textContent).toContain('None (basemap only)');
    await type('pop');
    expect(document.querySelector('mat-option')?.textContent).toContain('Population');
    await choose('Population');
    await type('');
    await choose('None (basemap only)');
    expect(fixture.componentInstance.chosen).toEqual(['xx-population/population', 'none']);
    // "None" is not remembered as a recent indicator.
    expect(JSON.parse(localStorage.getItem(RECENT_INDICATORS_KEY) ?? '[]')).toEqual([
      'xx-population/population',
    ]);
  });

  it('draws a long list in steps; End draws the rest and goes to the last', async () => {
    const many: SelectGroup[] = Array.from({ length: 13 }, (_, g) => ({
      label: `Group ${g}`,
      items: Array.from({ length: 10 }, (_, i) => ({
        label: `Item ${g}.${i}`,
        value: `g${g}/i${i}`,
      })),
    }));
    await render((host) => {
      host.groups.set(many);
      host.value.set('g0/i0');
    });
    await open();
    expect(document.querySelectorAll('mat-option')).toHaveLength(60);
    await key('End');
    expect(document.querySelectorAll('mat-option')).toHaveLength(130);
    const active = input().getAttribute('aria-activedescendant');
    expect(document.getElementById(active ?? '')?.textContent).toContain('Item 12.9');
    // A new query starts again from the first rows.
    await type('item');
    expect(document.querySelectorAll('mat-option')).toHaveLength(60);
    expect(el.querySelector('.lx-indicator-select-status')?.textContent).toContain(
      '130 indicators match',
    );
  });

  it('follows the page when its value or groups change', async () => {
    await render();
    fixture.componentInstance.value.set('xx-jobs/rate');
    await fixture.whenStable();
    expect(input().value).toBe('Jobless rate');
    fixture.componentInstance.groups.set([GROUPS[1]]);
    fixture.componentInstance.value.set('xx-jobs/count');
    await fixture.whenStable();
    expect(input().value).toBe('Jobless people');
  });

  it('leaves no list open when Tab is pressed before the list is drawn (a held Tab)', async () => {
    await render();
    input().focus();
    input().dispatchEvent(new Event('focusin'));
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    Object.defineProperty(tab, 'keyCode', { get: () => 9 });
    input().dispatchEvent(tab);
    input().blur();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(document.querySelector('mat-option')).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });
});
