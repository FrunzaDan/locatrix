import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Catalog, LiveLayerInfo, SceneInfo } from '../../../interfaces/catalog';
import { Observable, of } from 'rxjs';
import { BoundaryCollection } from '../../../interfaces/geography';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { FakeDataSource, provideFakeData, testCatalog } from '../../../testing/fake-data-source';
import { USGS_FEED_SAMPLE } from '../../../testing/live-feed-sample';
import { sceneMapQuery } from '../scenes/scene-url';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeComponent } from '../gods-eye.component';
import { GodsEyeViewport } from '../gods-eye-viewport.service';

const LAYER: LiveLayerInfo = {
  id: 'quakes',
  countryCode: 'XX',
  title: 'Earthquakes now (USGS)',
  sourceIds: ['usgs-comcat'],
  url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson',
  kind: 'points',
  feed: 'usgs-geojson',
  refreshSeconds: 60,
  windows: ['hour', 'day', 'week'],
  bbox: [19.26, 42.61, 30.72, 49.27],
};
const DAY = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const WEEK = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson';

/** A layer of a feed kind no adapter reads (ADR-0063): listed by a newer pipeline than this build, say. */
const TRACKS: LiveLayerInfo = { ...LAYER, id: 'tracks', title: 'Tracks now', feed: 'gtfs-rt' };

function liveCatalog(live: readonly LiveLayerInfo[] = [LAYER]): Catalog {
  const base = testCatalog();
  return {
    ...base,
    sources: [
      ...base.sources,
      {
        id: 'usgs-comcat',
        name: 'USGS earthquake catalogue (ComCat)',
        publisher: 'U.S. Geological Survey',
        url: 'https://earthquake.usgs.gov/earthquakes/search/',
        licence: {
          id: 'us-public-domain',
          name: 'U.S. Public Domain (USGS-authored data)',
          url: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
          commercialUse: 'allowed',
        },
        attribution: 'Earthquakes: U.S. Geological Survey',
      },
    ],
    live,
  };
}

/** Square regions: North far from the sample's events, South around the Vrancea epicentres of the sample. */
class SquaresDataSource extends FakeDataSource {
  override boundaries(): Observable<BoundaryCollection> {
    const square = (id: string, name: string, [w, s, e, n]: readonly number[]) => ({
      type: 'Feature' as const,
      id,
      properties: { id, name },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [w, s],
            [e, s],
            [e, n],
            [w, n],
            [w, s],
          ],
        ],
      },
    });
    return of({
      type: 'FeatureCollection',
      features: [
        square('XX1', 'North', [0, 0, 1, 1]),
        square('XX2', 'South', [26.5, 45.6, 26.9, 45.9]),
      ],
    } as BoundaryCollection);
  }
}

async function open(url: string, live: readonly LiveLayerInfo[] = [LAYER]) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(liveCatalog(live)),
      { provide: LocatrixDataSource, useValue: new SquaresDataSource(liveCatalog(live)) },
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  const stable = async () => {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  return {
    el: harness.routeNativeElement as HTMLElement,
    http: TestBed.inject(HttpTestingController),
    router: TestBed.inject(Router),
    stable,
    viewport: () => harness.routeDebugElement!.injector.get(GodsEyeViewport),
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
  };
}

const query = (router: Router) => router.parseUrl(router.url).queryParamMap;
const liveSection = (el: HTMLElement) => el.querySelector('lx-gods-eye-live') as HTMLElement;
/** The live section of the timeline bar (wave B, ADR-0074): History | Now and the window. */
const liveTime = (el: HTMLElement) =>
  el.querySelector('lx-gods-eye-timeline [data-testid="timeline-live"]') as HTMLElement;

describe("God's Eye live layers (ADR-0050)", () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lists the live layer switched off by default and fetches nothing', async () => {
    const { el, http, router } = await open('/gods-eye');
    const section = liveSection(el);
    expect(section.textContent).toContain('Earthquakes now (USGS)');
    expect(section.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
    expect(section.textContent).not.toContain('not checked by Clar');
    http.expectNone(() => true);
    expect(query(router).get('live')).toBeNull();
    // The timeline has no live section while no live layer is on.
    expect(liveTime(el)).toBeNull();
  });

  it('ignores an id the catalog does not list and never fetches it', async () => {
    const { http, router } = await open('/gods-eye?live=evil,https%3A%2F%2Fexample.org');
    http.expectNone(() => true);
    expect(query(router).get('live')).toBeNull();
  });

  it('shows the chip, the state and the source once switched on from the link', async () => {
    const { el, http, router, stable, map } = await open('/gods-eye?live=quakes');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const section = liveSection(el);
    expect(section.textContent).toContain('Live · not checked by Clar');
    expect(section.textContent).toContain('updated');
    expect(section.textContent).toContain('Earthquakes now (USGS) is live.');
    const links = [...section.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('https://earthquake.usgs.gov/earthquakes/search/');
    expect(links).toContain(
      'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
    );
    expect(section.textContent).toContain('2 earthquakes in the last 24 hours');
    expect(query(router).get('live')).toBe('quakes');
    expect(query(router).get('lwin')).toBeNull();
    // On the map: rings in map ink, sized by magnitude, fading with age.
    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'live:quakes')!;
    expect(layer.outlined).toBe(true);
    expect(layer.opacityBy).toBe('opacity');
    expect('features' in layer.data && layer.data.features.map((f) => f.id)).toEqual([
      'usp0002xpm',
      'usp0000mtc',
    ]);
    expect(
      map()
        .extraKeys()
        .map((k) => k.keys[0]),
    ).toEqual(['h', 'l', '/', 'm']);
    // The states region says it once; the attribution credits the source.
    expect(el.querySelector('.stage > [role="status"]')?.textContent).toContain('is live.');
  });

  it("shows the live layer's events in the map view, and nothing before the view is known", async () => {
    const { el, http, stable, viewport: getViewport } = await open('/gods-eye?live=quakes');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    expect(liveSection(el).querySelector('.in-view')).toBeNull();
    const viewport = getViewport();
    viewport.box.set([-180, -90, 180, 90]);
    await stable();
    expect(liveSection(el).querySelector('.in-view')?.textContent).toContain(
      '2 earthquakes in view',
    );
    viewport.box.set([0, 0, 1, 1]);
    await stable();
    expect(liveSection(el).querySelector('.in-view')?.textContent).toContain(
      '0 earthquakes in view',
    );
  });

  it('fetches the other window and keeps it in the link', async () => {
    const { el, http, router, stable, map } = await open('/gods-eye?live=quakes');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const drawn = () =>
      map()
        .featureLayers()
        .find((l) => l.id === 'live:quakes')!;
    const first = drawn();
    // The tooltip says how old an event is, as the time of day alone reads as today's.
    expect(first.describe({ magnitude: 3.2, time: Date.now() - 5 * 86_400_000 })[1]).toMatch(
      /^\d\d:\d\d.* \(5 d ago\)$/,
    );
    // One window choice, in the timeline bar; the panel has none.
    expect(liveSection(el).querySelector('.windows')).toBeNull();
    const week = [...liveTime(el).querySelectorAll('.windows button')].find(
      (b) => b.textContent?.trim() === '7 d',
    ) as HTMLButtonElement;
    week.click();
    await stable();
    http.expectOne(WEEK).flush(USGS_FEED_SAMPLE);
    await stable();
    // A new answer gives the map new points with the same options, so it does not draw the layer again.
    expect(drawn().data).not.toBe(first.data);
    expect(drawn().sizeBy).toBe(first.sizeBy);
    expect(drawn().describe).toBe(first.describe);
    expect(query(router).get('lwin')).toBe('week');
    expect(liveSection(el).textContent).toContain('in the last 7 days');
    expect(
      liveTime(el)
        .querySelector('.windows [aria-pressed="true"], .windows .mat-button-toggle-checked')
        ?.textContent?.trim(),
    ).toBe('7 d');
  });

  it('says the layer failed when the feed cannot be read', async () => {
    const { el, http, stable } = await open('/gods-eye?live=quakes&lwin=hour');
    http
      .expectOne('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson')
      .flush('', { status: 503, statusText: 'Unavailable' });
    await stable();
    expect(liveSection(el).textContent).toContain(
      'Earthquakes now (USGS) could not be loaded. Clar will try again.',
    );
  });

  it('lists live events as rows of the table view', async () => {
    const { el, http, stable } = await open('/gods-eye?live=quakes&table=1');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const table = el.querySelector('lx-feature-table.live-table') as HTMLElement;
    expect(table.textContent).toContain('2 km N of Spulber, Romania');
    expect(table.textContent).toContain('M 7.5');
    expect(table.textContent).toContain('94 km deep');
    expect(table.textContent).not.toContain('Alaska');
  });

  it('pauses with History and resumes with Now', async () => {
    const { el, http, stable } = await open('/gods-eye?layer=xx-population/population&live=quakes');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const toggle = (label: string) =>
      [...liveTime(el).querySelectorAll('.mode button')].find(
        (b) => b.textContent?.trim() === label,
      ) as HTMLButtonElement;
    expect(liveSection(el).querySelector('.mode')).toBeNull();
    expect(liveTime(el).textContent).toContain('Latest published: 2024');
    toggle('History').click();
    await stable();
    expect(liveSection(el).textContent).toContain('paused while the map shows history');
    toggle('Now').click();
    await stable();
    expect(liveSection(el).textContent).toContain('is live.');
  });

  it('reads the live summary on request', async () => {
    const { el, http, stable } = await open('/gods-eye?live=quakes');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    (liveSection(el).querySelector('button.summary') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 150));
    await stable();
    const region = el.querySelector('.live-summary-region')!;
    expect(region.textContent).toContain('2 earthquakes in the last 24 hours');
    expect(region.textContent).toContain('2 km N of Spulber, Romania');
  });

  it('adds "Around here now" to the dossier of the selected place, with the chip', async () => {
    const { el, http, stable } = await open('/gods-eye?live=quakes&place=XX1');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const nearby = el.querySelector('lx-place-dossier lx-live-nearby') as HTMLElement;
    expect(nearby.textContent).toContain('Around here now');
    expect(nearby.textContent).toContain('Live · not checked by Clar');
    // North lies far from the sample's events.
    expect(nearby.textContent).toContain('No earthquakes within 100 km in the last 24 hours.');
  });

  it('lists the events within 100 km of the selected place, newest first, with their distance', async () => {
    const { el, http, stable } = await open('/gods-eye?live=quakes&place=XX2');
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const items = [...el.querySelectorAll('lx-live-nearby li')].map((li) => li.textContent ?? '');
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('7 km NNE of Ca?oca, Romania');
    expect(items[0]).toContain('km away');
    expect(items[1]).toContain('M 7.5');
    expect(items[1]).toContain('inside the rectangle around the place');
  });

  it('says a layer of an unknown feed kind is not shown, and never fetches or draws it as earthquakes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { el, http, router, stable, map } = await open('/gods-eye?live=tracks,quakes', [
      LAYER,
      TRACKS,
    ]);
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    await stable();
    const section = liveSection(el);
    expect(section.querySelector('.unknown-kind')?.textContent).toContain(
      'Tracks now is not shown: this version of Clar cannot read its feed (kind "gtfs-rt").',
    );
    expect(section.querySelectorAll('[role="switch"]')).toHaveLength(1);
    expect(query(router).get('live')).toBe('quakes');
    expect(
      map()
        .featureLayers()
        .map((l) => l.id)
        .filter((id) => id.startsWith('live:')),
    ).toEqual(['live:quakes']);
    expect(
      warn.mock.calls.some((c) => String(c[0]).includes('"tracks": unknown feed kind "gtfs-rt"')),
    ).toBe(true);
    warn.mockRestore();
  });

  it('adds nothing to the dossier while every live layer is off', async () => {
    const { el } = await open('/gods-eye?place=XX1');
    expect(el.querySelector('lx-live-nearby')?.textContent?.trim() ?? '').toBe('');
  });
});

describe('Scenes and live layers', () => {
  it('never lets a scene switch a live layer on: a scene writes no live parameter', () => {
    const scene: SceneInfo = {
      id: 's',
      countryCode: 'XX',
      title: 't',
      question: 'q',
      lookFor: 'l',
      caveats: [],
      view: { level: 'nuts3', fill: { datasetId: 'a', indicatorId: 'b', period: '2024' } },
    };
    const keys = Object.keys(sceneMapQuery(scene));
    expect(keys).not.toContain('live');
    expect(keys).not.toContain('lwin');
  });
});
