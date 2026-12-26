import { TestBed } from '@angular/core/testing';
import { Observable, of, ReplaySubject } from 'rxjs';
import { Catalog, SceneInfo } from '../../../interfaces/catalog';
import { BoundaryCollection, GeographyArtifact, GeoLevel } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { FakeDataSource } from '../../../testing/fake-data-source';
import { openGodsEye, twoLevelCatalog } from '../../../testing/gods-eye-page';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyeSceneFrame } from './gods-eye-scene-frame.service';

// A scene without an area of its own opens where its highest values are (ADR-0136).

const FILL = { datasetId: 'xx-population', indicatorId: 'population', period: '2024' };
const SCENE: SceneInfo = {
  id: 'towns',
  countryCode: 'XX',
  title: 'Towns',
  question: 'Where are the towns?',
  lookFor: 'Towns.',
  caveats: [],
  view: { level: 'lau', fill: FILL },
};

/** Forty municipalities, the last twenty in South; the four highest values are there. */
const PLACES = Array.from({ length: 40 }, (_, i) => ({
  id: `XX_${i}`,
  countryCode: 'XX',
  name: `Place ${i}`,
  level: 'lau' as const,
  parentId: i < 20 ? 'XX1' : 'XX2',
}));

function square(id: string, west: number): BoundaryCollection['features'][number] {
  const ring = [
    [west, 0],
    [west + 1, 0],
    [west + 1, 1],
    [west, 0],
  ];
  return {
    type: 'Feature',
    id,
    properties: { id, name: id },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

class FramedDataSource extends FakeDataSource {
  readonly values = new ReplaySubject<void>(1);
  private readonly held: boolean;

  constructor(scene: SceneInfo = SCENE, held = false, change = (c: Catalog) => c) {
    super(change({ ...twoLevelCatalog(), scenes: [scene] }));
    this.held = held;
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX' },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX' },
        ...PLACES,
      ],
    });
  }

  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    return level === 'nuts3'
      ? of({ type: 'FeatureCollection', features: [square('XX1', 10), square('XX2', 20)] })
      : super.boundaries();
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const data: ObservationsArtifact = {
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
        ...PLACES.map((p, i) => ['population', p.id, '2024', i] as const),
      ],
    };
    if (!this.held) {
      return of(data);
    }
    return new Observable((s) =>
      this.values.subscribe(() => {
        s.next(data);
        s.complete();
      }),
    );
  }
}

/** The page with a map that answers, and what its camera was asked for. */
async function openPage(url: string, source: FramedDataSource) {
  const page = await openGodsEye(url, source);
  const fit = vi.spyOn(page.map(), 'fitBox').mockReturnValue(true);
  const settle = async () => {
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 5));
      page.detect();
    }
  };
  const card = () => page.el.querySelector<HTMLButtonElement>('button.scene-card')!;
  const said = () => page.el.querySelector('[data-testid="scene-frame"]')?.textContent ?? null;
  return { ...page, fit, settle, card, said, reset: () => TestBed.resetTestingModule() };
}

describe('GodsEyeSceneFrame', () => {
  afterEach(() => vi.restoreAllMocks());

  it('frames the county with the most of the highest values once, and says so', async () => {
    const { card, settle, fit, said, el } = await openPage('/gods-eye', new FramedDataSource());
    card().click();
    await settle();
    expect(fit.mock.calls.map((c) => c[0])).toEqual([[20, 0, 21, 1]]);
    // Close enough for the municipalities to be drawn.
    expect(fit.mock.lastCall![3]).toBe(8);
    expect(said()).toMatch(/^Framed on South, with 4 .+ in the highest tenth of the country/);

    el.querySelector<HTMLButtonElement>('button.scene-country')!.click();
    await settle();
    expect(fit).toHaveBeenCalledTimes(2);
    expect(said()).toBe('');
    expect(el.querySelector('[data-testid="scene-banner"]')).not.toBeNull();
  });

  it('waits for the values, and leaves the map to a reader who has moved it meanwhile', async () => {
    for (const moves of [false, true]) {
      const source = new FramedDataSource(SCENE, true);
      const page = await openPage('/gods-eye?layer=none', source);
      page.card().click();
      await page.settle();
      const frame = page.state(GodsEyeSceneFrame);
      expect(frame.waiting()).toBe(true);
      expect(page.fit).not.toHaveBeenCalled();
      if (moves) {
        page.el
          .querySelector('lx-choropleth-map')!
          .insertAdjacentHTML('beforeend', '<div class="maplibregl-canvas-container"></div>');
        page.el
          .querySelector('.maplibregl-canvas-container')!
          .dispatchEvent(new Event('wheel', { bubbles: true }));
        expect(frame.waiting()).toBe(false);
      }
      source.values.next();
      await page.settle();
      expect(page.fit).toHaveBeenCalledTimes(moves ? 0 : 1);
      expect((page.said() ?? '') !== '').toBe(!moves);
      vi.restoreAllMocks();
      page.reset();
    }
  });

  it('gives way to any other move the page makes', async () => {
    const source = new FramedDataSource(SCENE, true);
    const page = await openPage('/gods-eye?layer=none', source);
    page.card().click();
    await page.settle();
    page.state(GodsEyeCamera).resetView();
    expect(page.state(GodsEyeSceneFrame).waiting()).toBe(false);
  });

  it('frames the scene of a link without a view, and keeps the camera of one with it', async () => {
    const link = '/gods-eye?scene=towns&layer=xx-population/population&period=2024';
    const open = await openPage(link, new FramedDataSource());
    // The map has started and says what it shows.
    open.state(GodsEyeViewport).box.set([10, 0, 21, 1]);
    await open.settle();
    expect(open.fit.mock.lastCall![0]).toEqual([20, 0, 21, 1]);
    expect(open.said()).not.toBe('');
    open.reset();
    const kept = await openPage(`${link}&view=9.00,0.5,10.5`, new FramedDataSource());
    kept.state(GodsEyeViewport).box.set([10, 0, 21, 1]);
    await kept.settle();
    expect(kept.fit).not.toHaveBeenCalled();
    expect(kept.said()).toBe('');
  });

  it('keeps a scene’s own box, and shows the whole country for sensitive data', async () => {
    const own = await openPage(
      '/gods-eye',
      new FramedDataSource({ ...SCENE, view: { ...SCENE.view, bbox: [1, 2, 3, 4] } }),
    );
    own.card().click();
    await own.settle();
    expect(own.fit.mock.calls.map((c) => c[0])).toEqual([[1, 2, 3, 4]]);
    expect(own.said()).toBe('');
    own.reset();

    const civic = (c: Catalog): Catalog => ({
      ...c,
      datasets: c.datasets.map((d) => ({
        ...d,
        indicators: d.indicators.map((i) => ({ ...i, sensitivity: 'civic' as const })),
      })),
    });
    const page = await openPage('/gods-eye', new FramedDataSource(SCENE, false, civic));
    page.card().click();
    await page.settle();
    expect(page.fit).toHaveBeenCalledTimes(1);
    expect(page.fit.mock.lastCall![0]).not.toEqual([20, 0, 21, 1]);
    expect(page.said()).toBe('');
  });
});
