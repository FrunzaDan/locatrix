import { USGS_FEED_SAMPLE } from '../../testing/live-feed-sample';
import { inBox } from './live-feed';
import { clockText } from './live-summary';
import {
  eventCells,
  liveSummary,
  parseUsgsFeed,
  USGS_EARTHQUAKES,
} from './usgs-earthquakes.adapter';

const EVENTS = parseUsgsFeed(USGS_FEED_SAMPLE)!.events;
const ROMANIA = inBox(EVENTS, [19.26, 42.61, 30.72, 49.27]);

describe('USGS earthquakes adapter', () => {
  it('reads magnitude, time, depth and the place text as given', () => {
    const feed = parseUsgsFeed(USGS_FEED_SAMPLE)!;
    expect(feed.skipped).toBe(0);
    expect(feed.generated).toBe(1796428816000);
    expect(feed.events).toHaveLength(5);
    expect(feed.events[0]).toEqual({
      id: 'aka2026yahiql',
      lng: -145.533,
      lat: 63.367,
      time: 1796428698852,
      place: '31 km N of Paxson, Alaska',
      url: 'https://earthquake.usgs.gov/earthquakes/eventpage/aka2026yahiql',
      values: { magnitude: 2.7, depthKm: 0.6 },
    });
    const vrancea = feed.events.find((e) => e.id === 'usp0000mtc')!;
    expect([vrancea.values['magnitude'], vrancea.values['depthKm'], vrancea.place]).toEqual([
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
    expect(feed.events[0]).toMatchObject({ values: { magnitude: null, depthKm: null }, url: null });
  });

  it('summarises the strongest event with the publisher place text', () => {
    const now = ROMANIA[0].time + 3_600_000;
    const text = liveSummary('Earthquakes now (USGS)', ROMANIA, 'week', now);
    expect(text).toContain('2 earthquakes in the last 7 days');
    expect(text).toContain('M 7.5, 94 km deep, 2 km N of Spulber, Romania');
    expect(liveSummary('Quakes', [], 'hour', now)).toBe(
      'Quakes: no earthquakes in the last hour in the area of the map.',
    );
    expect(liveSummary('Quakes', ROMANIA.slice(0, 1), 'day', now)).toContain('1 earthquake in');
  });

  it('gives a table row per event, under its columns', () => {
    const [vrancea] = ROMANIA;
    expect(eventCells(vrancea, vrancea.time + 120_000)).toEqual([
      'M 7.5',
      '94 km deep',
      `${clockText(vrancea.time)} (2 min ago)`,
      '2 km N of Spulber, Romania',
    ]);
    expect(USGS_EARTHQUAKES.columns).toEqual([
      'Magnitude',
      'Depth',
      'Time',
      'Place (as published)',
    ]);
  });

  it('words an event for the map, the dossier and the panel', () => {
    const [vrancea] = ROMANIA;
    const a = USGS_EARTHQUAKES;
    expect(a.name(vrancea)).toBe('M 7.5');
    expect(a.what(vrancea.values)).toBe('M 7.5, 94 km deep');
    expect(a.what({ magnitude: 'x' })).toBe('M ?');
    expect([a.nearbyLead(vrancea), a.nearbyDetail(vrancea)]).toEqual(['M 7.5', '94 km deep']);
    expect(a.nearbyNone(100, 'day')).toBe('No earthquakes within 100 km in the last 24 hours.');
    expect([a.count(1), a.count(3), a.rowsLabel]).toEqual([
      '1 earthquake',
      '3 earthquakes',
      'earthquakes',
    ]);
    expect(a.mapKey.trim()).toBe(
      'Rings: larger for a stronger earthquake, fainter when older. Not Locatrix data: never ranked, coloured by rating or stored.',
    );
    expect(a.size).toEqual({ value: 'magnitude', domain: [2, 7] });
  });
});
