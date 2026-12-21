import { OverlayInfo } from '../../interfaces/catalog';
import { byteSizeText, overlayLoadSize } from './overlay-size';

const BASE = {
  id: 'ro-earthquakes',
  path: 'overlays/ro-earthquakes/features.geojson',
} as OverlayInfo;

describe('overlay size', () => {
  it('writes kB below 1 MB and MB with one decimal from 1 MB, in the locale', () => {
    // Sizes measured with stat on the published files (2026-12-14).
    expect(byteSizeText(432_078, 'en-GB')).toBe('432 kB');
    expect(byteSizeText(5_771_205, 'en-GB')).toBe('5.8 MB');
    expect(byteSizeText(1_000_000, 'en-GB')).toBe('1.0 MB');
    expect(byteSizeText(400, 'en-GB')).toBe('1 kB');
    expect(byteSizeText(5_771_205, 'ro')).toBe('5,8 MB');
  });

  it('writes nothing for an unknown size', () => {
    expect(byteSizeText(undefined, 'en-GB')).toBe('');
    expect(byteSizeText(0, 'en-GB')).toBe('');
    expect(byteSizeText(Number.NaN, 'en-GB')).toBe('');
  });

  it('costs an untiled overlay its GeoJSON and a tiled one at most its archive', () => {
    expect(overlayLoadSize({ ...BASE, byteSize: 432_078 })).toEqual({
      bytes: 432_078,
      upTo: false,
    });
    expect(
      overlayLoadSize({
        ...BASE,
        byteSize: 2_989_723,
        tiles: { path: 't.pmtiles', layer: 'l', minZoom: 0, maxZoom: 9, byteSize: 8_480_094 },
      }),
    ).toEqual({ bytes: 8_480_094, upTo: true });
    expect(overlayLoadSize(BASE)).toBeNull();
    // A tiled overlay costs its file while it shows the year the file holds.
    const byYear: OverlayInfo = {
      ...BASE,
      byteSize: 2_989_723,
      filePeriod: '2025',
      tiles: { path: 't.pmtiles', layer: 'l', minZoom: 0, maxZoom: 9, byteSize: 8_480_094 },
    };
    expect(overlayLoadSize(byYear, '2025')).toEqual({ bytes: 2_989_723, upTo: false });
    expect(overlayLoadSize(byYear, '2024')).toEqual({ bytes: 8_480_094, upTo: true });
    expect(
      overlayLoadSize({
        ...BASE,
        byteSize: 10,
        tiles: { path: 't', layer: 'l', minZoom: 0, maxZoom: 9 },
      }),
    ).toBeNull();
  });
});
