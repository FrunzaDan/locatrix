import { LiveLayerInfo } from '../interfaces/catalog';
import { USGS_FEED_SAMPLE } from '../testing/live-feed-sample';
import {
  ageOpacity,
  byNewest,
  inBox,
  liveUrl,
  liveWindow,
  newEventIds,
  OLDEST_OPACITY,
  parseUsgsFeed,
  windowMillis,
} from './live-feed';

const LAYER: LiveLayerInfo = {
  id: 'quakes',
  countryCode: 'XX',
  title: 'Quakes',
  sourceIds: ['usgs-comcat'],
  url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson',
  kind: 'points',
  refreshSeconds: 60,
  windows: ['hour', 'day', 'week'],
  bbox: [19.26, 42.61, 30.72, 49.27],
};

describe('live-feed', () => {
  it('builds the URL only from the catalog template and a window the layer lists', () => {
    expect(liveUrl(LAYER, 'day')).toBe(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
    );
    expect(liveUrl(LAYER, 'month')).toBeNull();
    expect(liveUrl(LAYER, '../../evil')).toBeNull();
    expect(liveUrl(LAYER, null)).toBeNull();
    expect(liveUrl({ ...LAYER, url: 'http://example.org/all_{window}.geojson' }, 'day')).toBeNull();
    expect(
      liveUrl({ ...LAYER, url: 'https://example.org/fixed.json', windows: undefined }, null),
    ).toBe('https://example.org/fixed.json');
    expect(liveUrl({ ...LAYER, url: 'https://example.org/fixed.json' }, 'day')).toBeNull();
  });

  it('takes the asked window when offered, else a day, else the first', () => {
    expect(liveWindow(LAYER, 'week')).toBe('week');
    expect(liveWindow(LAYER, 'year')).toBe('day');
    expect(liveWindow(LAYER, undefined)).toBe('day');
    expect(liveWindow({ ...LAYER, windows: ['hour', 'week'] }, null)).toBe('hour');
    expect(liveWindow({ ...LAYER, windows: undefined }, 'day')).toBeNull();
  });

  it('reads magnitude, time, depth and the place text as given', () => {
    const feed = parseUsgsFeed(USGS_FEED_SAMPLE)!;
    expect(feed.skipped).toBe(0);
    expect(feed.generated).toBe(1796428816000);
    expect(feed.events).toHaveLength(5);
    expect(feed.events[0]).toEqual({
      id: 'aka2026yahiql',
      lng: -145.533,
      lat: 63.367,
      depthKm: 0.6,
      magnitude: 2.7,
      time: 1796428698852,
      place: '31 km N of Paxson, Alaska',
      url: 'https://earthquake.usgs.gov/earthquakes/eventpage/aka2026yahiql',
    });
    const vrancea = feed.events.find((e) => e.id === 'usp0000mtc')!;
    expect([vrancea.magnitude, vrancea.depthKm, vrancea.place]).toEqual([
      7.5,
      94,
      '2 km N of Spulber, Romania',
    ]);
  });

  it('skips features without an id, a position or a time, and refuses what is not a collection', () => {
    const [good] = USGS_FEED_SAMPLE.features;
    const feed = parseUsgsFeed({
      type: 'FeatureCollection',
      features: [
        good,
        { ...good, id: undefined },
        { ...good, geometry: { type: 'Point', coordinates: [200, 10] } },
        { ...good, properties: { ...good.properties, time: 'yesterday' } },
        null,
      ],
    })!;
    expect(feed.events.map((e) => e.id)).toEqual([good.id]);
    expect(feed.skipped).toBe(4);
    expect(feed.generated).toBeNull();
    expect(parseUsgsFeed({ type: 'Feature' })).toBeNull();
    expect(parseUsgsFeed('<html>')).toBeNull();
    expect(parseUsgsFeed(null)).toBeNull();
  });

  it('keeps an event link only over https and a missing magnitude or depth as null', () => {
    const [good] = USGS_FEED_SAMPLE.features;
    const feed = parseUsgsFeed({
      type: 'FeatureCollection',
      features: [
        {
          ...good,
          properties: { ...good.properties, mag: null, url: 'javascript:alert(1)' },
          geometry: { type: 'Point', coordinates: [1, 2] },
        },
      ],
    })!;
    expect(feed.events[0]).toMatchObject({ magnitude: null, depthKm: null, url: null });
  });

  it('keeps the events inside the box, edges included', () => {
    const events = parseUsgsFeed(USGS_FEED_SAMPLE)!.events;
    expect(inBox(events, LAYER.bbox).map((e) => e.id)).toEqual(['usp0000mtc', 'usp0002xpm']);
    expect(inBox(events, [26.761, 45.772, 26.761, 45.772]).map((e) => e.id)).toEqual([
      'usp0000mtc',
    ]);
    expect(inBox(events, null)).toHaveLength(5);
  });

  it('orders newest first and finds the events that arrived since the last answer', () => {
    const events = parseUsgsFeed(USGS_FEED_SAMPLE)!.events;
    expect(byNewest(events).map((e) => e.id)).toEqual([
      'aka2026yahiql',
      'aka2026yahfru',
      'aka2026yahchd',
      'usp0002xpm',
      'usp0000mtc',
    ]);
    expect(newEventIds(null, events)).toEqual([]);
    expect(newEventIds(events.slice(1), events)).toEqual(['aka2026yahiql']);
  });

  it('fades events with age, never below the oldest opacity', () => {
    expect(ageOpacity(0, windowMillis('day'))).toBe(1);
    expect(ageOpacity(windowMillis('day') / 2, windowMillis('day'))).toBe(0.68);
    expect(ageOpacity(10 * windowMillis('day'), windowMillis('day'))).toBe(OLDEST_OPACITY);
    expect(ageOpacity(-5, windowMillis('hour'))).toBe(1);
    expect(windowMillis('week')).toBe(7 * 86_400_000);
  });
});
