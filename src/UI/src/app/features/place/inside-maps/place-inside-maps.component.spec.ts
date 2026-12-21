import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog } from '../../../interfaces/catalog';
import { BoundaryCollection, BoundaryFeature, GeoEntity } from '../../../interfaces/geography';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { CategoryHighlight } from '../overview/place-overview';
import { RowView } from '../place-dataset.component';
import { InsideGroup, PlaceInsideMapsComponent } from './place-inside-maps.component';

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

/** Three squares: the two inside the country's place and one elsewhere (never drawn). */
class BoundariesDataSource extends FakeDataSource {
  calls = 0;
  override boundaries(): Observable<BoundaryCollection> {
    this.calls++;
    return of({
      type: 'FeatureCollection',
      features: [square('XX1', 'North', 0), square('XX2', 'South', 1), square('XX9', 'Far', 5)],
    });
  }
}

const COUNTRY: GeoEntity = {
  id: 'XX',
  countryCode: 'XX',
  name: 'Testland',
  level: 'country',
};
const dataset = testDataset();
const own = {
  row: { dataset, indicator: dataset.indicators[0], series: [] },
  latest: { period: '2024', value: 150, of: 2 },
  value: '150 persons',
  period: '2024',
} as unknown as RowView;
const HIGHLIGHTS: CategoryHighlight[] = [
  {
    id: 'demography',
    name: 'Demography',
    icon: 'map',
    metrics: [own],
    valueCount: 1,
    datasetCount: 1,
  },
];
const GROUPS: InsideGroup[] = [{ level: 'nuts3', places: [{ id: 'XX1' }, { id: 'XX2' }] }];

async function render(catalog: Catalog = testCatalog(), groups: InsideGroup[] = GROUPS) {
  const source = new BoundariesDataSource(catalog);
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceInsideMapsComponent);
  fixture.componentRef.setInput('place', COUNTRY);
  fixture.componentRef.setInput('groups', groups);
  fixture.componentRef.setInput('highlights', HIGHLIGHTS);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, source, settle, text: () => el.textContent?.replace(/\s+/g, ' ') ?? '' };
}

describe('PlaceInsideMapsComponent', () => {
  it('draws one small map per key value from the children’s boundaries only', async () => {
    const { el, text } = await render();
    expect(el.querySelectorAll('lx-place-inside-map')).toHaveLength(1);
    expect(el.querySelector('h2')?.textContent).toContain('regions of Testland');
    // The three squares of the file: the two children are drawn, the other place is not.
    expect(el.querySelectorAll('lx-small-map path')).toHaveLength(2);
    // Title to Explore with the level, the period and the place picked.
    const explore = new URL(el.querySelector<HTMLAnchorElement>('lx-place-inside-map h3 a')!.href);
    expect(explore.pathname).toBe('/explore');
    expect(explore.searchParams.get('level')).toBe('nuts3');
    expect(explore.searchParams.get('place')).toBe('XX');
    expect(explore.searchParams.get('dataset')).toBe('xx-population');
    // The place's own value, the sources and the legend.
    expect(text()).toMatch(/Testland: 150 persons\s*\(2024\)/);
    expect(el.querySelector('lx-source-chip')?.textContent).toContain('Test statistics');
    expect(el.querySelector('lx-inside-map-legend')?.textContent).toContain('No data');
    expect(el.querySelectorAll('lx-inside-map-legend .ramp .swatch').length).toBeGreaterThan(0);
  });

  it('draws nothing without a level with boundaries, children or values', async () => {
    const none = await render(testCatalog(), [{ level: 'country', places: [{ id: 'XX1' }] }]);
    expect(none.el.querySelector('section')).toBeNull();
    expect(none.source.calls).toBe(0);
  });

  it('loads a heavy (tiled) level only after "Show maps"', async () => {
    const catalog = testCatalog();
    const heavy: Catalog = {
      ...catalog,
      countries: catalog.countries.map((c) => ({
        ...c,
        boundaryTiles: {
          nuts3: {
            path: 'geo/XX/b.pmtiles',
            layer: 'b',
            minZoom: 0,
            maxZoom: 10,
            boundsPath: 'geo/XX/bounds.json',
          },
        },
      })),
    };
    const { el, source, settle } = await render(heavy);
    const button = el.querySelector<HTMLButtonElement>('button.show');
    expect(button?.textContent).toContain('Show maps');
    expect(source.calls).toBe(0);
    expect(el.querySelector('lx-place-inside-map')).toBeNull();
    button?.click();
    await settle();
    expect(source.calls).toBe(1);
    expect(el.querySelector('button.show')).toBeNull();
    expect(el.querySelectorAll('lx-place-inside-map')).toHaveLength(1);
  });
});
