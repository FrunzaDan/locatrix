import { MAP_INK } from '../../../../core/theme/palette';
import type { TransitFeed } from '../../../../interfaces/transit';
import { TEST_TRANSIT_FEED } from '../../../../testing/test-transit';
import {
  chosenStopLayer,
  stopIcons,
  stopKind,
  stopPoints,
  stopsLayer,
  stopTitle,
} from './stop-map';

const feeds = (feed: TransitFeed) => [{ feed, name: 'Northtown · NT' }];

describe('the city stops on the map', () => {
  it('are rings with the lines that stop there, named as the link names them', () => {
    const layer = stopsLayer(stopPoints(feeds(TEST_TRANSIT_FEED)), stopIcons(['bus', 'tram']));
    expect(layer).toMatchObject({ id: 'transit-stops', color: MAP_INK.hatch, outlined: true });
    expect(layer.group).toBe(false);
    const { features } = stopPoints(feeds(TEST_TRANSIT_FEED));
    expect(features.map((f) => [f.id, f.properties['kind'], f.properties['lines']])).toEqual([
      ['gtfs-xx-northtown/m/1', 'several', '1, T2'],
      ['gtfs-xx-northtown/s', 'bus', '1'],
      ['gtfs-xx-northtown/p', 'several', '1, T2'],
    ]);
    expect(layer.describe(features[1].properties)).toEqual([
      'Lines: 1',
      'Northtown · NT',
      'Choose it for its scheduled departures',
    ]);
  });

  it('have the icon of their one kind of vehicle, and a plain ring where they differ', () => {
    expect(stopKind(['bus'])).toBe('bus');
    expect(stopKind(['bus', 'trolleybus'])).toBe('bus');
    expect(stopKind(['bus', 'tram'])).toBe('several');
  });

  it('leave out the stops of an older file, which have no id', () => {
    const stops = TEST_TRANSIT_FEED.stops.map((s) => ({ ...s, id: undefined }));
    expect(stopPoints(feeds({ ...TEST_TRANSIT_FEED, stops })).features).toEqual([]);
  });

  it('show the chosen one alone, and its platform in the name', () => {
    const layer = chosenStopLayer(TEST_TRANSIT_FEED, 'Northtown · NT', 1, 'directions_bus');
    expect('features' in layer.data && layer.data.features.map((f) => f.id)).toEqual([
      'gtfs-xx-northtown/s',
    ]);
    expect(stopTitle({ name: 'Station', longitude: 0, latitude: 0, platform: '2' })).toBe(
      'Station, platform 2',
    );
  });
});
