import { stationIndex } from '../../../shared/timetable/timetable-days';
import { trainTrips } from '../../../shared/timetable/train-trips';
import { TEST_TIMETABLE, TEST_TRACKS } from '../../../testing/test-timetable';
import { RailTracks } from '../timetable/rail-tracks';
import {
  drawTrip,
  tripLayers,
  TRIP_STATIONS_LAYER,
  TRIP_STRAIGHT_LAYER,
  TRIP_TRACK_LAYER,
} from './trip-map';

const stations = stationIndex(TEST_TIMETABLE);
const trip = (to: string) =>
  trainTrips(TEST_TIMETABLE, {
    from: '1',
    to,
    date: '2026-12-15',
    by: 'departure',
    start: 0,
    end: 43_200,
  }).trips[0];
const tracks = new RailTracks(TEST_TRACKS);

describe('a trip on the map', () => {
  it('runs on the track where it is known, from the end of the track, not the station beside it', () => {
    const drawing = drawTrip(trip('2'), [], stations, tracks);
    expect(drawing.tracks.features.map((f) => f.geometry.coordinates)).toEqual([
      TEST_TRACKS.legs[0].line,
    ]);
    expect(drawing.straight.features).toEqual([]);
    expect(
      drawing.stations.features.map((f) => [f.properties['name'], f.geometry.coordinates]),
    ).toEqual([
      ['Alpha', [0.201, 0.2]],
      ['Beta', [0.6, 0.599]],
    ]);
    expect(drawing.box).toEqual([0.201, 0.2, 0.6, 0.599]);
    const [line, points] = tripLayers(drawing, '© Track mappers');
    expect([line.id, line.dashed, line.attribution]).toEqual([
      TRIP_TRACK_LAYER,
      undefined,
      '© Track mappers',
    ]);
    expect(points.id).toBe(TRIP_STATIONS_LAYER);
  });

  it('is a dashed straight line without tracks', () => {
    const drawing = drawTrip(trip('2'), [], stations, null);
    expect(drawing.straight.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [0.2, 0.2],
        [0.6, 0.6],
      ],
    ]);
    const [line] = tripLayers(drawing, '');
    expect([line.id, line.dashed]).toEqual([TRIP_STRAIGHT_LAYER, true]);
    expect(line.describe(drawing.straight.features[0].properties)[1]).toBe(
      'Straight line between the stops, not the track',
    );
  });

  it('names the stations it cannot place, and marks the two asked about while there is no trip', () => {
    const drawing = drawTrip(trip('3'), [], stations, tracks);
    expect(drawing.unplaced).toEqual(['Gamma']);
    expect(drawing.straight.features).toEqual([]);
    const ends = drawTrip(null, [stations.get('1')!, stations.get('3')!], stations, tracks);
    expect(ends.stations.features.map((f) => f.properties['name'])).toEqual(['Alpha']);
    expect(ends.unplaced).toEqual(['Gamma']);
  });
});
