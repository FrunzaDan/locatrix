import { OverlayCollection, OverlayFeature, OverlayInfo } from '../../../interfaces/catalog';
import { LiveEvent } from '../../../shared/live/live-feed';
import { testOverlay } from '../../../testing/fake-data-source';
import {
  dateTime,
  EVENTS_PAGE,
  FeedEvent,
  liveEvents,
  LiveSource,
  newestFirst,
  overlayEvents,
  shownEvents,
  storedTab,
  storeTab,
  TAB_STORAGE_KEY,
  tiledDated,
} from './events';

const quake = (id: string, lng: number, lat: number, time: number, place = ''): LiveEvent => ({
  id,
  lng,
  lat,
  time,
  place,
  url: null,
  values: { magnitude: 4.1 },
});

const source = (events: LiveEvent[]): LiveSource => ({
  id: 'quakes',
  title: 'Earthquakes now',
  icon: 'earthquake',
  events,
  what: (v) => `M ${String(v['magnitude'])}`,
  name: (e) => `M ${String(e.values['magnitude'])}`,
});

const feature = (
  id: string,
  at: [number, number],
  date: string | null,
  name = id,
): OverlayFeature => ({
  type: 'Feature',
  id,
  properties: { id, name, date },
  geometry: { type: 'Point', coordinates: at },
});

const dated = (features: OverlayFeature[]): OverlayCollection => ({
  type: 'FeatureCollection',
  features,
});

const info: OverlayInfo = testOverlay({
  id: 'xx-quakes',
  title: 'Earthquakes',
  time: { property: 'date', resolution: 'year' },
});

const VIEW: [number, number, number, number] = [0, 0, 1, 1];

describe('event feed building', () => {
  it('lists the live events inside the view, with the feed place text or the adapter name', () => {
    const rows = liveEvents(
      [
        source([
          quake('a', 0.5, 0.5, 100, '12 km SE of X'),
          quake('b', 2, 2, 200),
          quake('c', 1, 1, 50),
        ]),
      ],
      VIEW,
    );
    expect(rows.map((r) => r.featureId)).toEqual(['a', 'c']);
    expect(rows[0]).toMatchObject({
      kind: 'live',
      layerId: 'quakes',
      what: 'M 4.1',
      where: '12 km SE of X',
      icon: 'earthquake',
      instant: true,
    });
    expect(rows[1].where).toBe('M 4.1');
  });

  it('reads dates of every precision and nothing else', () => {
    expect(dateTime('2019')).toBe(Date.UTC(2019, 0, 1));
    expect(dateTime('2019-03')).toBe(Date.UTC(2019, 2, 1));
    expect(dateTime('2019-03-04')).toBe(Date.UTC(2019, 2, 4));
    expect(dateTime('2019-03-04T10:15:30Z')).toBe(Date.UTC(2019, 2, 4, 10, 15, 30));
    expect(dateTime('soon')).toBeNull();
    expect(dateTime(null)).toBeNull();
    expect(dateTime(5)).toBeNull();
  });

  it('lists the dated features of the year shown that are in view, as published', () => {
    const collection = dated([
      feature('a', [0.2, 0.2], '2019-03-04', 'Alpha'),
      feature('b', [0.4, 0.4], '2018-12-31', 'Other year'),
      feature('c', [5, 5], '2019-05-01', 'Out of view'),
      feature('d', [0.6, 0.6], null, 'No date'),
      feature('e', [0.8, 0.8], '2019-11-30', 'Epsilon'),
    ]);
    const rows = overlayEvents({ info, collection, year: '2019' }, VIEW);
    expect(rows.map((r) => r.featureId)).toEqual(['a', 'e']);
    expect(rows[0]).toMatchObject({
      kind: 'overlay',
      layerId: 'xx-quakes',
      what: 'Alpha',
      icon: null, // the layer does not say what its points are
      dateText: '2019-03-04',
      instant: false,
      lng: 0.2,
      lat: 0.2,
    });
    // Another year shows that year only.
    expect(overlayEvents({ info, collection, year: '2018' }, VIEW).map((r) => r.featureId)).toEqual(
      ['b'],
    );
  });

  it('lists nothing for an overlay without dates, without a file, or a file not loaded', () => {
    const collection = dated([feature('a', [0.2, 0.2], '2019-03-04')]);
    expect(overlayEvents({ info: testOverlay(), collection, year: null }, VIEW)).toEqual([]);
    expect(overlayEvents({ info, collection: null, year: '2019' }, VIEW)).toEqual([]);
  });

  it('says which dated layers are drawn from tiles', () => {
    const tiled = {
      ...info,
      id: 'xx-fires',
      tiles: { path: 'p', layer: 'l', minZoom: 0, maxZoom: 8 },
    };
    expect(
      tiledDated([
        { info, fromTiles: false },
        { info: tiled, fromTiles: true },
        { info: { ...tiled, time: undefined }, fromTiles: true },
      ]).map((i) => i.id),
    ).toEqual(['xx-fires']);
    // Drawn from its file (the year the file holds): listed, so not said here.
    expect(tiledDated([{ info: tiled, fromTiles: false }])).toEqual([]);
  });

  it('orders newest first, ties by layer then id', () => {
    const row = (layerTitle: string, featureId: string, time: number): FeedEvent => ({
      key: layerTitle + featureId,
      kind: 'live',
      layerId: layerTitle,
      layerTitle,
      featureId,
      icon: null,
      time,
      instant: true,
      dateText: null,
      what: '',
      where: '',
      lng: 0,
      lat: 0,
    });
    const ordered = newestFirst([
      row('B', 'x', 5),
      row('A', 'z', 5),
      row('A', 'y', 5),
      row('C', 'q', 9),
      row('A', 'a', 1),
    ]);
    expect(ordered.map((r) => r.layerTitle + r.featureId)).toEqual(['Cq', 'Ay', 'Az', 'Bx', 'Aa']);
  });

  it('caps the rows and keeps the true total', () => {
    const rows = Array.from({ length: 312 }, (_, i) => ({ key: String(i) }) as FeedEvent);
    const first = shownEvents(rows, EVENTS_PAGE);
    expect(first.rows.length).toBe(50);
    expect(first.total).toBe(312);
    expect(first.more).toBe(true);
    const all = shownEvents(rows, 400);
    expect(all.rows.length).toBe(312);
    expect(all.more).toBe(false);
  });

  it('remembers the events tab for the session only', () => {
    sessionStorage.removeItem(TAB_STORAGE_KEY);
    expect(storedTab()).toBe('view');
    storeTab('events');
    expect(storedTab()).toBe('events');
    storeTab('view');
    expect(sessionStorage.getItem(TAB_STORAGE_KEY)).toBeNull();
  });
});
