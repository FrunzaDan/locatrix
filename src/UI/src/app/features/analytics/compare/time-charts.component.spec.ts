import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map, Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ContentFigure, ContentView, CountryContentArtifact } from '../../../interfaces/content';
import { GeographyArtifact } from '../../../interfaces/geography';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { TimeChartsComponent } from './time-charts.component';

const VIEW: ContentView = {
  id: 'over-time',
  texts: {
    title: { en: 'What changed since the union' },
    hint: { en: 'Ready-made charts' },
    note: { en: 'Some improved and some did not.' },
  },
  figures: [
    {
      id: 'people',
      refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
      label: { en: 'How many people live here?' },
      texts: { about: { en: 'Residents.' } },
    },
    { id: 'gone', refs: [{ datasetId: 'xx-none', indicatorId: 'none' }] },
  ],
};

const people = (figure: Partial<ContentFigure> & { id: string }): ContentFigure => ({
  refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
  label: { en: figure.id },
  ...figure,
});

/** National charts and charts of named places, under a heading each. */
const GROUPED: ContentView = {
  id: 'over-time',
  texts: {
    title: { en: 'What changed over the years' },
    note: { en: 'National figures.' },
    'note.places': { en: 'Places picked by a rule.' },
    'group.country': { en: 'The whole country' },
    'group.places': { en: 'Regions and towns' },
  },
  figures: [
    people({ id: 'people', group: 'country' }),
    people({ id: 'both', group: 'places', places: ['XX1', 'XX2'], others: true }),
    people({ id: 'north', group: 'places', places: ['XX', 'XX1'] }),
    // Published for the country and its regions, never for a town; and a place nobody knows.
    people({ id: 'town', group: 'places', places: ['XX_1'] }),
    people({ id: 'unknown', group: 'places', places: ['XX1', 'XX9'] }),
  ],
};

class WithView extends FakeDataSource {
  constructor(private readonly views: ContentView[]) {
    super();
  }
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      map((g) => ({
        ...g,
        entities: [
          ...g.entities,
          { id: 'XX_1', countryCode, name: 'Oak', level: 'lau' as const, parentId: 'XX1' },
        ],
      })),
    );
  }
  override content(): Observable<CountryContentArtifact> {
    return of({
      countryCode: 'XX',
      levelPlurals: {},
      kpis: [],
      rankings: [],
      views: this.views,
    } as unknown as CountryContentArtifact);
  }
}

async function create(views: ContentView[], places = 'XX', others?: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: new WithView(views) },
    ],
  });
  const fixture = TestBed.createComponent(TimeChartsComponent);
  fixture.componentRef.setInput('indicator', 'xx-population/population');
  fixture.componentRef.setInput('places', places);
  fixture.componentRef.setInput('others', others);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const details = el.querySelector('details');
  if (details) {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await TestBed.inject(ApplicationRef).whenStable();
  }
  return el;
}

describe('TimeChartsComponent', () => {
  it('lists the figures the catalog has, each a link for the whole country, in the words of the content', async () => {
    const el = await create([VIEW]);
    expect(el.querySelector('.summary-title')?.textContent).toBe('What changed since the union');
    expect(el.querySelector('.summary-count')?.textContent?.trim()).toBe('1');
    expect(el.querySelector('.note')?.textContent).toBe('Some improved and some did not.');
    const cards = el.querySelectorAll<HTMLAnchorElement>('a.example');
    expect(cards).toHaveLength(1);
    expect(cards[0].getAttribute('href')).toContain('indicator=xx-population%2Fpopulation');
    expect(cards[0].getAttribute('href')).toContain('places=XX');
    expect(cards[0].textContent).toContain('How many people live here?');
    expect(cards[0].textContent).toContain('Residents.');
  });

  it('marks the chart drawn only while it shows the country alone', async () => {
    expect((await create([VIEW])).querySelector('[aria-current="true"]')).not.toBeNull();
    TestBed.resetTestingModule();
    expect((await create([VIEW], 'XX,XX1')).querySelector('[aria-current]')).toBeNull();
  });

  it('shows nothing where the country has no such view', async () => {
    expect((await create([])).querySelector('details')).toBeNull();
  });

  it('has no heading for a view without groups', async () => {
    const el = await create([VIEW]);
    expect(el.querySelector('h3')).toBeNull();
    expect(el.querySelectorAll('ul')).toHaveLength(1);
    expect(el.querySelector('ul')?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('puts the national charts and those of named places under their own heading and note', async () => {
    const el = await create([GROUPED]);
    expect([...el.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'The whole country',
      'Regions and towns',
    ]);
    expect([...el.querySelectorAll('.note')].map((n) => n.textContent)).toEqual([
      'National figures.',
      'Places picked by a rule.',
    ]);
    const lists = [...el.querySelectorAll('ul')];
    expect(
      lists.map((l) => el.querySelector(`#${l.getAttribute('aria-labelledby')}`)?.textContent),
    ).toEqual(['The whole country', 'Regions and towns']);
    expect(lists.map((l) => l.querySelectorAll('a').length)).toEqual([1, 2]);
  });

  it('opens a chart with the places it names and says which, leaving out a level or a place it cannot draw', async () => {
    const el = await create([GROUPED]);
    const card = (id: string) => el.querySelector<HTMLAnchorElement>(`a[data-example="${id}"]`);
    expect(el.querySelector('.summary-count')?.textContent?.trim()).toBe('3');
    expect(card('town')).toBeNull();
    expect(card('unknown')).toBeNull();
    const query = (id: string) => new URL(card(id)!.href, 'http://x').searchParams;
    expect(query('both').get('places')).toBe('XX1,XX2');
    expect(query('both').get('others')).toBe('1');
    expect(query('north').get('places')).toBe('XX,XX1');
    expect(query('north').has('others')).toBe(false);
    expect(card('both')?.querySelector('.places')?.textContent?.trim()).toBe('North, South');
    expect(card('people')?.querySelector('.places')).toBeNull();
  });

  it.each([
    ['XX1,XX2', '1', 'both'],
    ['XX2,XX1', '1', 'both'],
    ['XX2,XX1', undefined, undefined],
    ['XX1,XX', undefined, 'north'],
    ['XX', undefined, 'people'],
    ['XX', '1', undefined],
    ['XX1', undefined, undefined],
  ])('marks the chart drawn: places %s, others %s', async (places, others, id) => {
    const el = await create([GROUPED], places, others);
    const marked = [...el.querySelectorAll('[aria-current="true"]')];
    expect(marked.map((a) => a.getAttribute('data-example'))).toEqual(id ? [id] : []);
  });
});
