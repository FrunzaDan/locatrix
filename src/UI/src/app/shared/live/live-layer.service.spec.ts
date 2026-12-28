import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LiveLayerInfo } from '../../interfaces/catalog';
import { EMSC_FEED_SAMPLE, USGS_FEED_SAMPLE } from '../../testing/live-feed-sample';
import { LiveLayerService } from './live-layer.service';

const LAYER: LiveLayerInfo = {
  id: 'ro-usgs-earthquakes',
  countryCode: 'RO',
  title: 'Earthquakes now (USGS)',
  sourceIds: ['usgs-comcat'],
  url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson',
  kind: 'points',
  feed: 'usgs-geojson',
  refreshSeconds: 60,
  windows: ['hour', 'day', 'week'],
  bbox: [19.26, 42.61, 30.72, 49.27],
};
const EMSC: LiveLayerInfo = {
  ...LAYER,
  id: 'ro-emsc-earthquakes',
  title: 'Earthquakes now (EMSC)',
  sourceIds: ['emsc-seismicportal'],
  url: 'https://www.seismicportal.eu/fdsnws/event/1/query?format=json&starttime={start}',
  feed: 'emsc-fdsn-geojson',
};
const DAY = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const WEEK = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson';

describe('LiveLayerService', () => {
  let service: LiveLayerService;
  let http: HttpTestingController;
  const flush = () => TestBed.inject(ApplicationRef).tick();

  beforeEach(() => {
    vi.useFakeTimers({ now: 1796428816000 });
    TestBed.configureTestingModule({
      providers: [LiveLayerService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LiveLayerService);
    http = TestBed.inject(HttpTestingController);
    service.layers.set([LAYER]);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('fetches nothing while every layer is off', () => {
    flush();
    vi.advanceTimersByTime(5 * 60_000);
    http.expectNone(() => true);
    expect(service.running()).toBe(false);
  });

  it('never requests a URL that is not in the catalog: unknown ids and windows are ignored', () => {
    service.activeIds.set(['evil', 'ro-usgs-earthquakes']);
    service.window.set('../../other');
    flush();
    const requests = http.match(() => true);
    expect(requests.map((r) => r.request.url)).toEqual([DAY]);
    requests[0].flush(USGS_FEED_SAMPLE);
  });

  it('fills in the start of an EMSC window at each request and keeps the layer live between polls', () => {
    const at = (start: string) =>
      `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&starttime=${start}`;
    service.layers.set([EMSC]);
    service.activeIds.set(['ro-emsc-earthquakes']);
    flush();
    // A day before 2026-12-05T00:00:16Z, to the minute.
    http.expectOne(at('2026-12-04T00:00:00')).flush(EMSC_FEED_SAMPLE);
    flush();
    expect(service.views()[0].events!.map((e) => e.id)).toEqual([
      '20261207_0000016',
      '20261118_0000012',
      '20261117_0000359',
    ]);
    vi.advanceTimersByTime(60_000);
    expect(service.stateOf(service.views()[0])).toBe('live');
    http.expectOne(at('2026-12-04T00:01:00')).flush(EMSC_FEED_SAMPLE);
    expect(service.views()[0].answers).toBe(2);
  });

  it('is live with no events when EMSC has no earthquake in the window (204), and drops those that left it', () => {
    service.layers.set([EMSC]);
    service.activeIds.set([EMSC.id]);
    flush();
    const answer = () => http.expectOne((r) => r.url.startsWith('https://www.seismicportal.eu/'));
    answer().flush(EMSC_FEED_SAMPLE);
    vi.advanceTimersByTime(60_000);
    answer().flush(null, { status: 204, statusText: 'No Content' });
    expect(service.views()[0].events).toEqual([]);
    expect(service.stateOf(service.views()[0])).toBe('live');
  });

  it('polls at the layer cadence, never faster, and keeps the events in the box', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    flush();
    const [view] = service.views();
    expect(view.events!.map((e) => e.id)).toEqual(['usp0002xpm', 'usp0000mtc']);
    expect(view.adapter.feed).toBe('usgs-geojson');
    expect(service.stateOf(view)).toBe('live');

    vi.advanceTimersByTime(59_000);
    http.expectNone(DAY);
    vi.advanceTimersByTime(1_000);
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
  });

  it('marks events that arrive with a later answer as fresh', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    const [first, ...rest] = USGS_FEED_SAMPLE.features;
    http.expectOne(DAY).flush({ ...USGS_FEED_SAMPLE, features: rest });
    expect(service.views()[0].fresh).toEqual([]);
    vi.advanceTimersByTime(60_000);
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    expect(service.views()[0].fresh).toEqual([first.id]);
    expect(service.views()[0].answers).toBe(2);
  });

  it('is failed when the first answer fails, and stale after 3 periods without success', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush('', { status: 503, statusText: 'Unavailable' });
    expect(service.stateOf(service.views()[0])).toBe('failed');

    vi.advanceTimersByTime(60_000);
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(60_000);
      http.expectOne(DAY).flush('', { status: 500, statusText: 'Error' });
    }
    expect(service.stateOf(service.views()[0])).toBe('stale');
  });

  it('fetches the other window at once when the window changes', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    service.window.set('week');
    flush();
    http.expectOne(WEEK).flush(USGS_FEED_SAMPLE);
    expect(service.views()[0].window).toBe('week');
  });

  it('pauses while the map shows history and resumes with Now', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    service.history.set(true);
    flush();
    expect(service.pause()).toBe('history');
    vi.advanceTimersByTime(5 * 60_000);
    http.expectNone(DAY);
    service.history.set(false);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
  });

  it('pauses after 10 minutes without interaction until resumed', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    for (let i = 0; i < 9; i++) {
      vi.advanceTimersByTime(60_000);
      http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    }
    vi.advanceTimersByTime(60_000);
    flush();
    http.expectNone(DAY);
    expect(service.pause()).toBe('idle');
    vi.advanceTimersByTime(10 * 60_000);
    http.expectNone(DAY);

    service.resume();
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    expect(service.pause()).toBeNull();
  });

  it('counts a key press as interaction', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    for (let i = 0; i < 12; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      vi.advanceTimersByTime(60_000);
      http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    }
    expect(service.pause()).toBeNull();
  });

  it('drops a layer switched off: no more requests, its answers forgotten', () => {
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
    service.activeIds.set([]);
    flush();
    vi.advanceTimersByTime(5 * 60_000);
    http.expectNone(DAY);
    service.activeIds.set(['ro-usgs-earthquakes']);
    flush();
    expect(service.views()[0].events).toBeNull();
    http.expectOne(DAY).flush(USGS_FEED_SAMPLE);
  });

  it('never fetches or draws a layer of a feed kind it cannot read, and says so once in the console', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Drawn as points like the USGS layer, but read by no adapter of this build (ADR-0063).
    const lines: LiveLayerInfo = { ...LAYER, id: 'tracks', feed: 'gtfs-rt' };
    service.layers.set([LAYER, lines]);
    service.activeIds.set(['tracks']);
    flush();
    vi.advanceTimersByTime(5 * 60_000);
    flush();
    http.expectNone(() => true);
    expect(service.views()).toEqual([]);
    expect(service.running()).toBe(false);
    expect(service.unknown().map((l) => l.id)).toEqual(['tracks']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('unknown feed kind "gtfs-rt"');
    warn.mockRestore();
  });
});
