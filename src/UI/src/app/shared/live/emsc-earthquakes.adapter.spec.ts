import { EMSC_FEED_SAMPLE } from '../../testing/live-feed-sample';
import { EMSC_EARTHQUAKES, parseEmscFeed } from './emsc-earthquakes.adapter';
import { USGS_EARTHQUAKES } from './usgs-earthquakes.adapter';

describe('EMSC earthquakes adapter', () => {
  it('reads the ISO time, magnitude, positive depth, region and event page as given', () => {
    const feed = parseEmscFeed(EMSC_FEED_SAMPLE)!;
    expect([feed.skipped, feed.generated, feed.events.length]).toEqual([0, null, 3]);
    expect(feed.events[0]).toEqual({
      id: '20261207_0000016',
      lng: 26.9626,
      lat: 46.2099,
      time: Date.UTC(2026, 11, 7, 0, 51, 40, 880),
      place: 'ROMANIA',
      url: 'https://www.seismicportal.eu/eventdetails.html?unid=20261207_0000016',
      values: { magnitude: 2.5, depthKm: 14.6 },
    });
    expect(feed.events[1].values).toEqual({ magnitude: 5.3, depthKm: 120.8 });
    expect(feed.events[2].place).toBe('HUNGARY');
  });

  it('takes the depth from the negative third coordinate when the properties give none', () => {
    const [first] = EMSC_FEED_SAMPLE.features;
    const properties = Object.fromEntries(
      Object.entries(first.properties).filter(([key]) => key !== 'depth'),
    );
    const feed = parseEmscFeed({
      type: 'FeatureCollection',
      features: [{ ...first, properties }],
    })!;
    expect(feed.events[0].values['depthKm']).toBe(14.6);
  });

  it('skips features without an id, a position or an ISO UTC time, and refuses what is not a collection', () => {
    const [good] = EMSC_FEED_SAMPLE.features;
    const feed = parseEmscFeed({
      type: 'FeatureCollection',
      features: [
        good,
        { ...good, id: '' },
        { ...good, geometry: { type: 'Point', coordinates: [200, 46] } },
        { ...good, properties: { ...good.properties, time: 1796428816000 } },
        { ...good, properties: { ...good.properties, time: '2026-12-07 00:51' } },
        null,
      ],
    })!;
    expect([feed.events.length, feed.skipped]).toEqual([1, 5]);
    expect(parseEmscFeed({ type: 'Feature' })).toBeNull();
    expect(parseEmscFeed('')).toBeNull();
  });

  it('takes an answer without a body (204: no earthquake in the window) for a feed with no events', () => {
    expect(parseEmscFeed(null)).toEqual({ events: [], generated: null, skipped: 0 });
  });

  it('links no event page for an odd event id', () => {
    const [good] = EMSC_FEED_SAMPLE.features;
    const odd = { ...good, properties: { ...good.properties, unid: '../x?y' } };
    expect(parseEmscFeed({ type: 'FeatureCollection', features: [odd] })!.events[0].url).toBeNull();
  });

  it('speaks of earthquakes with the USGS words, under its own feed kind', () => {
    expect(EMSC_EARTHQUAKES.feed).toBe('emsc-fdsn-geojson');
    expect(EMSC_EARTHQUAKES.columns).toBe(USGS_EARTHQUAKES.columns);
    expect(EMSC_EARTHQUAKES.summary).toBe(USGS_EARTHQUAKES.summary);
  });
});
