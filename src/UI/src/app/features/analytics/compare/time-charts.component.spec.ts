import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ContentView, CountryContentArtifact } from '../../../interfaces/content';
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

class WithView extends FakeDataSource {
  constructor(private readonly views: ContentView[]) {
    super();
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

async function create(views: ContentView[], places = 'XX') {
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
});
