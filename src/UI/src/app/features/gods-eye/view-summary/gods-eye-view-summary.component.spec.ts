import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { map, Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog, LiveLayerInfo } from '../../../interfaces/catalog';
import { FakeDataSource, provideFakeData, testCatalog } from '../../../testing/fake-data-source';
import { USGS_FEED_SAMPLE } from '../../../testing/live-feed-sample';
import { GodsEyeComponent } from '../gods-eye.component';
import { BoundaryCollection, BoundsArtifact, GeoLevel } from '../../../interfaces/geography';
import { MapBounds } from '../../../shared/map/choropleth-map/map-types';
import { OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { openGodsEye, TwoLevelDataSource } from '../../../testing/gods-eye-page';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { SUMMARY_STORAGE_KEY } from './view-summary';
import { withSameNames } from '../../../testing/same-names';

// God's Eye's view summary (wave A, ADR-0073): what the view holds while nothing is selected.

/** North fills the upper half of the unit square, South the lower half. */
function counties(): BoundaryCollection {
  const half = (id: string, south: number) => ({
    type: 'Feature' as const,
    id,
    properties: { id, name: id },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, south],
          [1, south],
          [1, south + 0.5],
          [0, south + 0.5],
          [0, south],
        ],
      ],
    },
  });
  return { type: 'FeatureCollection', features: [half('XX1', 0.5), half('XX2', 0)] };
}

/** Testland's two overlays and county outlines with a shape. */
class SummaryDataSource extends OverlayDataSource {
  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    return of(level === 'nuts3' ? counties() : { type: 'FeatureCollection', features: [] });
  }
}

/** The same, with the population marked as sensitive data (ADR-0048). */
class SensitiveDataSource extends SummaryDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((c) => ({
        ...c,
        datasets: c.datasets.map((d) => ({
          ...d,
          indicators: d.indicators.map((i) => ({ ...i, sensitivity: 'civic' as const })),
        })),
      })),
    );
  }
}

/** Testland whose municipalities are drawn from tiles: their boxes come from the bounds file (one has none). */
class TiledPlacesDataSource extends TwoLevelDataSource {
  readonly requested: string[] = [];

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          boundaryTiles: {
            lau: {
              path: 'geo/XX/boundaries-lau.pmtiles',
              layer: 'lau',
              minZoom: 0,
              maxZoom: 10,
              boundsPath: 'geo/XX/bounds-lau.json',
            },
          },
        })),
      })),
    );
  }

  override boundaryBounds(_countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    this.requested.push(`bounds-${level}`);
    return of({ level, bounds: { XX_11: [0.1, 0.1, 0.2, 0.2], XX_12: [0.1, 0.6, 0.3, 0.9] } });
  }
}

describe("God's Eye view summary", () => {
  afterEach(() => sessionStorage.removeItem(SUMMARY_STORAGE_KEY));

  async function open(
    url: string,
    source: LocatrixDataSource = new SummaryDataSource(),
    view: MapBounds = [0, 0, 1, 1],
  ) {
    const page = await openGodsEye(url, source);
    page.state(GodsEyeViewport).box.set(view);
    await page.stable();
    const summary = () => page.el.querySelector<HTMLElement>('lx-gods-eye-view-summary aside');
    return { ...page, summary };
  }

  it('says what the view holds: context, places, highest and lowest, layers with counts', async () => {
    const { summary } = await open(
      '/gods-eye?layer=xx-population/population&overlays=xx-stations',
      undefined,
      [0, 0.6, 1, 1],
    );
    const text = summary()?.textContent ?? '';
    expect(summary()?.getAttribute('aria-labelledby')).toBe('view-summary-title');
    expect(text).toContain('In view');
    expect(text).toContain('Population, 2024, by region');
    expect(text).toMatch(/1 region in or crossing the view, of 2/);
    // Only North is in view: one place, listed as the highest.
    expect(text).toContain('Highest in view');
    expect(text).toContain('North');
    expect(text).not.toContain('South');
    // The stations: Hilltop (0.2, 0.8) is in view, Valley (0.6, 0.3) is not.
    expect(text).toContain('Weather stations');
    expect(text).toMatch(/1\s+of\s+2/);
    expect(text).toContain('Points inside the view');
    expect(summary()?.querySelector('lx-source-chip')).not.toBeNull();
    // No live region chatters on camera moves.
    expect(summary()?.querySelector('[aria-live]')).toBeNull();
  });

  it('follows the camera and selects a place from its lists', async () => {
    const { summary, state, stable, el } = await open('/gods-eye?layer=xx-population/population');
    const lists = () =>
      [...(summary()?.querySelectorAll('ol') ?? [])].map((ol) =>
        [...ol.querySelectorAll('.name')].map((n) => n.textContent?.trim()),
      );
    expect(lists()).toEqual([['South'], ['North']]);
    expect(summary()?.textContent).toContain('200 people');
    state(GodsEyeViewport).box.set([0, 0, 1, 0.4]);
    await stable();
    expect(lists()).toEqual([['South']]);
    summary()!.querySelector<HTMLButtonElement>('button.place')!.click();
    await stable();
    // The dossier takes the summary's place.
    expect(summary()).toBeNull();
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('South');
  });

  it('tells places of the same name apart in its lists', async () => {
    const source = withSameNames(new SummaryDataSource());
    const { summary } = await open('/gods-eye?layer=xx-population/population', source);
    const names = [...(summary()?.querySelectorAll('ol .name') ?? [])];
    expect(names.map((n) => n.textContent?.trim())).toEqual(['Alba, West', 'Alba, East']);
  });

  it('counts tiled places from their bounds file and says which have no box', async () => {
    const source = new TiledPlacesDataSource();
    const { summary } = await open(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,9',
      source,
      [0, 0.5, 1, 1],
    );
    const text = summary()?.textContent ?? '';
    expect(source.requested).toEqual(['bounds-lau']);
    expect(text).toContain('1 municipality in or crossing the view, of 3');
    expect(text).toContain('1 place has no known outline and is not counted.');
    expect(summary()?.querySelector('ol .name')?.textContent).toContain('Beta');
  });

  it('is not shown while a place is selected', async () => {
    const { summary } = await open('/gods-eye?place=XX1');
    expect(summary()).toBeNull();
  });

  it('gives no highest or lowest list for sensitive data, and says why', async () => {
    const { summary } = await open(
      '/gods-eye?layer=xx-population/population',
      new SensitiveDataSource(),
    );
    const text = summary()?.textContent ?? '';
    expect(text).toContain('sensitive data and is not ranked');
    expect(text).not.toContain('Highest in view');
    expect(summary()?.querySelector('ol')).toBeNull();
  });

  it('says when no indicator is mapped', async () => {
    const { summary } = await open('/gods-eye?layer=none');
    expect(summary()?.textContent).toContain('No indicator, places by region');
    expect(summary()?.textContent).not.toContain('Highest in view');
  });

  it('folds to a button, remembered for the tab, and opens again with focus kept', async () => {
    const { summary, stable, el } = await open('/gods-eye');
    summary()!.querySelector<HTMLButtonElement>('header button')!.click();
    await stable();
    await stable();
    expect(summary()).toBeNull();
    expect(sessionStorage.getItem(SUMMARY_STORAGE_KEY)).toBe('folded');
    const unfold = el.querySelector<HTMLButtonElement>('lx-gods-eye-view-summary .unfold button')!;
    expect(unfold.textContent).toContain('In view');
    expect(document.activeElement).toBe(unfold);
    unfold.click();
    await stable();
    await stable();
    expect(document.activeElement).toBe(summary()?.querySelector('header button'));
    expect(summary()).not.toBeNull();
    expect(sessionStorage.getItem(SUMMARY_STORAGE_KEY)).toBeNull();
  });

  it('opens folded when the tab folded it before', async () => {
    sessionStorage.setItem(SUMMARY_STORAGE_KEY, 'folded');
    const { summary, el } = await open('/gods-eye');
    expect(summary()).toBeNull();
    expect(el.querySelector('lx-gods-eye-view-summary .unfold button')).not.toBeNull();
  });
});

/** A live layer of earthquakes (ADR-0050) over Testland's counties, its feed answered with the real sample. */
describe("God's Eye view summary: live events in view", () => {
  const layer: LiveLayerInfo = {
    id: 'quakes',
    countryCode: 'XX',
    title: 'Earthquakes now (USGS)',
    sourceIds: ['src'],
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson',
    kind: 'points',
    feed: 'usgs-geojson',
    refreshSeconds: 60,
    windows: ['hour', 'day', 'week'],
    bbox: [19.26, 42.61, 30.72, 49.27],
  };
  const day = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('counts the events in view and says when the newest happened', async () => {
    const catalog = { ...testCatalog(), live: [layer] };
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(catalog),
        { provide: LocatrixDataSource, useValue: new FakeDataSource(catalog) },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [{ path: 'gods-eye', component: GodsEyeComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/gods-eye?live=quakes', GodsEyeComponent);
    await harness.fixture.whenStable();
    TestBed.inject(HttpTestingController).expectOne(day).flush(USGS_FEED_SAMPLE);
    // The two Vrancea events of the sample (1977, 1986); the Alaskan ones are outside the layer's box.
    harness.routeDebugElement!.injector.get(GodsEyeViewport).box.set([26, 45, 27, 46]);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    const text = el.querySelector('lx-gods-eye-view-summary aside')?.textContent ?? '';
    expect(text).toContain('Live in view');
    expect(text).toContain('Earthquakes now (USGS)');
    expect(text).toMatch(/2 earthquakes in view, newest at \d\d:\d\d \([\d,]+ d ago\)/);
    expect(text).toContain('Live feed, not checked by Clar.');
    // A live layer is said once, in its own part, not again among the layers.
    expect(text).not.toContain('Layers on the map');
  });
});
