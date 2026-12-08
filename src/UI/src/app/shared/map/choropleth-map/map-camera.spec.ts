import { Map as MapLibreMap } from 'maplibre-gl';
import { currentBounds, roundedPosition } from './map-camera';

describe('map camera readings (wave A)', () => {
  it('reports the bounds as [west, south, east, north] rounded to 4 decimals', () => {
    const map = {
      getBounds: () => ({
        getWest: () => 20.123456,
        getSouth: () => 43.987654,
        getEast: () => 29.5,
        getNorth: () => 48.2,
      }),
    } as unknown as MapLibreMap;
    expect(currentBounds(map)).toEqual([20.1235, 43.9877, 29.5, 48.2]);
  });

  it('rounds a pointer position to 5 decimals', () => {
    expect(roundedPosition(21.2272449, 45.7488716)).toEqual([21.22724, 45.74887]);
  });
});
