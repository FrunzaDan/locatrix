import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { Catalog, DatasetInfo } from '../../interfaces/catalog';
import { BoundaryCollection, BoundaryFeature, GeographyArtifact } from '../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
import { IndicatorSelectComponent } from '../../shared/indicators/indicator-select/indicator-select.component';
import { FindPageComponent } from './find-page.component';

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

const LEVELS = ['country', 'nuts3', 'lau'] as const;

function dataset(id: string, indicatorId: string, extra: Partial<DatasetInfo> = {}): DatasetInfo {
  return testDataset({
    id,
    title: id,
    geoLevels: [...LEVELS],
    indicators: [
      {
        id: indicatorId,
        name: indicatorId === 'rate' ? 'Jobless rate' : indicatorId,
        unit: indicatorId === 'rate' ? 'percent' : 'persons',
        aggregation: 'none',
        decimals: indicatorId === 'rate' ? 1 : 0,
        derivedLevels: [],
        ...(indicatorId === 'rate' ? { direction: 'lower-is-better' as const } : {}),
        ...(indicatorId === 'ethnic' ? { sensitivity: 'identity' as const } : {}),
      },
    ],
    ...extra,
  });
}

/** Testland with regions (nuts3) and four municipalities (lau, the finest level with boundaries). */
function catalog(): Catalog {
  const base = testCatalog([
    dataset('xx-population', 'population'),
    dataset('xx-income', 'income'),
    dataset('xx-jobs', 'rate', { flags: [{ code: 'p', label: 'provisional', count: 1 }] }),
    dataset('xx-census', 'ethnic'),
  ]);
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
        places: { path: 'places/XX', levels: ['country', 'lau'] },
      },
    ],
  };
}

const ROWS: Record<string, ObservationRow[]> = {
  'xx-population': [
    ['population', 'XX', '2024', 1000],
    ['population', 'L1', '2024', 500],
    ['population', 'L2', '2024', 100],
    ['population', 'L3', '2024', 300],
    ['population', 'L4', '2024', 100],
  ],
  'xx-income': [['income', 'L1', '2024', 9]],
  'xx-jobs': [
    ['rate', 'XX', '2024', 5],
    ['rate', 'XX1', '2024', 4],
    ['rate', 'XX2', '2024', 8],
    ['rate', 'L1', '2023', 1],
    ['rate', 'L1', '2024', 6.5, 'p'],
    ['rate', 'L2', '2024', 3],
    ['rate', 'L3', '2024', 9],
    ['rate', 'L4', '2024', 4.5],
  ],
};

class FindDataSource extends FakeDataSource {
  constructor() {
    super(catalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    const place = (id: string, name: string, level: string, parentId: string) => ({
      id,
      countryCode,
      name,
      level: level as 'lau',
      parentId,
    });
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        place('XX1', 'North', 'nuts3', 'XX'),
        place('XX2', 'South', 'nuts3', 'XX'),
        place('L1', 'Alder', 'lau', 'XX1'),
        place('L2', 'Birch', 'lau', 'XX1'),
        place('L3', 'Cedar', 'lau', 'XX2'),
        place('L4', 'Dogwood', 'lau', 'XX2'),
      ],
    });
  }

  override boundaries(): Observable<BoundaryCollection> {
    return of({
      type: 'FeatureCollection',
      features: [
        square('L1', 'Alder', 0),
        square('L2', 'Birch', 1),
        square('L3', 'Cedar', 2),
        square('L4', 'Dogwood', 3),
      ],
    });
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

async function render(query: { level?: string; c?: string } = {}) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new FindDataSource() },
      provideRouter([]),
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(FindPageComponent);
  if (query.level) {
    fixture.componentRef.setInput('level', query.level);
  }
  if (query.c) {
    fixture.componentRef.setInput('c', query.c);
  }
  for (let i = 0; i < 5; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = fixture.nativeElement as HTMLElement;
  return {
    el,
    fixture,
    navigate,
    text: () => el.textContent?.replace(/\s+/g, ' ') ?? '',
    lastQuery: () => navigate.mock.lastCall?.[1]?.queryParams,
  };
}

describe('FindPageComponent', () => {
  it('opens on the finest level with a how-to and example searches from the featured indicators', async () => {
    const { el, text } = await render();
    expect(el.querySelector('h1')?.textContent).toBe('Find places');
    expect(el.querySelector('mat-select')?.textContent).toContain('Municipalities');
    expect(text()).toContain('Add a condition');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('.examples a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'population among the highest 10% of values',
      'income above the value of Testland',
      'population among the highest 10% of values and income among the highest 10% of values',
    ]);
    expect(links[0].getAttribute('href')).toBe(
      '/find?level=lau&c=xx-population.population:top-tenth',
    );
  });

  it('lists the places meeting every condition with a count, a map, values, flags and sources', async () => {
    const { el, text } = await render({
      level: 'lau',
      c: 'xx-jobs.rate:gt:4,xx-population.population:gt:150',
    });
    // Rates above 4: L1 (6.5), L3 (9), L4 (4.5); population above 150: L1, L3.
    expect(el.querySelector('.count')?.textContent?.trim()).toBe(
      '2 of 4 municipalities meet every condition',
    );
    expect(text()).toContain('Jobless rate above 4.0 % and population above 150 people');
    const rows = [...el.querySelectorAll('lx-find-results tbody tr')];
    expect(rows.map((r) => r.querySelector('th a')?.textContent)).toEqual(['Alder', 'Cedar']);
    expect(rows[0].querySelector('th a')?.getAttribute('href')).toBe('/places/L1');
    expect(rows[0].textContent).toContain('North');
    expect(rows[0].textContent).toContain('6.5 %');
    expect(rows[0].querySelector('lx-value-flag')?.textContent).toContain('provisional');
    // The latest period only (2024), and the sources of each condition.
    expect(text()).toContain('Latest period: 2024');
    expect(el.querySelectorAll('lx-find-condition lx-source-chip')).toHaveLength(2);
    // The map: every municipality drawn, the matches filled.
    expect(el.querySelectorAll('lx-find-map path.place')).toHaveLength(4);
    expect(el.querySelector('lx-find-map ul.list')?.textContent).toContain(
      'Alder: Meets every condition',
    );
    expect(el.querySelector('lx-find-map ul.list')?.textContent).toContain(
      'Birch: Does not meet every condition',
    );
  });

  it('offers the results to the Compare page only at a level it takes, and a link to copy', async () => {
    const lau = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    expect(lau.el.querySelectorAll('lx-find-results input.tick')).toHaveLength(3);
    expect(lau.el.querySelector('lx-page-header lx-copy-link')).not.toBeNull();
    TestBed.resetTestingModule();
    const regions = await render({ level: 'nuts3', c: 'xx-jobs.rate:gt:1' });
    expect(regions.el.querySelectorAll('lx-find-results tbody tr')).toHaveLength(2);
    expect(regions.el.querySelectorAll('input.tick')).toHaveLength(0);
  });

  it('compares with the country, the parent and the tenths', async () => {
    const { el, text } = await render({
      level: 'lau',
      c: 'xx-jobs.rate:gt-country,xx-jobs.rate:gt-parent',
    });
    // Above Testland's 5: L1 (6.5), L3 (9); above its region (North 4, South 8): L1 (6.5 > 4), L3 (9 > 8).
    expect(el.querySelector('.count')?.textContent?.trim()).toBe(
      '2 of 4 municipalities meet every condition',
    );
    expect(text()).toContain('value of Testland: 5.0 %');
    expect(text()).toContain('Region: 4.0 %');
  });

  it('writes the number typed as typed, not rounded to the indicator’s decimals', async () => {
    const { text } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4.25' });
    expect(text()).toContain('Jobless rate above 4.25 %');
  });

  it('says so when no larger place has a value to compare with', async () => {
    const { el } = await render({ level: 'lau', c: 'xx-income.income:gt-parent' });
    expect(el.querySelector('lx-find-condition .problem')?.textContent).toContain(
      'No value by region is published for 2024; no place can meet this condition.',
    );
  });

  it('says the worst tenth only where a direction is cited', async () => {
    // Lower is better (cited): the highest tenth is the worst; ⌈4/10⌉ = 1 place, Cedar (9).
    const { el, text } = await render({ level: 'lau', c: 'xx-jobs.rate:top-tenth' });
    expect(text()).toContain('Jobless rate among the worst 10% (highest values)');
    expect(text()).toContain('the highest 10% of 4 values start at 9.0 %');
    expect(el.querySelector('.count')?.textContent?.trim()).toBe(
      '1 of 4 municipalities meets every condition',
    );
  });

  it('says which condition leaves out the most places when none matches', async () => {
    const { text } = await render({
      level: 'lau',
      c: 'xx-jobs.rate:lt:4,xx-population.population:gt:400',
    });
    expect(text()).toContain('No place meets every condition.');
    expect(text()).toContain(
      '“Jobless rate below 4.0 %” leaves out the most places: 1 of 4 meets it.',
    );
    expect(text()).toContain('Without it, 1 would meet the others.');
  });

  it('leaves out the parts of a link it cannot use, with a notice', async () => {
    const { el, text } = await render({
      level: 'mars',
      c: 'xx-census.ethnic:top-tenth,xx-nope.x:gt:1,xx-jobs.rate:gt',
    });
    expect(el.querySelector('lx-link-notice')?.textContent).toContain(
      'Parts of this link could not be used.',
    );
    expect(text()).toContain('“mars” is not a level with values; showing municipalities.');
    expect(text()).toContain('“xx-census.ethnic” cannot be searched by municipalities');
    expect(text()).toContain('“xx-nope.x” is not an indicator of the catalog');
    expect(text()).toContain('“xx-jobs.rate:gt” has no usable number');
    expect(el.querySelectorAll('lx-find-condition')).toHaveLength(0);
  });

  it('writes every change to the address', async () => {
    const { el, lastQuery } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    const add = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Add condition'),
    )!;
    add.click();
    // The first featured indicator not searched yet, in its highest tenth.
    expect(lastQuery()).toEqual({
      level: 'lau',
      c: 'xx-jobs.rate:gt:4,xx-population.population:top-tenth',
    });
    el.querySelector<HTMLButtonElement>('button[aria-label="Remove condition 1"]')!.click();
    expect(lastQuery()).toEqual({ level: 'lau', c: null });
  });

  it('never offers sensitive indicators in the picker', async () => {
    const { fixture } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    const picker = fixture.debugElement.query(By.directive(IndicatorSelectComponent))
      .componentInstance as IndicatorSelectComponent;
    const values = picker.groups().flatMap((g) => g.items.map((i) => i.value));
    expect(values).toContain('xx-population/population');
    expect(values).not.toContain('xx-census/ethnic');
  });

  it("heads the picker's groups with the dataset's title only: the picker adds the category", async () => {
    const { fixture } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    const picker = fixture.debugElement.query(By.directive(IndicatorSelectComponent))
      .componentInstance as IndicatorSelectComponent;
    expect(picker.groups().length).toBeGreaterThan(0);
    expect(picker.groups().filter((g) => g.label.includes(' · '))).toEqual([]);
  });

  it('shows the number still tested again when its field is emptied', async () => {
    const { el, navigate } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    const field = el.querySelector<HTMLInputElement>('input[type="number"]')!;
    field.value = '';
    field.dispatchEvent(new Event('change'));
    expect(field.value).toBe('4');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('puts the focus on "Add condition" when the last condition is removed', async () => {
    const { el, fixture } = await render({ level: 'lau', c: 'xx-jobs.rate:gt:4' });
    document.body.appendChild(el);
    const remove = el.querySelector<HTMLButtonElement>('button[aria-label="Remove condition 1"]')!;
    remove.focus();
    remove.click();
    fixture.componentRef.setInput('c', undefined);
    await fixture.whenStable();
    expect(remove.isConnected).toBe(false);
    expect(document.activeElement?.textContent).toContain('Add condition');
    el.remove();
  });
});
