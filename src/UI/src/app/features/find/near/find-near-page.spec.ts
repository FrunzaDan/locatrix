import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog, DatasetInfo } from '../../../interfaces/catalog';
import {
  BoundaryCollection,
  BoundaryFeature,
  GeoEntity,
  GeographyArtifact,
  PlaceCentresArtifact,
} from '../../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  TEST_CONTENT,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { FindPageComponent } from '../find-page.component';
import { FindResultsComponent } from '../results/find-results.component';

// The Find page around a place: 24 municipalities in a row, 0.1° (11.1 km) apart on the equator, in two regions.
const COUNT = 24;
const LAU = Array.from({ length: COUNT }, (_, i) => `L${i + 1}`);

const square = (id: string, x: number): BoundaryFeature => ({
  type: 'Feature',
  id,
  properties: { id, name: `Town ${id.slice(1)}` },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, 0],
        [x + 0.1, 0],
        [x + 0.1, 0.1],
        [x, 0.1],
        [x, 0],
      ],
    ],
  },
});

function dataset(indicatorId: string): DatasetInfo {
  return testDataset({
    id: `xx-${indicatorId}`,
    title: indicatorId,
    geoLevels: ['country', 'nuts3', 'lau'],
    indicators: [
      {
        id: indicatorId,
        name: indicatorId === 'doctors' ? 'Doctors' : 'Water network',
        unit: indicatorId === 'doctors' ? 'persons' : 'km',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  });
}

function catalog(): Catalog {
  const base = testCatalog([dataset('doctors'), dataset('water')]);
  const country = base.countries[0];
  return {
    ...base,
    countries: [
      {
        ...country,
        levels: [
          ...country.levels,
          {
            id: 'lau',
            name: 'Municipality',
            hasBoundaries: true,
            plural: 'Municipalities',
            counts: { en: { one: '{n} municipality', other: '{n} municipalities' } },
          },
        ],
        boundaries: { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
        boundarySources: { ...country.boundarySources, lau: 'src' },
      },
    ],
  };
}

const ROWS: Record<string, ObservationRow[]> = {
  // Around L3: L1 and L5 at 22 km, L2 and L4 at 11 km.
  'xx-doctors': [
    ['doctors', 'L1', '2025', 0],
    ['doctors', 'L2', '2025', 2],
    ['doctors', 'L3', '2025', 9],
    ['doctors', 'L4', '2025', 1],
    ['doctors', 'L5', '2025', 1],
    ['doctors', 'L6', '2025', 4],
  ],
  'xx-water': [
    ['water', 'L1', '2025', 5],
    ['water', 'L2', '2025', 7],
    ['water', 'L3', '2025', 9],
    ['water', 'L5', '2025', 3],
    ['water', 'L6', '2025', 3],
  ],
};

class NearDataSource extends FakeDataSource {
  constructor(published = catalog()) {
    super(published);
    const of0 = (id: string) => ({
      id,
      group: 'basics',
      op: 'gt',
      number: 0,
      refs: [{ datasetId: `xx-${id}`, indicatorId: id }],
    });
    this.contentValue = {
      ...TEST_CONTENT,
      views: [
        {
          id: 'find-questions',
          figures: [of0('doctors'), of0('water')],
          texts: {
            basics: { en: 'The basics' },
            'basics-note': { en: 'Practices are not counted.' },
          },
        },
      ],
    };
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    const place = (id: string, name: string, level: GeoEntity['level'], parentId?: string) => ({
      id,
      countryCode,
      name,
      level,
      parentId,
    });
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        place('XX', 'Testland', 'country'),
        place('XX1', 'North', 'nuts3', 'XX'),
        place('XX2', 'South', 'nuts3', 'XX'),
        ...LAU.map((id, i) => place(id, `Town ${i + 1}`, 'lau', i < 12 ? 'XX1' : 'XX2')),
      ],
    });
  }

  override boundaries(): Observable<BoundaryCollection> {
    return of({ type: 'FeatureCollection', features: LAU.map((id, i) => square(id, i * 0.1)) });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: ROWS[datasetId] ?? [],
    });
  }
}

const BASICS = 'xx-doctors.doctors:gt:0,xx-water.water:gt:0';

/** The same towns, with where their people live published: Town 4's people live next to Town 3's, Town 2's far away. */
class CentresDataSource extends NearDataSource {
  constructor() {
    const base = catalog();
    const centres = { path: 'geo/XX/centres.json', level: 'lau' as const, sourceIds: ['src'] };
    super({ ...base, countries: [{ ...base.countries[0], centres }] });
  }

  override placeCentres(countryCode: string): Observable<PlaceCentresArtifact> {
    const at: Record<string, number> = { L2: 0.5, L4: 0.27 };
    return of({
      schemaVersion: 5,
      version: 'test',
      countryCode,
      level: 'lau',
      centres: Object.fromEntries(
        LAU.map((id, i) => [id, [at[id] ?? i * 0.1 + 0.05, 0.05] as const]),
      ),
    });
  }
}

async function render(
  query: { level?: string; c?: string; near?: string },
  data: FakeDataSource = new NearDataSource(),
) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: data },
      provideRouter([]),
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(FindPageComponent);
  for (const [key, value] of Object.entries(query)) {
    fixture.componentRef.setInput(key, value);
  }
  for (let i = 0; i < 5; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = fixture.nativeElement as HTMLElement;
  const names = (table: string) =>
    [...el.querySelectorAll(`${table} tbody th a`)].map((a) => a.textContent?.trim());
  return {
    el,
    fixture,
    names,
    count: () => el.querySelector('.count')?.textContent?.trim(),
    text: () => el.textContent?.replace(/\s+/g, ' ') ?? '',
    lastQuery: () => navigate.mock.lastCall?.[1]?.queryParams,
  };
}

describe('Find places around a place', () => {
  it('lists the places within the distance, nearest first, and the ones a missing value leaves open', async () => {
    const { el, names, count, text } = await render({ level: 'lau', c: BASICS, near: 'L3:25' });
    expect(count()).toBe('2 of 4 municipalities within 25 km of Town 3 meet every condition');
    expect(names('.layout lx-find-results')).toEqual(['Town 2', 'Town 5']);
    const row = el.querySelector('.layout lx-find-results tbody tr');
    expect(row?.textContent).toContain('11.1 km');
    expect(row?.textContent).toContain('7 km');
    // Town 1 has 0 doctors: it fails. Town 4 has no figure for water: it is open, and said so.
    expect(text()).toContain('Not known for 1 municipality: at least one value is missing');
    expect(names('.unknown')).toEqual(['Town 4']);
    expect(el.querySelector('.unknown tbody')?.textContent).toContain('no figure');
    expect(text()).toContain('Distances are in a straight line, not by road');
    expect(text()).toContain('between the middles of the two places');
    expect(text()).toContain('The place itself is not in the results.');
    expect(text()).toContain(
      'Doctors above 0 and Water network above 0 and within 25 km of Town 3',
    );
  });

  it('says in the download how the distance is measured and who drew the boundaries', async () => {
    const { fixture } = await render({ level: 'lau', c: BASICS, near: 'L3:25' });
    const table = fixture.debugElement.query(By.directive(FindResultsComponent))
      .componentInstance as FindResultsComponent;
    const notes = table.notes().join(' ');
    expect(notes).toContain('Not known for 1 municipality: at least one value is missing');
    expect(notes).toContain('Distances are in a straight line, not by road');
    expect(notes).toContain('Boundaries “Municipality boundaries” (lau)');
  });

  it('measures from where people live when the country publishes it, and names the source', async () => {
    const { el, fixture, names, text } = await render(
      { level: 'lau', near: 'L3:12' },
      new CentresDataSource(),
    );
    expect(names('.layout lx-find-results')).toEqual(['Town 4']);
    expect(el.querySelector('.layout lx-find-results tbody tr')?.textContent).toContain('2.2 km');
    expect(text()).toContain('between the areas where people live');
    expect(el.querySelector('lx-find-near lx-source-chip')?.textContent).toContain('Test');
    const table = fixture.debugElement.query(By.directive(FindResultsComponent))
      .componentInstance as FindResultsComponent;
    const notes = table.notes().join(' ');
    expect(notes).toContain('from the census population grid');
    expect(notes).toContain(
      'Points distances are measured from: “Municipality: where people live” (lau)',
    );
    expect(notes).not.toContain('Boundaries “');
  });

  it('repeats the count above the conditions with a link to the results', async () => {
    const { el, count } = await render({ level: 'lau', c: BASICS, near: 'L3:25' });
    const top = el.querySelector('.search .to-results');
    expect(top?.textContent).toContain(count());
    expect(top?.querySelector('a')?.getAttribute('href')).toContain('#find-results');
  });

  it('draws the circle over the area it reaches only', async () => {
    const { el } = await render({ level: 'lau', c: BASICS, near: 'L3:25' });
    expect(el.querySelector('lx-find-map ellipse')).not.toBeNull();
    expect(el.querySelectorAll('lx-find-map path.place').length).toBeLessThan(8);
    expect(el.querySelector('lx-find-map ul.list')?.textContent).toContain(
      'Town 3: The search is made around it',
    );
  });

  it('names the question the search is, with its note', async () => {
    const { el } = await render({ level: 'lau', c: BASICS, near: 'L3:25' });
    expect(el.querySelector('.question')?.textContent).toBe('The basics');
    expect(el.querySelector('.results')?.textContent).toContain('Practices are not counted.');
  });

  it('keeps the place in the links of the ready-made questions', async () => {
    const { el, count, names } = await render({ level: 'lau', near: 'L3:12' });
    expect(count()).toBe('2 municipalities within 12 km of Town 3');
    // As far from Town 3 on either side, but for the last digit of a float.
    expect(names('.layout lx-find-results').sort()).toEqual(['Town 2', 'Town 4']);
    const link = el.querySelector<HTMLAnchorElement>('.examples a')!;
    expect(link.textContent?.trim()).toBe('The basics');
    expect(link.getAttribute('href')).toContain('near=L3:12');
    expect(el.querySelector('.example-line')?.textContent).toBe(
      'Doctors above 0 and Water network above 0',
    );
  });

  it('picks a place, changes the distance and removes both', async () => {
    const first = await render({ level: 'lau', c: BASICS });
    const field = first.el.querySelector<HTMLInputElement>('lx-find-near input[type="search"]')!;
    field.value = 'Town 7';
    field.dispatchEvent(new Event('input'));
    await first.fixture.whenStable();
    first.el.querySelector<HTMLButtonElement>('lx-find-near .results button')!.click();
    expect(first.lastQuery()).toEqual({ level: 'lau', c: BASICS, near: 'L7:25' });

    first.fixture.componentRef.setInput('near', 'L7:25');
    await first.fixture.whenStable();
    const km = first.el.querySelector<HTMLInputElement>('lx-find-near input[type="number"]')!;
    km.value = '3';
    km.dispatchEvent(new Event('change'));
    expect(km.value).toBe('25');
    km.value = '40';
    km.dispatchEvent(new Event('change'));
    expect(first.lastQuery()).toEqual({ level: 'lau', c: BASICS, near: 'L7:40' });
    first.el.querySelector<HTMLButtonElement>('lx-find-near .remove')!.click();
    expect(first.lastQuery()).toEqual({ level: 'lau', c: BASICS });
  });

  it('says when nothing is within the distance', async () => {
    const { text } = await render({ level: 'lau', c: BASICS, near: 'L3:5' });
    expect(text()).toContain(
      'Nothing has its centre within 5 km of Town 3. Try a larger distance.',
    );
  });

  it('leaves out a distance it cannot use, with a notice', async () => {
    const wrong = await render({ level: 'lau', c: BASICS, near: 'XX1:25' });
    expect(wrong.text()).toContain('“XX1:25”: distances cannot be measured from this place');
    expect(wrong.count()).toBe('4 of 24 municipalities meet every condition');
    TestBed.resetTestingModule();
    // Two regions are too few and too large for a distance.
    const regions = await render({ level: 'nuts3', near: 'L3:25' });
    expect(regions.text()).toContain('“L3:25”: a distance cannot be searched for regions');
    expect(regions.el.querySelector('lx-find-near')).toBeNull();
  });
});
