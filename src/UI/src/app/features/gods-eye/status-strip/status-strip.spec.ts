import {
  builtText,
  coordinatesText,
  featuresInViewText,
  layersText,
  liveText,
  readoutText,
  zoomText,
} from './status-strip';

describe('status strip texts', () => {
  it('writes coordinates with hemisphere letters and five decimals', () => {
    expect(coordinatesText(21.22724, 45.74887)).toBe('45.74887° N, 21.22724° E');
    expect(coordinatesText(-3.5, -10)).toBe('10.00000° S, 3.50000° W');
  });

  it('writes the zoom with one decimal', () => {
    expect(zoomText(6.44)).toBe('Zoom 6.4');
  });

  it('uses the singular for one layer and one feature', () => {
    expect(layersText(1)).toBe('1 map layer');
    expect(layersText(3)).toBe('3 map layers');
    expect(featuresInViewText(1)).toBe('1 feature in or crossing the view');
    expect(featuresInViewText(128)).toBe('128 features in or crossing the view');
  });

  const base = {
    place: null,
    level: null,
    period: null,
    counts: new Map<string, number | null>(),
    layerCount: 0,
    hasView: true,
  };

  it('says no layers when none is drawn, never a count', () => {
    expect(readoutText({ ...base, level: 'counties', period: '2023' })).toBe(
      'counties · 2023 · no map layers',
    );
  });

  it('sums the counted layers and names tiled ones as not counted', () => {
    const counts = new Map<string, number | null>([
      ['a', 100],
      ['b', 28],
      ['c', null],
    ]);
    expect(
      readoutText({
        ...base,
        place: 'Timiș',
        level: 'counties',
        period: '2023',
        counts,
        layerCount: 3,
      }),
    ).toBe(
      'Timiș · counties · 2023 · 3 map layers · 128 features in or crossing the view (+ tiled layers not counted)',
    );
  });

  it('shows a zero only for a layer that was counted', () => {
    const counts = new Map<string, number | null>([['a', 0]]);
    expect(readoutText({ ...base, counts, layerCount: 1 })).toContain('0 features');
  });

  it('says not counted when every layer comes from tiles', () => {
    const counts = new Map<string, number | null>([['a', null]]);
    const text = readoutText({ ...base, counts, layerCount: 1 });
    expect(text).toBe('1 map layer · not counted (map tiles)');
    expect(text).not.toContain('0');
  });

  it('shows no count before the map has reported its view', () => {
    const counts = new Map<string, number | null>([['a', 0]]);
    expect(readoutText({ ...base, counts, layerCount: 2, hasView: false })).toBe('2 map layers');
  });

  it('lists live layers with their last answer, or that they wait', () => {
    const age = (ms: number) => `${ms / 60000} min ago`;
    expect(liveText([], 0, age)).toBeNull();
    expect(
      liveText(
        [
          { title: 'Earthquakes', lastSuccess: 1_000_000 - 120_000, failed: false },
          { title: 'Weather', lastSuccess: null, failed: false },
        ],
        1_000_000,
        age,
      ),
    ).toBe('Live: Earthquakes 2 min ago, Weather waiting');
    expect(liveText([{ title: 'Weather', lastSuccess: null, failed: true }], 0, age)).toBe(
      'Live: Weather could not be loaded',
    );
  });

  it('writes when the data was built', () => {
    expect(builtText('4 Dec 2026')).toBe('Data updated 4 Dec 2026');
  });
});
