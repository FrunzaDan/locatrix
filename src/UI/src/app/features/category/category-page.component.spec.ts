import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { Catalog } from '../../interfaces/catalog';
import { BoundaryCollection, BoundaryFeature } from '../../interfaces/geography';
import { LinksArtifact } from '../../interfaces/links';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { CategoryPageComponent } from './category-page.component';

const square = (id: string, name: string, x: number): BoundaryFeature => ({
  type: 'Feature',
  id,
  properties: { id, name },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ],
    ],
  },
});

/** Environment with a child (Climate), an aliased Land, and Economy for the links. */
function catalog(): Catalog {
  const base = testCatalog([
    testDataset({
      category: 'environment',
      indicators: [
        {
          id: 'population',
          name: 'Population',
          unit: 'persons',
          aggregation: 'sum',
          decimals: 0,
          derivedLevels: [],
          concept: 'population.resident',
        },
      ],
    }),
    testDataset({ id: 'xx-heat', title: 'Hot days', category: 'climate' }),
    testDataset({ id: 'xx-income', title: 'Income', category: 'economy' }),
  ]);
  return {
    ...base,
    categories: [
      { id: 'environment', name: 'Environment' },
      { id: 'climate', name: 'Climate', parent: 'environment' },
      { id: 'economy', name: 'Economy' },
      { id: 'land', name: 'Land', aliases: ['administration'] },
    ],
  };
}

const LINKS: LinksArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-01-01T00:00:00Z',
  levels: [
    {
      countryCode: 'XX',
      level: 'nuts3',
      indicatorsTested: 2,
      pairsTested: 1,
      pairsStrong: 1,
      controls: [],
      links: [
        {
          x: { datasetId: 'xx-income', indicatorId: 'population', period: '2024' },
          y: { datasetId: 'xx-population', indicatorId: 'population', period: '2024' },
          n: 2,
          pearsonR: 0.7,
          spearmanRho: 0.71,
          controls: [],
        },
      ],
    },
  ],
};

class CategoryDataSource extends FakeDataSource {
  constructor(private readonly linksFail = false) {
    super(catalog());
  }

  override boundaries(): Observable<BoundaryCollection> {
    return of({
      type: 'FeatureCollection',
      features: [square('XX1', 'North', 0), square('XX2', 'South', 1)],
    });
  }

  override links(): Observable<LinksArtifact> {
    return this.linksFail ? throwError(() => new Error('no links')) : of(LINKS);
  }
}

async function render(id: string, source = new CategoryDataSource()) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CategoryPageComponent);
  fixture.componentRef.setInput('id', id);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = fixture.nativeElement as HTMLElement;
  const href = (selector: string) =>
    [...el.querySelectorAll<HTMLAnchorElement>(selector)].map((a) => a.getAttribute('href'));
  return {
    el,
    navigate,
    href,
    text: () => el.textContent?.replace(/\s+/g, ' ') ?? '',
  };
}

describe('CategoryPageComponent', () => {
  it('shows the hero with the counts, the sub-categories and the sources', async () => {
    const { el, href, text } = await render('environment');
    expect(el.querySelector('h1')?.textContent).toBe('Environment');
    expect(href('.hero .chips a')).toEqual(['/categories/climate']);
    const stats = [...el.querySelectorAll('.stat')].map((s) =>
      s.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(stats).toEqual(['2 Datasets', '2 Indicators', '1 Levels of places', '1 Sources']);
    expect(href('.stat a')).toEqual(['/datasets?category=environment']);
    expect(text()).toContain('Values by regions');
    expect(text()).toContain('Latest period: 2024');
    expect(el.querySelector('.hero lx-source-chip')?.textContent).toContain('Test statistics');
    expect(TestBed.inject(Title).getTitle()).toBe('Environment · Clar');
  });

  it('draws a small map per key value with links to Explore, the dataset and the places', async () => {
    const { el, href, text } = await render('environment');
    const cards = el.querySelectorAll('lx-category-key-map');
    // The population (a population concept) and the climate dataset's population, one per dataset.
    expect(cards.length).toBe(2);
    expect(href('lx-category-key-map h3 a')[0]).toBe(
      '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2024',
    );
    expect(cards[0].querySelectorAll('path.place')).toHaveLength(2);
    expect(cards[0].querySelectorAll('.legend .ramp .swatch').length).toBeGreaterThan(0);
    expect(href('lx-category-key-map ul.list a')).toContain(
      '/places/XX1#value-xx-population/population',
    );
    expect(text()).toContain('By regions, each at its latest period.');
    expect(text()).toContain('Up to six values, one per dataset, with values by regions');
  });

  it('lists the datasets grouped by sub-category, each linking to its page', async () => {
    const { href } = await render('environment');
    expect(href('lx-category-datasets h4 a')).toEqual([
      '/datasets/xx-population',
      '/datasets/xx-heat',
    ]);
    expect(href('lx-category-datasets .group-head a')).toEqual(['/categories/climate']);
  });

  it('shows the links found with another category, opening in Correlation', async () => {
    const { href, text } = await render('environment');
    expect(text()).toContain(
      'Across 2 regions, where one is higher the other tends to be higher too (ρ 0.71).',
    );
    expect(href('lx-category-links a.pair')[0]).toBe(
      '/analytics?tab=correlation&x=xx-population%2Fpopulation&xperiod=2024&y=xx-income%2Fpopulation&yperiod=2024&level=nuts3',
    );
    expect(href('lx-category-links a.chip')).toEqual(['/categories/economy']);
    expect(text()).toMatch(/Both figures are from \d{4}\.|The years differ: \d{4} for the first/);
    expect(text()).toContain('not causes');
  });

  it('says when the links could not be loaded', async () => {
    const { text } = await render('environment', new CategoryDataSource(true));
    expect(text()).toContain('The links found in the data could not be loaded.');
  });

  it('links a sub-category to its parent', async () => {
    const { href, text } = await render('climate');
    expect(href('.crumbs a')).toEqual(['/dashboard', '/categories/environment']);
    expect(text()).toContain('Part of Environment');
    expect(text()).toContain('No strong link was found');
  });

  it('opens the category an old id moved to', async () => {
    const { navigate } = await render('administration');
    expect(navigate).toHaveBeenCalledWith(['/categories', 'land'], { replaceUrl: true });
  });

  it('says an unknown id is not a category and links to the ones that are', async () => {
    const { href, text } = await render('nope');
    expect(text()).toContain('Category not found');
    expect(href('.not-found .chips a')).toEqual([
      '/categories/environment',
      '/categories/economy',
      '/categories/land',
    ]);
  });
});
