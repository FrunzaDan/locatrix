import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import type { MapView } from '../../shared/map/choropleth-map/map-types';
import { provideFakeData } from '../../testing/fake-data-source';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink, GodsEyeQuery } from './gods-eye-link.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyePlace } from './gods-eye-place.service';

type Box = readonly [number, number, number, number];
const COUNTRY: Box = [0, 0, 1, 1];
const PLACE: Box = [0.2, 0.2, 0.4, 0.4];

describe('GodsEyeCamera', () => {
  function setup(link: { place?: string; view?: string }) {
    const place = signal(link.place);
    const view = signal(link.view);
    const selectedId = signal<string | null>(null);
    const loaded = signal(false);
    const currentView = signal<MapView | null>(null);
    const boxes: Box[] = [];
    const flown: MapView[] = [];
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        GodsEyeCamera,
        GodsEyeLink,
        {
          provide: GeographyStore,
          useValue: {
            entities: () => (loaded() ? [{}] : []),
            currentId: (id?: string) => id,
            entity: (id?: string) => (id ? { id, level: 'lau' } : undefined),
          },
        },
        {
          provide: GodsEyeLevels,
          useValue: {
            fineLevel: () => 'lau',
            boundaryLevels: () => ['lau'],
            bbox: () => COUNTRY,
            currentView,
          },
        },
        {
          provide: GodsEyeBoundaries,
          useValue: { fineBoundsWanted: signal(false), placeBounds: () => PLACE },
        },
        { provide: GodsEyePanels, useValue: { fitPadding: () => 24 } },
        { provide: GodsEyePlace, useValue: { selectedId } },
      ],
    });
    TestBed.inject(GodsEyeLink).bind({ place, view } as unknown as GodsEyeQuery);
    const camera = TestBed.inject(GodsEyeCamera);
    const map = {
      fitBox: (box: Box) => boxes.push(box) > 0,
      flyToView: (v: MapView) => flown.push(v) > 0,
    };
    camera.bind(signal(map as unknown as ChoroplethMapComponent));
    const run = () => {
      camera.frameLinkedPlace();
      camera.fitPending();
    };
    return { camera, place, view, selectedId, loaded, currentView, boxes, flown, run };
  }

  it('frames the place of a link without a view, once its data has loaded', () => {
    const { run, selectedId, loaded, boxes } = setup({ place: 'XX_11' });
    run();
    expect(boxes).toEqual([]);
    loaded.set(true);
    selectedId.set('XX_11');
    run();
    expect(boxes).toEqual([PLACE]);
    // A place clicked later is not framed.
    selectedId.set('XX_12');
    run();
    expect(boxes).toEqual([PLACE]);
  });

  it('leaves the camera to a link that has a view, and to one without a place', () => {
    for (const link of [{ place: 'XX_11', view: '0.5,0.5,9' }, {}]) {
      TestBed.resetTestingModule();
      const { run, selectedId, loaded, boxes } = setup(link);
      run();
      loaded.set(true);
      selectedId.set('XX_11');
      run();
      expect(boxes).toEqual([]);
    }
  });

  it('goes to the view of the link Back lands on, else to its place, else to the country', () => {
    const { camera, run, currentView, boxes, flown } = setup({ view: '0.1,0.1,6' });
    currentView.set({ center: [0.1, 0.1], zoom: 6, pitch: 0, bearing: 0 });
    // The page's inputs still hold the link left.
    camera.showLinked({ view: '0.5,0.5,9' });
    expect(flown.map((v) => [v.center, v.zoom])).toEqual([[[0.5, 0.5], 9]]);
    // The link is not rewritten with the view the page leaves.
    expect(currentView()?.zoom).toBe(9);
    expect(boxes).toEqual([]);

    camera.showLinked({});
    expect(boxes).toEqual([COUNTRY]);

    camera.showLinked({ place: 'XX_11' });
    run();
    expect(boxes).toEqual([COUNTRY, PLACE]);
  });
});
