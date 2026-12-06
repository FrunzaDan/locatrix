import { testCatalog, testOverlay } from '../../testing/fake-data-source';
import {
  currentDatasetId,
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
});
