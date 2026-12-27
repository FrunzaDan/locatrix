import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { APP_CONFIG } from '../../../../core/config/app-config.constants';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { ContentView } from '../../../../interfaces/content';
import { PlaceArtifact } from '../../../../interfaces/place';
import {
  FakeDataSource,
  testCatalog,
  testDataset,
  TEST_CONFIG,
  withContent,
} from '../../../../testing/fake-data-source';
import { AGES, BIRTHS, TEST_VIEW, testFile, TestPlace } from '../generations/generations-fixture';
import { PlaceYearsComponent } from './place-years.component';

const PEOPLE = 'xx-people';
const CLIMATE = 'xx-climate';
const YEARS = Array.from({ length: 35 }, (_, i) => String(1992 + i));
const CLIMATE_YEARS = Array.from({ length: 65 }, (_, i) => String(1961 + i));
const indicator = (id: string, name: string, unit: string, decimals = 0) => ({
  id,
  name,
  unit,
  aggregation: 'none' as const,
  decimals,
  derivedLevels: [],
});
const DATASETS = [
  testDataset({
    id: AGES,
    category: 'demographics',
    periods: YEARS,
    indicators: Array.from({ length: 18 }, (_, i) => indicator(`a${i * 5}`, 'Ages', 'persons')),
  }),
  testDataset({ id: BIRTHS, category: 'demographics', indicators: [] }),
  testDataset({
    id: PEOPLE,
    category: 'demographics',
    periods: YEARS,
    indicators: [indicator('all', 'People by address', 'persons')],
  }),
  testDataset({
    id: CLIMATE,
    category: 'environment',
    periods: CLIMATE_YEARS,
    indicators: [indicator('hot', 'Hot', 'days', 1)],
  }),
];
const VIEWS: ContentView[] = [
  TEST_VIEW,
  {
    id: 'childhood',
    texts: { grid: { en: 'Not a thermometer.' } },
    figures: [
      {
        id: 'hot',
        refs: [{ datasetId: CLIMATE, indicatorId: 'hot' }],
        label: { en: 'Hot days' },
        from: 5,
        to: 15,
        texts: { perYear: { en: 'hot days a year' }, what: { en: 'It is hot.' } },
      },
    ],
  },
  {
    id: 'one-page',
    figures: [{ id: 'all', group: 'people', refs: [{ datasetId: PEOPLE, indicatorId: 'all' }] }],
  },
];

async function render(address = '/', count: TestPlace['count'] = () => 100, views = VIEWS) {
  const file = {
    level: 'nuts3',
    datasets: [
      ...testFile({ count }).datasets,
      {
        id: PEOPLE,
        periods: YEARS,
        indicators: [{ id: 'all', values: YEARS.map((y) => 18 * count(0, +y)!) }],
      },
      {
        id: CLIMATE,
        periods: CLIMATE_YEARS,
        indicators: [{ id: 'hot', values: CLIMATE_YEARS.map((y) => (+y >= 2015 ? 34 : 17)) }],
      },
    ],
  } as unknown as PlaceArtifact;
  const source = withContent(new FakeDataSource({ ...testCatalog(), datasets: DATASETS }), {
    views,
    events: [
      {
        id: 'union',
        date: '2007-01-01',
        label: { en: 'Joined the union' },
        icon: 'event',
        sourceName: 'The union',
        sourceUrl: 'https://example.org/union',
      },
    ],
  });
  TestBed.configureTestingModule({
    imports: [PlaceYearsComponent],
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  TestBed.inject(CatalogStore);
  TestBed.inject(ContentStore);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(address);
  const fixture = TestBed.createComponent(PlaceYearsComponent);
  fixture.componentRef.setInput('file', file);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = () => el.querySelector('input')!;
  return {
    el,
    router,
    field,
    text: () => (el.textContent ?? '').replace(/\s+/g, ' '),
    fact: (id: string) =>
      (el.querySelector(`[data-fact="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' '),
    enter: async (value: string, ...events: string[]) => {
      field().value = value;
      events.forEach((e) => field().dispatchEvent(new Event(e)));
      await fixture.whenStable();
    },
  };
}

describe('PlaceYearsComponent (ADR-0138)', () => {
  it('is only a heading, a sentence and the field before a year is given', async () => {
    const { el, field, text } = await render();
    expect(field().value).toBe('');
    expect([field().min, field().max]).toEqual(['1931', '2020']);
    expect(text()).toContain('From 1931 to 2020. The year stays only in the address');
    expect(el.querySelector('[data-testid="place-years-facts"]')).toBeNull();
    expect(el.querySelector('[role="status"]')!.textContent).toBe('');
  });

  it('says each fact in the words of its view, with its source and a link that keeps the year', async () => {
    const { el, fact } = await render('/?years=1990');
    expect(fact('generation')).toContain('Born in 1986–1990');
    expect(fact('generation')).toContain(
      'In 2001, 100 children aged 10 to 14 were registered here. In 2026, 100 people aged 35 to 39 are.',
    );
    expect(fact('people')).toContain('about as many as in 1992 (1,800).');
    expect(fact('climate')).toContain('When you were 5 to 15 (1995–2005): 17.0 hot days a year.');
    expect(fact('climate')).toContain('In the last 11 years (2015–2025): 34.0 hot days a year.');
    expect(fact('events')).toContain('Joined the union (1 Jan 2007): the year you turned 17.');
    expect(el.querySelectorAll('lx-source-chip')).toHaveLength(3);
    expect(el.querySelector('[role="status"]')!.textContent).toContain('birth year 1990');
    const links = [...el.querySelectorAll('[data-testid="place-years-lead"]')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual([
      '/?years=1990&tab=demographics&born=1986-1990#place-generations',
      '/?years=1990#value-xx-people/all',
      '/?years=1990&tab=environment&childhood=1990#place-childhood',
    ]);
  });

  it('shows the facts as soon as the year is whole, and keeps it in the address only', async () => {
    const { router, enter, fact } = await render();
    await enter('198', 'input');
    expect(router.url).toBe('/');
    await enter('1985', 'input', 'change');
    expect(router.url).toBe('/?years=1985');
    expect(fact('generation')).toContain('Born in 1981–1985');
  });

  it('says what the field takes when it holds something else, and leaves it to be corrected', async () => {
    const { el, router, enter, field, text } = await render('/?years=1990');
    await enter('1850', 'input', 'change');
    expect(router.url).toBe('/');
    expect(field().value).toBe('1850');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(text()).toContain('Write a year from 1931 to 2020.');
    expect(el.querySelector('[data-testid="place-years-facts"]')).toBeNull();
    await enter('1990', 'input');
    expect(router.url).toBe('/?years=1990');
    expect(field().getAttribute('aria-invalid')).toBeNull();
    await enter('', 'input', 'change');
    expect(router.url).toBe('/');
    expect(field().getAttribute('aria-invalid')).toBeNull();
  });

  it('takes a year it does not offer in the address for none', async () => {
    for (const bad of ['1850', 'x']) {
      TestBed.resetTestingModule();
      const { el, field } = await render(`/?years=${bad}`);
      expect(field().value).toBe('');
      expect(el.querySelector('[data-testid="place-years-facts"]')).toBeNull();
    }
  });

  it('says why a year has no childhood comparison, without counting it as a fact', async () => {
    const { fact, text } = await render('/?years=2005');
    expect(fact('climate')).toContain('Years of birth from 1956 to 1999.');
    expect(text()).not.toContain('say little');
  });

  it('says plainly when there is little to say', async () => {
    const { fact, text } = await render('/?years=2005', () => 1);
    expect(fact('generation')).toContain('Fewer than 20 were registered here in 2016 or in 2026');
    expect(fact('people')).toBe('');
    expect(text()).toContain('For the birth year 2005, the published figures say little');
  });

  it('compares nothing across a split place, and says why', async () => {
    const { fact } = await render('/?years=1990', (_, y) => (y < 2005 ? 200 : 100));
    expect(fact('people')).toContain('The years before 2005 are left out.');
    expect(fact('generation')).toContain('In 2006, 100 people aged 15 to 19');
  });

  it('is not there where the country fills none of the views', async () => {
    const { el } = await render('/?years=1990', () => 100, []);
    expect(el.querySelector('section')).toBeNull();
  });
});
