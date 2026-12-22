import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog } from '../../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { TwinsArtifact, TwinsPart } from '../../../interfaces/twins';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { PlaceTwinsComponent } from './place-twins.component';
import { withSameNames } from '../../../testing/same-names';

const NORTH: GeoEntity = { id: 'XX1', countryCode: 'XX', name: 'North', level: 'nuts3' };

const TWINS: TwinsArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-12-06T00:00:00Z',
  countryCode: 'XX',
  level: 'nuts3',
  startYear: 2014,
  toleranceYears: 1,
  basis: [{ datasetId: 'xx-population', indicatorId: 'population', period: '2014' }],
  placesWithout: 0,
  places: [
    { id: 'XX1', values: [100], twins: [{ id: 'XX2', distance: 12.5 }] },
    { id: 'XX2', values: [200], twins: [{ id: 'XX1', distance: 12.5 }] },
  ],
};

/** The regions' twins split per parent (wave F2): the index, and the part of parent `XX` (South's values in `others`). */
const INDEX: TwinsArtifact = {
  ...TWINS,
  placesWithout: 3,
  places: [],
  parts: [
    { parentId: 'XX', path: 'twins/XX/nuts3/XX.json', places: 1, hash: 'aaaa0001' },
    { parentId: 'XY', path: 'twins/XX/nuts3/XY.json', places: 1, hash: 'aaaa0002' },
  ],
};
const PARTS: Readonly<Record<string, TwinsArtifact>> = {
  XX: {
    ...TWINS,
    placesWithout: 0,
    parentId: 'XX',
    places: [TWINS.places[0]],
    others: [{ id: 'XX2', values: [200] }],
  },
};

/** The fake data with a twins file for regions (`null`: none published), and parts by parent id. */
class TwinsData extends FakeDataSource {
  constructor(
    catalog: Catalog,
    private readonly file: TwinsArtifact | null,
    private readonly parts: Readonly<Record<string, TwinsArtifact>> = {},
  ) {
    super(catalog);
  }

  override twins(countryCode: string, level: GeoLevel): Observable<TwinsArtifact> {
    return this.file && level === this.file.level
      ? of(this.file)
      : throwError(() => new Error(`No twins for ${countryCode} ${level}`));
  }

  override twinsPart(part: TwinsPart): Observable<TwinsArtifact> {
    const file = this.parts[part.parentId];
    return file ? of(file) : throwError(() => new Error(`No part ${part.path}`));
  }
}

async function render(
  file: TwinsArtifact | null = TWINS,
  catalog: Catalog = placeCatalog(),
  source: TwinsData = new TwinsData(catalog, file),
  place: GeoEntity = NORTH,
): Promise<{ el: HTMLElement; fixture: ComponentFixture<PlaceTwinsComponent> }> {
  TestBed.configureTestingModule({
    imports: [PlaceTwinsComponent],
    providers: [
      ...provideFakeData(catalog),
      provideRouter([]),
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  const fixture = TestBed.createComponent(PlaceTwinsComponent);
  fixture.componentRef.setInput('place', place);
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, fixture };
}

describe('PlaceTwinsComponent', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('tells a twin of the same name apart by its parent', async () => {
    const source = withSameNames(new TwinsData(placeCatalog(), TWINS));
    const { el } = await render(TWINS, placeCatalog(), source, { ...NORTH, name: 'Alba' });
    const rows = [...el.querySelectorAll('tbody th')].map((th) => th.textContent ?? '');
    expect(rows[0]).toContain('Alba, East');
    expect(rows[1]).toContain('Alba, West');
  });

  it('lists the place and its twins with their start values and distance, linking to the twins’ pages', async () => {
    const { el } = await render();
    const section = el.querySelector('[data-testid="place-twins"]');
    expect(section?.querySelector('h2')?.textContent).toContain('Places that started alike');
    expect(section?.textContent).toContain('2014');
    const rows = Array.from(el.querySelectorAll('.twins-table tbody tr'));
    const names = rows.map((r) =>
      (r.querySelector('th a:not(.vs-link)') ?? r.querySelector('th'))?.textContent?.trim(),
    );
    expect(names).toEqual(['North (this place)', 'South']);
    expect(rows[1].querySelector('a')?.getAttribute('href')).toBe('/places/XX2');
    // Each twin (not the place itself) can be shown side by side with it (UX wave 4).
    expect(rows[0].querySelector('.vs-link')).toBeNull();
    expect(rows[1].querySelector('.vs-link')?.getAttribute('href')).toBe('/?tab=versus&vs=XX2');
    expect(rows[1].textContent).toContain('200');
    expect(rows[1].textContent).toContain('12.5');
    expect(el.querySelector('thead')?.textContent).toContain('Population (2014)');
    // No verdict and no rank words.
    expect(section?.textContent).not.toMatch(/better|worse|rank \d|similar(ity)? %/i);
    // The basis and the picked indicator name their sources.
    expect(el.querySelectorAll('lx-source-chip').length).toBeGreaterThanOrEqual(2);
  });

  it('opens the paths on the first headline indicator, read from its small dataset', async () => {
    const { el } = await render();
    expect(el.querySelector('lx-line-chart')).not.toBeNull();
    const ends = Array.from(el.querySelectorAll('.ends tbody tr')).map((r) => r.textContent);
    expect(ends[0]).toContain('North');
    expect(ends[0]).toContain('100');
    expect(ends[1]).toContain('South');
    expect(ends[1]).toContain('200');
  });

  it('reads a large dataset’s paths from the places’ files', async () => {
    const catalog = placeCatalog();
    const big: Catalog = {
      ...catalog,
      datasets: catalog.datasets.map((d) =>
        d.id === 'xx-income' ? { ...d, observationCount: 1_000_000 } : d,
      ),
    };
    const source = new TwinsData(big, TWINS);
    const observations = vi.spyOn(source, 'observations');
    const place = vi.spyOn(source, 'place');
    TestBed.configureTestingModule({
      imports: [PlaceTwinsComponent],
      providers: [
        ...provideFakeData(big),
        provideRouter([]),
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        { provide: LocatrixDataSource, useValue: source },
      ],
    });
    const fixture = TestBed.createComponent(PlaceTwinsComponent);
    fixture.componentRef.setInput('place', NORTH);
    await fixture.whenStable();
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { pick(key: string): void }).pick('xx-income/income');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(place.mock.calls.map((a) => a[2])).toEqual(['XX1', 'XX2']);
    expect(observations).not.toHaveBeenCalledWith('xx-income');
    expect(fixture.nativeElement.querySelector('lx-line-chart')).not.toBeNull();
  });

  it('reads a level split per parent from the part of the place’s parent only, its twins’ values from the part', async () => {
    const catalog = placeCatalog();
    const source = new TwinsData(catalog, INDEX, PARTS);
    const part = vi.spyOn(source, 'twinsPart');
    const { el } = await render(INDEX, catalog, source, { ...NORTH, parentId: 'XX' });
    expect(part.mock.calls.map(([p]) => p.parentId)).toEqual(['XX']);
    const rows = Array.from(el.querySelectorAll('.twins-table tbody tr'));
    expect(rows).toHaveLength(2);
    // South is under another parent: its start value comes from the part's `others`.
    expect(rows[1].textContent).toContain('200');
    expect(rows[1].textContent).toContain('12.5');
  });

  it('says a place under a parent without a part has no twins, without loading a part', async () => {
    const catalog = placeCatalog();
    const source = new TwinsData(catalog, INDEX, PARTS);
    const part = vi.spyOn(source, 'twinsPart');
    const { el } = await render(INDEX, catalog, source, { ...NORTH, parentId: 'XZ' });
    expect(part).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="twins-missing"]')).not.toBeNull();
  });

  it('says why a place without every start value has no twins', async () => {
    const { el } = await render({ ...TWINS, places: TWINS.places.filter((p) => p.id !== 'XX1') });
    expect(el.querySelector('[data-testid="twins-missing"]')).not.toBeNull();
    expect(el.querySelector('.twins-table')).toBeNull();
  });

  it('loads the level’s file only when the section nears the viewport, or at once when a link asks for it', async () => {
    const watchers: { send: () => void }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly watcher: { send: () => void };
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          this.watcher = { send: () => callback([{ isIntersecting: true }]) };
          watchers.push(this.watcher);
        }
        observe() {
          return undefined;
        }
        disconnect() {
          this.watcher.send = () => undefined;
        }
      },
    );
    try {
      const catalog = placeCatalog();
      const source = new TwinsData(catalog, TWINS);
      const twins = vi.spyOn(source, 'twins');
      TestBed.configureTestingModule({
        imports: [PlaceTwinsComponent],
        providers: [
          ...provideFakeData(catalog),
          provideRouter([]),
          provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
          { provide: LocatrixDataSource, useValue: source },
        ],
      });
      const fixture = TestBed.createComponent(PlaceTwinsComponent);
      fixture.componentRef.setInput('place', NORTH);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(twins).not.toHaveBeenCalled();
      watchers.forEach((w) => w.send());
      await fixture.whenStable();
      fixture.detectChanges();
      expect(twins).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('[data-testid="place-twins"]')).not.toBeNull();

      const asked = TestBed.createComponent(PlaceTwinsComponent);
      asked.componentRef.setInput('place', NORTH);
      asked.componentRef.setInput('reveal', true);
      await asked.whenStable();
      asked.detectChanges();
      expect(twins).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe = vi.fn();
          unobserve = vi.fn();
          disconnect = vi.fn();
        },
      );
    }
  });

  it('shows nothing where the country publishes no twins for the level', async () => {
    const { el } = await render(null);
    expect(el.querySelector('[data-testid="place-twins"]')).toBeNull();
  });
});
