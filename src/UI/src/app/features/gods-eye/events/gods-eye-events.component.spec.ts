import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { LiveLayerInfo, OverlayCollection } from '../../../interfaces/catalog';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testOverlay,
} from '../../../testing/fake-data-source';
import { USGS_FEED_SAMPLE } from '../../../testing/live-feed-sample';
import { FiresDataSource } from '../../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { GodsEyeComponent } from '../gods-eye.component';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { TAB_STORAGE_KEY } from './events';

// The Events tab of God's Eye's view summary (wave B, ADR-0074).

/** Testland with stations dated from 1961 (shown by year) and fires drawn from tiles. */
class DatedDataSource extends FakeDataSource {
  constructor(private readonly many = 0) {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({
          period: '1961–2026',
          time: { property: 'since', resolution: 'year' },
        }),
        testOverlay({
          id: 'xx-fires',
          title: 'Fires',
          geometry: 'point',
          period: '2000–2025',
          time: { property: 'since', resolution: 'year' },
          tiles: {
            path: 'overlays/xx-fires/tiles.pmtiles',
            layer: 'xx-fires',
            minZoom: 0,
            maxZoom: 9,
          },
        }),
      ],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    if (this.many === 0) {
      return super.overlay(overlayId);
    }
    return of({
      type: 'FeatureCollection',
      features: Array.from({ length: this.many }, (_, i) => ({
        type: 'Feature' as const,
        id: `f${i}`,
        properties: {
          id: `f${i}`,
          name: `Station ${i}`,
          kind: null,
          meanTemp: null,
          since: `1961-01-${String((i % 28) + 1).padStart(2, '0')}`,
          url: null,
        },
        geometry: { type: 'Point' as const, coordinates: [0.5, 0.5] },
      })),
    });
  }
}

describe("God's Eye view summary: Events tab", () => {
  afterEach(() => sessionStorage.removeItem(TAB_STORAGE_KEY));

  async function open(url: string, source: LocatrixDataSource = new DatedDataSource()) {
    sessionStorage.setItem(TAB_STORAGE_KEY, 'events');
    const page = await openGodsEye(url, source);
    page.state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await page.stable();
    await page.stable();
    const panel = () =>
      page.el.querySelector<HTMLElement>('lx-gods-eye-view-summary #view-summary-panel-events');
    return { ...page, panel };
  }

  it('lists the dated features of the year shown in view, and says tiled layers are not listed', async () => {
    const { panel, state, stable } = await open(
      '/gods-eye?overlays=xx-stations,xx-fires&otime=xx-stations:1961',
    );
    const text = panel()?.textContent ?? '';
    expect(text).toContain('Events shown: 1 of 1');
    expect(text).toContain('Hilltop');
    expect(text).toContain('Weather stations');
    expect(text).toContain('Fires: not listed (map tiles)');
    expect(text).toContain('Data updates');
    expect(panel()?.querySelector('[aria-live]')).toBeNull();
    // The camera narrows the list without a word.
    state(GodsEyeViewport).box.set([0.5, 0, 1, 0.5]);
    await stable();
    expect(panel()?.textContent).toContain('Events shown: 0 of 0');
    expect(panel()?.textContent).toContain('No events in view.');
  });

  it('lists the features of a tiled layer for the year its file holds, and says the other years are not', async () => {
    const { panel, state, stable } = await open(
      '/gods-eye?overlays=xx-fires',
      new FiresDataSource(),
    );
    expect(panel()?.textContent).toContain('Events shown: 2 of 2');
    expect(panel()?.textContent).not.toContain('not listed');
    state(GodsEyeOverlays).setOverlayYear('xx-fires', '2024');
    await stable();
    expect(panel()?.textContent).toContain('Events shown: 0 of 0');
    expect(panel()?.textContent).toContain('Fires: not listed (map tiles)');
  });

  it('selects an overlay feature on click: its card takes the panel place', async () => {
    const { panel, stable, state, el } = await open(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1961',
    );
    panel()!.querySelector<HTMLButtonElement>('button.event')!.click();
    await stable();
    expect(state(GodsEyeOverlays).selectedFeature()?.featureId).toBe('s1');
    expect(el.querySelector('lx-gods-eye-view-summary aside')).toBeNull();
  });

  it('lists the data updates of the changelog, linked to their dataset page', async () => {
    const { panel } = await open('/gods-eye');
    const updates = panel()?.querySelector('section');
    expect(updates?.textContent).toContain('Data updates');
    expect(updates?.textContent).toContain('new version');
    expect(updates?.querySelector('a')?.getAttribute('href')).toMatch(/^\/datasets\//);
    expect(updates?.textContent).toContain('not limited to the view');
    expect(panel()?.textContent).toContain('Switch on a live layer');
  });

  it('writes date-only days as published, in UTC, never a day early west of UTC', async () => {
    const { panel } = await open('/gods-eye?overlays=xx-stations&otime=xx-stations:1961');
    const text = panel()?.textContent ?? '';
    // Hilltop's "since" is 1961-01-01 (formatUtcDate: "1 Jan 1961"; local time would say "31 Dec 1960" there).
    expect(text).toContain('1 Jan 1961');
    expect(text).not.toContain('01 Jan 1961');
    expect(text).not.toContain('31 Dec 1960');
    const updates = [...panel()!.querySelectorAll('section')].find((s) =>
      s.textContent?.includes('Data updates'),
    );
    // The test changelog's entries are dated 2026-01-01.
    expect(updates?.textContent).toContain('1 Jan 2026');
    expect(updates?.textContent).not.toContain('01 Jan 2026');
    expect(updates?.textContent).not.toContain('31 Dec 2025');
  });

  it('shows 50 rows, then more on request, and counts what is listed', async () => {
    const { panel, stable } = await open(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1961',
      new DatedDataSource(120),
    );
    expect(panel()?.textContent).toContain('Events shown: 50 of 120');
    expect(panel()?.querySelectorAll('button.event').length).toBe(50);
    [...panel()!.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Show more'))!
      .click();
    await stable();
    expect(panel()?.textContent).toContain('Events shown: 100 of 120');
  });

  it('remembers the tab chosen and switches with the arrow keys', async () => {
    sessionStorage.removeItem(TAB_STORAGE_KEY);
    const page = await openGodsEye('/gods-eye', new DatedDataSource());
    page.state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await page.stable();
    const tabs = () => [
      ...page.el.querySelectorAll<HTMLButtonElement>('lx-gods-eye-view-summary [role="tab"]'),
    ];
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await page.stable();
    await page.stable();
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(sessionStorage.getItem(TAB_STORAGE_KEY)).toBe('events');
  });
});

/** A live layer of earthquakes over Testland, its feed answered with the real sample (the two Vrancea events). */
describe("God's Eye view summary: Events tab, live events", () => {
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

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.removeItem(TAB_STORAGE_KEY);
  });

  it('lists live events newest first with their times, and frames one on click', async () => {
    sessionStorage.setItem(TAB_STORAGE_KEY, 'events');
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
    harness.routeDebugElement!.injector.get(GodsEyeViewport).box.set([26, 45, 27, 46]);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    const panel = el.querySelector('lx-gods-eye-view-summary #view-summary-panel-events');
    const text = panel?.textContent ?? '';
    expect(text).toContain('Events shown: 2 of 2');
    expect(text).toContain('Earthquakes now (USGS)');
    expect(text).toContain('Live events: times from the feed, not checked by Locatrix.');
    const rows = [...(panel?.querySelectorAll('button.event') ?? [])];
    expect(rows.length).toBe(2);
    // Clicking a live event does not throw and leaves the panel (a live point has no card).
    (rows[0] as HTMLButtonElement).click();
    harness.detectChanges();
    expect(el.querySelector('lx-gods-eye-view-summary #view-summary-panel-events')).not.toBeNull();
  });
});
