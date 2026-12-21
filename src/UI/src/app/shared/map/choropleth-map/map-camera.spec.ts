import { Map as MapLibreMap } from 'maplibre-gl';
import { currentBounds, frameIfUnplaced, reportShown, roundedPosition } from './map-camera';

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

  it('says the bounds and the unrounded zoom on load, before any move, and after each move', () => {
    const on = new Map<string, () => void>();
    let zoom = 4.7;
    const map = {
      getBounds: () => ({
        getWest: () => 20,
        getSouth: () => 43,
        getEast: () => 29,
        getNorth: () => 48,
      }),
      getZoom: () => zoom,
      once: (event: string, run: () => void) => on.set(event, run),
      on: (event: string, run: () => void) => on.set(event, run),
    } as unknown as MapLibreMap;
    const bounds = vi.fn();
    const zooms: number[] = [];
    reportShown(map, { emit: bounds }, { emit: (z) => zooms.push(z) });
    expect(zooms).toEqual([]);
    on.get('load')!();
    zoom = 5.996;
    on.get('moveend')!();
    expect(zooms).toEqual([4.7, 5.996]);
    expect(bounds.mock.calls).toEqual([[[20, 43, 29, 48]], [[20, 43, 29, 48]]]);
  });

  it('frames the country when its box arrives after the map, and never moves a camera already placed', () => {
    const fitBounds = vi.fn();
    const at = (lng: number, lat: number) =>
      ({ getCenter: () => ({ lng, lat }), fitBounds }) as unknown as MapLibreMap;
    frameIfUnplaced(at(0, 0), null);
    frameIfUnplaced(at(25, 46), [20, 43, 30, 48]);
    expect(fitBounds).not.toHaveBeenCalled();
    frameIfUnplaced(at(0, -1e-14), [20, 43, 30, 48]);
    expect(fitBounds).toHaveBeenCalledExactlyOnceWith([20, 43, 30, 48], {
      padding: 24,
      duration: 0,
    });
  });

  it('rounds a pointer position to 5 decimals', () => {
    expect(roundedPosition(21.2272449, 45.7488716)).toEqual([21.22724, 45.74887]);
  });
});
