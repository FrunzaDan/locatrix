import { BoundaryCollection } from '../../../interfaces/geography';
import { LiveEvent } from '../../../shared/live/live-feed';
import { MapBounds, MapFeatureLayer } from '../../../shared/map/choropleth-map/map-types';
import {
  boundaryBoxes,
  drawnCount,
  extremesInView,
  gapsInView,
  layerRows,
  liveInView,
  placesInView,
  storedFolded,
  storeFolded,
  SUMMARY_STORAGE_KEY,
  whyNotRanked,
} from './view-summary';

// The view summary's arithmetic (wave A, ADR-0073): places, extremes, layers and live events in view.

const VIEW: MapBounds = [0, 0, 1, 1];

function square(
  id: string,
  west: number,
  south: number,
  size = 1,
): BoundaryCollection['features'][0] {
  return {
    type: 'Feature',
    id,
    properties: { id, name: id },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [west + size, south],
          [west + size, south + size],
          [west, south + size],
          [west, south],
        ],
      ],
    },
  };
}

describe('view summary: places in view', () => {
  it('counts a place whose box meets the view, edges included, and says which have no box', () => {
    const boxes = boundaryBoxes({
      type: 'FeatureCollection',
      features: [
        square('in', 0.2, 0.2, 0.1),
        square('crossing', 0.9, 0.9),
        square('out', 5, 5),
        square('edge', 1, 0.5),
      ],
    });
    const result = placesInView([...boxes, { id: 'tiled', box: null }], VIEW);
    expect(result.inView).toEqual(['in', 'crossing', 'edge']);
    expect(result.total).toBe(5);
    expect(result.unboxed).toBe(1);
  });

  it('caches each feature’s box (the same feature object gives the same box)', () => {
    const feature = square('a', 0, 0);
    const first = boundaryBoxes({ type: 'FeatureCollection', features: [feature] })[0].box;
    const second = boundaryBoxes({ type: 'FeatureCollection', features: [feature] })[0].box;
    expect(first).toEqual([0, 0, 1, 1]);
    expect(second).toBe(first);
  });
});

describe('view summary: highest and lowest in view', () => {
  const values = new Map([
    ['a', 10],
    ['b', 50],
    ['c', 30],
    ['d', 20],
    ['e', 40],
    ['f', 60],
    ['g', 5],
    ['out', 1000],
  ]);

  it('lists the three highest and the three lowest places in view only', () => {
    const x = extremesInView(values, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(x.highest.map((e) => e.id)).toEqual(['f', 'b', 'e']);
    expect(x.lowest.map((e) => e.id)).toEqual(['g', 'a', 'd']);
    expect(x.valued).toBe(7);
  });

  it('never lists a place twice when fewer than six are in view', () => {
    const x = extremesInView(values, ['a', 'b', 'c']);
    expect(x.highest.map((e) => e.id)).toEqual(['b', 'c']);
    expect(x.lowest.map((e) => e.id)).toEqual(['a']);
    const one = extremesInView(values, ['a']);
    expect(one.highest.map((e) => e.id)).toEqual(['a']);
    expect(one.lowest).toEqual([]);
  });

  it('leaves out places without a value and orders ties by id', () => {
    const tied = new Map([
      ['y', 1],
      ['x', 1],
      ['z', Number.NaN],
    ]);
    const x = extremesInView(tied, ['y', 'x', 'z', 'none']);
    expect(x.valued).toBe(2);
    expect(x.highest.map((e) => e.id)).toEqual(['x']);
    expect(x.lowest.map((e) => e.id)).toEqual(['y']);
  });

  it('counts the coverage gaps in view', () => {
    expect(gapsInView(new Set(['a', 'out']), ['a', 'b'])).toBe(1);
    expect(gapsInView(new Set(), ['a'])).toBe(0);
  });

  it('refuses the lists for sensitive and categorical indicators (ADR-0048)', () => {
    expect(whyNotRanked({ sensitivity: 'identity' })).toBe('sensitive');
    expect(whyNotRanked({ categories: [{ code: 1, label: 'A' }] })).toBe('categorical');
    expect(whyNotRanked({ direction: 'higher-is-better' })).toBeNull();
    expect(whyNotRanked(undefined)).toBeNull();
  });
});

describe('view summary: layers on the map', () => {
  const points: MapFeatureLayer = {
    id: 'pts',
    kind: 'point',
    color: '#000',
    data: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'a',
          properties: { id: 'a', name: 'a', year: '2024' },
          geometry: { type: 'Point', coordinates: [0.5, 0.5] },
        },
        {
          type: 'Feature',
          id: 'b',
          properties: { id: 'b', name: 'b', year: '2023' },
          geometry: { type: 'Point', coordinates: [0.5, 0.5] },
        },
        {
          type: 'Feature',
          id: 'c',
          properties: { id: 'c', name: 'c', year: '2024' },
          geometry: { type: 'Point', coordinates: [9, 9] },
        },
      ],
    },
    filter: { property: 'year', prefix: '2024' },
    describe: () => [],
  };
  const tiled: MapFeatureLayer = {
    id: 'tiles',
    kind: 'polygon',
    color: '#000',
    data: { url: 'https://example.org/t.pmtiles', layer: 't' },
    describe: () => [],
  };
  const unlabelled: MapFeatureLayer = { ...points, id: 'segments' };

  it('counts the features drawn in the year shown, and none for a tiled layer', () => {
    expect(drawnCount(points)).toBe(2);
    expect(drawnCount(tiled)).toBeNull();
  });

  it('gives each labelled layer its count in view, in drawing order, and leaves the others out', () => {
    const rows = layerRows(
      [tiled, points, unlabelled],
      new Map([
        ['pts', { title: 'Points', detail: '2024', extra: 1 }],
        ['tiles', { title: 'Areas', extra: 2 }],
      ]),
      new Map<string, number | null>([
        ['pts', 1],
        ['tiles', null],
        ['segments', 4],
      ]),
    );
    expect(rows).toEqual([
      { title: 'Areas', extra: 2, id: 'tiles', inView: null, drawn: null },
      { title: 'Points', detail: '2024', extra: 1, id: 'pts', inView: 1, drawn: 2 },
    ]);
  });
});

describe('view summary: live events in view', () => {
  const event = (id: string, lng: number, lat: number, time: number): LiveEvent => ({
    id,
    lng,
    lat,
    time,
    place: '',
    url: null,
    values: {},
  });

  it('counts the events inside the view and finds the newest of them', () => {
    const events = [event('a', 0.5, 0.5, 100), event('b', 2, 2, 900), event('c', 0.1, 0.9, 300)];
    expect(liveInView(events, VIEW)).toEqual({ count: 2, newest: 300 });
    expect(liveInView([event('b', 2, 2, 900)], VIEW)).toEqual({ count: 0, newest: null });
  });
});

describe('view summary: folded state', () => {
  afterEach(() => sessionStorage.removeItem(SUMMARY_STORAGE_KEY));

  it('is remembered for the tab', () => {
    expect(storedFolded()).toBe(false);
    storeFolded(true);
    expect(sessionStorage.getItem(SUMMARY_STORAGE_KEY)).toBe('folded');
    expect(storedFolded()).toBe(true);
    storeFolded(false);
    expect(storedFolded()).toBe(false);
  });
});
