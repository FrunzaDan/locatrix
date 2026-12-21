import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { FakeDataSource, provideFakeData, testCatalog } from '../../testing/fake-data-source';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { ExploreComponent } from './explore.component';

/** Testland with place files for its regions (ADR-0037); South's says where it ranks among regions of its size. */
function placesCatalog(): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({
      ...c,
      places: { path: 'places/XX', levels: ['nuts3'] },
    })),
  };
}

function placeFile(id: string, latest: Partial<PlaceLatest> = {}): PlaceArtifact {
  return {
    schemaVersion: 5,
    id,
    name: id === 'XX2' ? 'South' : 'North',
    level: 'nuts3',
    countryCode: 'XX',
    parentId: 'XX',
    version: '20261204-00000000',
    attribution: 'Test source',
    sources: [],
    contentsPath: 'places/XX/contents.json',
    disclaimer: 'Test disclaimer',
    peers: {
      count: 2,
      band: {
        datasetId: 'xx-population',
        indicatorId: 'population',
        period: '2024',
        index: 5,
        of: 5,
        from: 1512,
        to: 2480,
        count: 2,
      },
    },
    neighbours: [],
    datasets: [
      {
        id: 'xx-population',
        version: 'test',
        periods: ['2024'],
        indicators: [
          {
            id: 'population',
            values: [200],
            latest: {
              period: '2024',
              value: 200,
              rank: 1,
              of: 2,
              percentile: 100,
              bandRank: 1,
              bandOf: 2,
              ...latest,
            },
          },
        ],
      },
    ],
    missing: [],
  };
}

class PlaceFileSource extends FakeDataSource {
  readonly asked: string[] = [];

  constructor(
    private readonly file: (id: string) => Observable<PlaceArtifact> = (id) => of(placeFile(id)),
    catalog: Catalog = placesCatalog(),
  ) {
    super(catalog);
  }

  override place(
    _countryCode: string,
    level: GeoLevel,
    placeId: string,
  ): Observable<PlaceArtifact> {
    this.asked.push(`${level}/${placeId}`);
    return this.file(placeId);
  }
}

async function open(url: string, dataSource: LocatrixDataSource) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: dataSource },
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, ExploreComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  const el = harness.routeNativeElement as HTMLElement;
  return Object.assign(el, {
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
  });
}

const SOUTH = '/explore?dataset=xx-population&indicator=population&level=nuts3&place=XX2';

describe('Explore: where a value sits (roadmap D3)', () => {
  it('ends the selected place’s panel with the strip and its position in words', async () => {
    const el = await open(SOUTH, new FakeDataSource());
    const panel = el.querySelector('lx-entity-panel')!;
    const section = panel.querySelector('section.position')!;
    expect(section).toBe(panel.lastElementChild);
    expect(section.querySelector('h3')?.textContent?.trim()).toBe('Where it stands');
    const strip = section.querySelector('lx-distribution-strip')!;
    expect(strip.querySelector('.words')?.textContent?.trim()).toBe('Higher than 100% of regions');
    expect(strip.querySelector('.marker')).not.toBeNull();
    // No place files in this catalog: no band rank, and no request.
    expect(section.querySelector('.band')).toBeNull();
  });

  it('asks the map’s legend for the strip, naming the level’s places', async () => {
    // Without WebGL (jsdom) the map shows no legend; the legend's own spec renders the strip.
    const el = await open(SOUTH, new FakeDataSource());
    expect(el.map().legendPlaces()).toBe('regions');
    expect(el.map().selectedId()).toBe('XX2');
  });

  it('adds the rank among places of a similar size from the place file', async () => {
    const source = new PlaceFileSource();
    const el = await open(SOUTH, source);
    expect(source.asked).toEqual(['nuts3/XX2']);
    expect(el.querySelector('lx-entity-panel .band')?.textContent?.trim()).toBe(
      'Highest of 2 regions with 1,512–2,480 inhabitants (2024)',
    );
  });

  it('leaves the band rank out when the file ranks another period than the one shown', async () => {
    const source = new PlaceFileSource((id) => of(placeFile(id, { period: '2025' })));
    const el = await open(SOUTH, source);
    expect(el.querySelector('lx-entity-panel .band')).toBeNull();
    expect(el.querySelector('lx-entity-panel .words')).not.toBeNull();
  });

  it('says so when the place file fails to load, and keeps the strip', async () => {
    const source = new PlaceFileSource(() => throwError(() => new Error('404')));
    const el = await open(SOUTH, source);
    expect(el.querySelector('lx-entity-panel .band')?.textContent?.trim()).toBe(
      'The rank among places of a similar size could not be loaded.',
    );
    expect(el.querySelector('lx-entity-panel lx-distribution-strip')).not.toBeNull();
  });
});
