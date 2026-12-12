import { testCatalog, testOverlay } from '../../testing/fake-data-source';
import {
  currentDatasetId,
  currentLiveId,
  currentOverlayId,
  formerIds,
  namesIds,
  NO_FORMER_IDS,
  rewriteQuery,
} from './former-ids';

describe('former ids (ADR-0063)', () => {
  const base = testCatalog();
  const catalog = {
    ...base,
    datasets: base.datasets.map((d, i) => (i === 0 ? { ...d, formerIds: ['old-people'] } : d)),
    overlays: [
      testOverlay({ id: 'xx-quakes', formerIds: ['quakes'] }),
      testOverlay({ id: 'xx-stations', formerIds: ['stations', 'xx-quakes'] }),
    ],
  };
  const ids = formerIds(catalog);
  const people = base.datasets[0].id;

  it('maps each former id to the current id of its kind', () => {
    expect(currentOverlayId(ids, 'quakes')).toBe('xx-quakes');
    expect(currentOverlayId(ids, 'stations')).toBe('xx-stations');
    expect(currentDatasetId(ids, 'old-people')).toBe(people);
    // A dataset's former id is no overlay's, and the other way round.
    expect(currentOverlayId(ids, 'old-people')).toBe('old-people');
    expect(currentDatasetId(ids, 'quakes')).toBe('quakes');
  });

  it('keeps current and unknown ids, and never lets a former id hide a current one', () => {
    expect(currentOverlayId(ids, 'xx-quakes')).toBe('xx-quakes');
    expect(currentOverlayId(ids, 'nothing')).toBe('nothing');
    expect(currentOverlayId(NO_FORMER_IDS, 'quakes')).toBe('quakes');
  });

  it('rewrites the ids of every parameter that names one, and only those parts', () => {
    expect(
      rewriteQuery(
        {
          overlays: 'quakes,xx-rivers,stations',
          feature: 'quakes/us7000/x',
          measures: 'stations:pm10Mean,quakes:magnitude',
          otime: 'quakes:2005',
          layer: 'old-people/quakes',
          compare: 'old-people/x',
          dataset: 'old-people',
          x: 'old-people/a',
          gind: 'old-people/b',
          gapind: 'old-people/c',
          mind: 'old-people/d,xx-other/e,old-people/f',
          clind: 'old-people/g',
          soind: 'old-people/h',
          period: 'quakes',
          place: 'stations',
          scene: 'quakes',
        },
        ids,
      ),
    ).toEqual({
      overlays: 'xx-quakes,xx-rivers,xx-stations',
      feature: 'xx-quakes/us7000/x',
      measures: 'xx-stations:pm10Mean,xx-quakes:magnitude',
      otime: 'xx-quakes:2005',
      // The indicator part keeps its own id, even when it reads like an overlay's former id.
      layer: `${people}/quakes`,
      compare: `${people}/x`,
      dataset: people,
      x: `${people}/a`,
      gind: `${people}/b`,
      gapind: `${people}/c`,
      mind: `${people}/d,xx-other/e,${people}/f`,
      clind: `${people}/g`,
      soind: `${people}/h`,
    });
  });

  it("leaves Explore's plain indicator id alone and rewrites Analytics' indicator key", () => {
    expect(rewriteQuery({ dataset: people, indicator: 'old-people' }, ids)).toBeNull();
    expect(rewriteQuery({ indicator: 'old-people/people' }, ids)).toEqual({
      indicator: `${people}/people`,
    });
  });

  it('says nothing changed for a link with current ids only, and knows which links name ids', () => {
    expect(rewriteQuery({ overlays: 'xx-quakes', layer: 'none' }, ids)).toBeNull();
    expect(namesIds({ overlays: 'quakes' })).toBe(true);
    expect(namesIds({ place: 'XX1', view: '1,2,3' })).toBe(false);
  });

  describe('live layers (ADR-0050, wave 20 M2)', () => {
    const live = formerIds({
      ...catalog,
      live: [
        {
          id: 'xx-usgs-quakes',
          countryCode: 'XX',
          title: 'Quakes now',
          sourceIds: ['usgs'],
          url: 'https://example.org/all_{window}.geojson',
          kind: 'points',
          feed: 'usgs-geojson',
          refreshSeconds: 60,
          windows: ['hour', 'day'],
          formerIds: ['usgs-quakes'],
        },
      ],
    });

    it("maps a live layer's former id, and only in the live= list", () => {
      expect(currentLiveId(live, 'usgs-quakes')).toBe('xx-usgs-quakes');
      expect(currentLiveId(live, 'xx-usgs-quakes')).toBe('xx-usgs-quakes');
      expect(currentOverlayId(live, 'usgs-quakes')).toBe('usgs-quakes');
      expect(currentLiveId(NO_FORMER_IDS, 'usgs-quakes')).toBe('usgs-quakes');
      expect(namesIds({ live: 'usgs-quakes' })).toBe(true);
      expect(
        rewriteQuery({ live: 'usgs-quakes,other', lwin: 'week', overlays: 'usgs-quakes' }, live),
      ).toEqual({
        live: 'xx-usgs-quakes,other',
      });
      expect(rewriteQuery({ live: 'xx-usgs-quakes' }, live)).toBeNull();
    });

    it('reads a catalog without live layers, or ids made before live former ids existed', () => {
      expect(currentLiveId(ids, 'usgs-quakes')).toBe('usgs-quakes');
      expect(
        rewriteQuery({ live: 'usgs-quakes' }, { datasets: new Map(), overlays: new Map() }),
      ).toBeNull();
    });
  });
});
