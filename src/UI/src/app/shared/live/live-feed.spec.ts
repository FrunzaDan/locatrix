import { LiveLayerInfo } from '../../interfaces/catalog';
import { parseUsgsFeed } from './usgs-earthquakes.adapter';
import { USGS_FEED_SAMPLE } from '../../testing/live-feed-sample';
import {
  ageOpacity,
  byNewest,
  inBox,
  liveUrl,
  liveWindow,
  newEventIds,
  OLDEST_OPACITY,
  windowMillis,
} from './live-feed';

const LAYER: LiveLayerInfo = {
  id: 'quakes',
  countryCode: 'XX',
  title: 'Quakes',
  sourceIds: ['usgs-comcat'],
  url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson',
  kind: 'points',
  feed: 'usgs-geojson',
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
