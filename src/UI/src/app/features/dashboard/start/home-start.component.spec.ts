import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { BoundaryCollection } from '../../../interfaces/geography';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { RankingView } from '../dashboard-views';
import { HomeStartComponent } from './home-start.component';

const RANKING: RankingView = {
  id: 'ranking',
  icon: 'group',
  title: 'Most people',
  subtitle: 'Population, 2024',
  items: [{ id: 'XX1', label: 'North', value: 5, display: '5' }],
  link: { dataset: 'xx-population', indicator: 'population' },
  sources: [],
};

/** One county as a square: the map has something to draw. */
const SHAPES = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'XX1',
      properties: { id: 'XX1', name: 'North' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      },
    },
  ],
} as unknown as BoundaryCollection;

async function render(ranking: RankingView | null) {
  const source = new FakeDataSource();
  source.boundaries = () => of(SHAPES);
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(HomeStartComponent);
  fixture.componentRef.setInput('ranking', ranking);
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('HomeStartComponent', () => {
  it('opens the page of the place found', async () => {
    const { fixture, el } = await render(null);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const field = el.querySelector<HTMLInputElement>('[data-testid="place-picker"]')!;
    field.value = 'North';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('lx-place-picker .results button')!.click();
    expect(navigate).toHaveBeenCalledWith(['/places', 'XX1']);
  });

  it('shows the first ranking beside a map of the same figure', async () => {
    const { el } = await render(RANKING);
    expect(el.querySelector('lx-ranking-card h2')?.textContent).toContain('Most people');
    expect(el.querySelector('lx-key-map h3 a')?.getAttribute('href')).toContain(
      'dataset=xx-population&indicator=population',
    );
  });

  it('is the search alone where the country features no ranking', async () => {
    const { el } = await render(null);
    expect(el.querySelector('lx-ranking-card, lx-key-map, .room')).toBeNull();
    expect(el.querySelector('lx-place-picker')).not.toBeNull();
  });
});
