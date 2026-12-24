import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { WrittenFigure, WrittenView } from '../../../core/stores/country-content';
import { PlaceArtifact } from '../../../interfaces/place';
import { provideFakeData } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { PlaceInShortComponent } from './place-in-short.component';

const registered: WrittenFigure = {
  id: 'registered',
  group: 'people',
  refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
  label: null,
  text: () => '',
};
const view = (...figures: WrittenFigure[]): WrittenView => ({
  text: (id) => (id === 'registered' ? 'Counted by address.' : ''),
  figures,
});
const file = (people: number) =>
  ({
    neighbours: [],
    peers: { count: 2 },
    datasets: [
      {
        id: 'xx-population',
        version: '1',
        periods: ['2024'],
        indicators: [{ id: 'population', values: [people] }],
      },
    ],
  }) as unknown as PlaceArtifact;

async function render(words: WrittenView, people = 100): Promise<ComponentFixture<unknown>> {
  TestBed.configureTestingModule({
    imports: [PlaceInShortComponent],
    providers: [provideRouter([]), ...provideFakeData(placeCatalog())],
  });
  const fixture = TestBed.createComponent(PlaceInShortComponent);
  fixture.componentRef.setInput('place', {
    id: 'XX1',
    countryCode: 'XX',
    name: 'North',
    level: 'nuts3',
    parentId: 'XX',
  });
  fixture.componentRef.setInput('file', file(people));
  fixture.componentRef.setInput('view', words);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return fixture;
}
const host = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;

describe('PlaceInShortComponent', () => {
  it('says a subject with what it counts and its source', async () => {
    const f = await render(view(registered));
    const items = host(f).querySelectorAll('li');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('In 2024, 100 people are registered here.');
    expect(items[0].querySelector('.note')?.textContent).toBe('Counted by address.');
    expect(host(f).querySelectorAll('lx-source-chip a').length).toBeGreaterThan(0);
  });

  it('leads each sentence to the row of its figure, named after it, and keeps the rest of the address', async () => {
    const f = await render(view(registered));
    const links = [...host(f).querySelectorAll('[data-testid="in-short-lead"]')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Population']);
    expect(links[0].getAttribute('href')).toBe('/#value-xx-population/population');
  });

  it('shows no card when nothing can be said: no figure, or fewer than 20 people', async () => {
    expect(host(await render(view())).querySelector('section')).toBeNull();
    TestBed.resetTestingModule();
    expect(host(await render(view(registered), 19)).querySelector('section')).toBeNull();
  });
});
