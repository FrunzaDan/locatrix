import { SceneInfo } from '../../../interfaces/catalog';
import { FormerIds } from '../../../core/ids/former-ids';
import {
  sceneAllowed,
  sceneBox,
  sceneLayerSignature,
  sceneMapQuery,
  sceneOverlayIds,
  sceneScatterQuery,
} from './scene-url';

const scene: SceneInfo = {
  id: 'waters-edge',
  countryCode: 'XX',
  title: "Water's edge",
  question: 'Where?',
  lookFor: 'Dark places.',
  caveats: ['Both periods.'],
  view: {
    level: 'lau',
    fill: { datasetId: 'xx-flood', indicatorId: 'share', period: '2017' },
    compare: { datasetId: 'xx-density', indicatorId: 'density' },
    overlays: ['stations', 'grid'],
    measures: [{ overlayId: 'stations', property: 'pm25Mean' }],
  },
  scatter: {
    x: { datasetId: 'xx-density', indicatorId: 'density', period: '2017' },
    y: { datasetId: 'xx-flood', indicatorId: 'share', period: '2017' },
    level: 'lau',
  },
};

describe('scene-url', () => {
  it('never offers a scene that lays justice data over civic data, or scatters a category (ADR-0048)', () => {
    const traits = (map: Record<string, object>) => (i: { indicatorId: string }) =>
      map[i.indicatorId] ?? {};
    expect(sceneAllowed(scene, traits({}))).toBe(true);
    expect(
      sceneAllowed(
        scene,
        traits({ share: { sensitivity: 'justice' }, density: { sensitivity: 'civic' } }),
      ),
    ).toBe(false);
    expect(
      sceneAllowed(scene, traits({ density: { categories: [{ code: 1, label: 'A' }] } })),
    ).toBe(false);
    // A categorical fill alone (no compared layer, no scatter) is a map like any other.
    const single: SceneInfo = {
      ...scene,
      view: { ...scene.view, compare: undefined },
      scatter: undefined,
    };
    expect(sceneAllowed(single, traits({ share: { categories: [{ code: 1, label: 'A' }] } }))).toBe(
      true,
    );
  });

  it('writes every layer parameter of God’s Eye from the scene, and the scene id', () => {
    expect(sceneMapQuery(scene)).toEqual({
      layer: 'xx-flood/share',
      period: '2017',
      compare: 'xx-density/density',
      overlays: 'stations,grid',
      measures: 'stations:pm25Mean',
      ohide: null,
      values: null,
      from: null,
      pop: null,
      place: null,
      feature: null,
      tfrom: null,
      tto: null,
      tby: null,
      stop: null,
      scene: 'waters-edge',
    });
  });

  it('clears what the scene does not set, and writes a value view with its earlier period', () => {
    const plain: SceneInfo = {
      ...scene,
      view: {
        level: 'lau',
        fill: { datasetId: 'a', indicatorId: 'b' },
        values: 'change',
        from: '2015',
        place: 'XX_1',
      },
    };
    const query = sceneMapQuery(plain);
    expect(query['period']).toBeNull();
    expect(query['compare']).toBeNull();
    expect(query['overlays']).toBeNull();
    expect(query['measures']).toBeNull();
    expect(query['values']).toBe('change');
    expect(query['from']).toBe('2015');
    expect(query['place']).toBe('XX_1');
    expect(
      sceneMapQuery({ ...plain, view: { ...plain.view, values: 'published', from: undefined } })[
        'values'
      ],
    ).toBeNull();
  });

  it('lists the overlay ids the scene switches on, in its order', () => {
    expect(sceneOverlayIds(scene)).toEqual(['stations', 'grid']);
  });

  it('writes the current ids of a scene that names former ones (ADR-0063)', () => {
    const ids: FormerIds = {
      datasets: new Map([['xx-flood', 'xx-floods']]),
      overlays: new Map([['stations', 'xx-stations']]),
    };
    const query = sceneMapQuery(scene, ids);
    expect(query['layer']).toBe('xx-floods/share');
    expect(query['compare']).toBe('xx-density/density');
    expect(query['overlays']).toBe('xx-stations,grid');
    expect(query['measures']).toBe('xx-stations:pm25Mean');
    expect(sceneScatterQuery(scene.scatter!, ids)['y']).toBe('xx-floods/share');
  });

  it('opens the scatter as Analytics → Correlation with x, y, their periods and the level', () => {
    expect(sceneScatterQuery(scene.scatter!)).toEqual({
      tab: 'correlation',
      x: 'xx-density/density',
      xperiod: '2017',
      y: 'xx-flood/share',
      yperiod: '2017',
      level: 'lau',
    });
  });

  it('compares only the layer parameters of a query', () => {
    const base = { layer: 'a/b', period: '2020', view: '1,2,3', place: 'X' };
    expect(sceneLayerSignature(base)).toBe(
      sceneLayerSignature({ ...base, view: '4,5,6', place: null, basemap: 'dark' }),
    );
    expect(sceneLayerSignature(base)).not.toBe(sceneLayerSignature({ ...base, period: '2021' }));
    expect(sceneLayerSignature(base)).not.toBe(sceneLayerSignature({ ...base, overlays: 'grid' }));
    expect(sceneLayerSignature({ layer: 'a/b', compare: undefined })).toBe(
      sceneLayerSignature({ layer: 'a/b', compare: null }),
    );
  });

  it('frames the scene’s box, else the country’s, and nothing for a scene that frames a place', () => {
    expect(sceneBox(scene, [20, 43, 30, 48])).toEqual([20, 43, 30, 48]);
    expect(sceneBox({ ...scene, view: { ...scene.view, bbox: [21, 44, 23, 45] } }, null)).toEqual([
      21, 44, 23, 45,
    ]);
    expect(
      sceneBox({ ...scene, view: { ...scene.view, place: 'XX_1' } }, [20, 43, 30, 48]),
    ).toBeNull();
    expect(sceneBox(scene, null)).toBeNull();
  });
});
